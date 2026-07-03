import * as fs from 'node:fs';
import * as path from 'node:path';
import { stripJsonComments } from '../cli/config-io';
import { getConfigSearchDirs } from '../cli/paths';
import { type PluginConfig, PluginConfigSchema } from './schema';

/**
 * 配置加载过程中产生的警告类型。
 * Warning kinds produced during config loading.
 */
export type ConfigLoadWarningKind =
  | 'invalid-json'   // JSON 格式无效（含空文件）
  | 'invalid-schema' // 配置不符合 schema 定义
  | 'read-error'     // 读取文件时发生 I/O 错误（非 ENOENT）
  | 'missing-preset'; // 引用的预设不存在

/**
 * 加载插件配置时发出的警告信息。
 * A warning emitted while loading plugin configuration.
 */
export interface ConfigLoadWarning {
  path: string;              // 产生警告的配置文件路径
  kind: ConfigLoadWarningKind; // 警告类别
  message: string;           // 人类可读的警告描述
  formatted?: unknown;       // 可选的格式化错误详情（如 Zod 错误对象）
}

/**
 * loadPluginConfig 的选项配置。
 * Options for loadPluginConfig.
 */
export interface LoadPluginConfigOptions {
  /**
   * 当配置加载产生非致命问题时调用此回调。
   * 加载器会回退到默认值并继续正常运行。
   * Called with a warning whenever config loading produces a non-fatal issue.
   * The loader still falls back to defaults and continues normally.
   */
  onWarning?: (warning: ConfigLoadWarning) => void;

  /**
   * 静默模式：抑制控制台警告输出，但仍会触发 onWarning 回调。
   * Suppress console warnings while still invoking onWarning.
   */
  silent?: boolean;
}

/** prompts 目录名称，用于查找自定义提示词文件 */
const PROMPTS_DIR_NAME = 'oh-my-opencode-slim';

/**
 * 从指定文件路径加载并校验插件配置。
 * 支持 .json 和 .jsonc（带注释的 JSON）两种格式。
 * 如果文件不存在、格式无效或无法读取，返回 null。
 * 对校验错误和意外的读取错误会记录警告。
 *
 * Load and validate plugin configuration from a specific file path.
 * Supports both .json and .jsonc formats (JSON with comments).
 * Returns null if the file doesn't exist, is invalid, or cannot be read.
 * Logs warnings for validation errors and unexpected read errors.
 *
 * @param configPath - 配置文件的绝对路径
 * @param options - 加载选项，包含 onWarning 回调
 * @returns 校验通过的配置对象，加载失败则返回 null
 */
function loadConfigFromPath(
  configPath: string,
  options?: LoadPluginConfigOptions,
): PluginConfig | null {
  try {
    // 读取文件原始内容
    const content = fs.readFileSync(configPath, 'utf-8');
    let rawConfig: unknown;
    try {
      // 先去除 JSON 注释（支持 JSONC 格式），再替换环境变量占位符 {env:VAR_NAME}
      const stripped = stripJsonComments(content);
      const interpolated = stripped.replace(
        /\{env:([^}]+)\}/g,
        (_, varName) => process.env[varName] ?? '', // 未设置的环境变量替换为空字符串
      );
      // 解析为 JSON 对象
      rawConfig = JSON.parse(interpolated);
    } catch (error) {
      // JSON 解析失败（含空文件），视为 invalid-json 警告
      const message = error instanceof Error ? error.message : String(error);
      options?.onWarning?.({
        path: configPath,
        kind: 'invalid-json',
        message,
      });
      if (!options?.silent) {
        console.warn(
          `[oh-my-opencode-slim] Invalid JSON in ${configPath}:`,
          message,
        );
      }
      return null;
    }

    // 使用 Zod schema 校验配置结构
    const result = PluginConfigSchema.safeParse(rawConfig);

    if (!result.success) {
      // 配置结构不符合 schema，报告警告
      options?.onWarning?.({
        path: configPath,
        kind: 'invalid-schema',
        message: 'Config does not match schema',
        formatted: result.error.format(),
      });
      if (!options?.silent) {
        console.warn(`[oh-my-opencode-slim] Invalid config at ${configPath}:`);
        console.warn(result.error.format());
      }
      return null;
    }

    // 校验通过，返回解析后的配置
    return result.data;
  } catch (error) {
    // 文件不存在（ENOENT）是正常情况，不报告警告
    // 其他异常（如权限错误）才报告为 read-error
    if (
      error instanceof Error &&
      'code' in error &&
      (error as NodeJS.ErrnoException).code !== 'ENOENT'
    ) {
      options?.onWarning?.({
        path: configPath,
        kind: 'read-error',
        message: error.message,
      });
      if (!options?.silent) {
        console.warn(
          `[oh-my-opencode-slim] Error reading config from ${configPath}:`,
          error.message,
        );
      }
    }
    return null;
  }
}

/**
 * 查找存在的配置文件路径，优先使用 .jsonc 格式，其次 .json。
 * 先检查 .jsonc，不存在时回退到 .json。
 *
 * Find existing config file path, preferring .jsonc over .json.
 * Checks for .jsonc first, then falls back to .json.
 *
 * @param basePath - 不带扩展名的基准路径（如 /path/to/oh-my-opencode-slim）
 * @returns 存在配置文件的路径，都不存在则返回 null
 */
function findConfigPath(basePath: string): string | null {
  const jsoncPath = `${basePath}.jsonc`;
  const jsonPath = `${basePath}.json`;

  // 优先 .jsonc（支持注释）
  if (fs.existsSync(jsoncPath)) {
    return jsoncPath;
  }
  // 回退到 .json
  if (fs.existsSync(jsonPath)) {
    return jsonPath;
  }
  return null;
}

/**
 * 在一组目录中按顺序搜索指定名称的配置文件。
 * 返回第一个找到的配置文件路径，全部未找到则返回 null。
 *
 * @param configDirs - 要搜索的目录列表
 * @param baseName - 配置文件的基准名称（不含扩展名）
 * @returns 找到的配置文件路径，或 null
 */
function findConfigPathInDirs(
  configDirs: string[],
  baseName: string,
): string | null {
  for (const configDir of configDirs) {
    const configPath = findConfigPath(path.join(configDir, baseName));
    if (configPath) {
      return configPath; // 返回第一个匹配的配置
    }
  }

  return null;
}

/**
 * 查找用户级和项目级的插件配置文件路径。
 * 用户配置通过 getConfigSearchDirs() 查找。
 * 项目配置在 <目录>/.opencode/oh-my-opencode-slim 下查找。
 *
 * Find plugin config paths (user and project) for a given directory.
 * User config uses getConfigSearchDirs() for lookup.
 * Project config uses <directory>/.opencode/oh-my-opencode-slim.
 *
 * @param directory - 项目目录，用于查找 .opencode 子目录中的配置
 * @returns 包含 userConfigPath 和 projectConfigPath 的对象（未找到时为 null）
 */
export function findPluginConfigPaths(directory: string): {
  userConfigPath: string | null;
  projectConfigPath: string | null;
} {
  // 在用户配置目录中查找
  const userConfigPath = findConfigPathInDirs(
    getConfigSearchDirs(),
    'oh-my-opencode-slim',
  );

  // 在项目 .opencode 目录中查找
  const projectConfigBasePath = path.join(
    directory,
    '.opencode',
    'oh-my-opencode-slim',
  );

  const projectConfigPath = findConfigPath(projectConfigBasePath);

  return { userConfigPath, projectConfigPath };
}

/**
 * 合并两个插件配置，override 中的值优先于 base。
 * 嵌套对象（agents、presets、tmux 等）进行深度合并。
 *
 * Merge two plugin configs using the loader's merge rules.
 * Project/override takes precedence over base.
 */
export function mergePluginConfigs(
  base: PluginConfig,
  override: PluginConfig,
): PluginConfig {
  return {
    ...base,
    ...override,
    // 嵌套配置字段使用深度合并（而非简单替换）
    agents: deepMerge(base.agents, override.agents),
    presets: deepMerge(base.presets, override.presets),
    tmux: deepMerge(base.tmux, override.tmux),
    multiplexer: deepMerge(base.multiplexer, override.multiplexer),
    interview: deepMerge(base.interview, override.interview),
    backgroundJobs: deepMerge(base.backgroundJobs, override.backgroundJobs),
    fallback: deepMerge(base.fallback, override.fallback),
    council: deepMerge(base.council, override.council),
    acpAgents: deepMerge(base.acpAgents, override.acpAgents),
    companion: deepMerge(
      base.companion as Record<string, unknown> | undefined,
      override.companion as Record<string, unknown> | undefined,
    ) as PluginConfig['companion'],
  };
}

/**
 * 递归合并两个对象，override 中的值优先。
 * - 两个都是普通对象时：递归合并
 * - 数组或基本类型时：直接用 override 替换 base
 *
 * Recursively merge two objects, with override values taking precedence.
 * For nested objects, merges recursively. For arrays and primitives, override replaces base.
 *
 * @param base - 基础对象
 * @param override - 覆盖对象，其值优先
 * @returns 合并后的对象；两个参数都为 undefined 时返回 undefined
 */
export function deepMerge<T extends Record<string, unknown>>(
  base?: T,
  override?: T,
): T | undefined {
  // 只有一边有值时，直接返回有值的那边
  if (!base) return override;
  if (!override) return base;

  // 从 base 的浅拷贝开始，逐个键合并
  const result = { ...base } as T;
  for (const key of Object.keys(override) as (keyof T)[]) {
    const baseVal = base[key];
    const overrideVal = override[key];

    // 两边都是非数组的普通对象 → 递归深度合并
    if (
      typeof baseVal === 'object' &&
      baseVal !== null &&
      typeof overrideVal === 'object' &&
      overrideVal !== null &&
      !Array.isArray(baseVal) &&
      !Array.isArray(overrideVal)
    ) {
      result[key] = deepMerge(
        baseVal as Record<string, unknown>,
        overrideVal as Record<string, unknown>,
      ) as T[keyof T];
    } else {
      // 数组、基本类型或类型不匹配 → override 直接替换
      result[key] = overrideVal;
    }
  }
  return result;
}

/**
 * 从用户和项目配置文件中加载插件配置，并进行合并。
 *
 * 配置来源有两个：
 * 1. 用户配置：$OPENCODE_CONFIG_DIR/oh-my-opencode-slim.jsonc 或 .json
 *    回退到 ~/.config/opencode/oh-my-opencode-slim.jsonc（或 $XDG_CONFIG_HOME）
 * 2. 项目配置：<目录>/.opencode/oh-my-opencode-slim.jsonc 或 .json
 *
 * JSONC 格式优先于 JSON（支持注释和尾逗号）。
 * 项目配置覆盖用户配置。嵌套对象（agents、tmux 等）深度合并，
 * 顶层数组由项目配置完全替换。
 *
 * Load plugin configuration from user and project config files, merging them appropriately.
 *
 * Configuration is loaded from two locations:
 * 1. User config: $OPENCODE_CONFIG_DIR/oh-my-opencode-slim.jsonc or .json,
 *    or ~/.config/opencode/oh-my-opencode-slim.jsonc or .json (or $XDG_CONFIG_HOME)
 * 2. Project config: <directory>/.opencode/oh-my-opencode-slim.jsonc or .json
 *
 * JSONC format is preferred over JSON (allows comments and trailing commas).
 * Project config takes precedence over user config. Nested objects (agents, tmux) are
 * deep-merged, while top-level arrays are replaced entirely by project config.
 *
 * @param directory - 项目目录，用于查找 .opencode 配置
 * @param options - 可选加载选项，含 onWarning 回调
 * @returns 合并后的插件配置（无配置时返回空对象）
 */
export function loadPluginConfig(
  directory: string,
  options?: LoadPluginConfigOptions,
): PluginConfig {
  // 第一步：查找用户和项目配置文件路径
  const { userConfigPath, projectConfigPath } =
    findPluginConfigPaths(directory);

  // 第二步：加载用户配置（失败时回退到空对象）
  let config: PluginConfig = userConfigPath
    ? (loadConfigFromPath(userConfigPath, options) ?? {})
    : {};

  // 第三步：加载项目配置并合并（项目配置覆盖用户配置）
  const projectConfig = projectConfigPath
    ? loadConfigFromPath(projectConfigPath, options)
    : null;
  if (projectConfig) {
    config = mergePluginConfigs(config, projectConfig);
  }

  // 第四步：向后兼容 —— 将旧版 tmux 配置迁移到 multiplexer 配置
  config = migrateTmuxToMultiplexer(config);

  // 第五步：检查环境变量 OH_MY_OPENCODE_SLIM_PRESET，可覆盖预设名称
  const envPreset = process.env.OH_MY_OPENCODE_SLIM_PRESET;
  if (envPreset) {
    config.preset = envPreset;
  }

  // 第六步：解析预设并将预设中的 agents 与根 agents 合并（根 agents 覆盖预设）
  if (config.preset) {
    const preset = config.presets?.[config.preset];
    if (preset) {
      // 预设存在：将预设 agents 作为基础，根 agents 覆盖其上
      config.agents = deepMerge(preset, config.agents);
    } else {
      // 预设名称指定了但不存在 —— 警告用户
      const presetSource =
        envPreset === config.preset ? 'environment variable' : 'config file';
      const availablePresets = config.presets
        ? Object.keys(config.presets).join(', ')
        : 'none';
      const message = `Preset "${config.preset}" not found (from ${presetSource}). Available presets: ${availablePresets}`;
      options?.onWarning?.({
        path: projectConfigPath ?? userConfigPath ?? '',
        kind: 'missing-preset',
        message,
      });
      if (!options?.silent) {
        console.warn(`[oh-my-opencode-slim] ${message}`);
      }
    }
  }

  // 第七步：规范化 companion 配置 —— 为缺失字段填充默认值
  if (config.companion) {
    config.companion = {
      enabled: config.companion.enabled ?? false,
      binaryPath: config.companion.binaryPath,
      position: config.companion.position ?? 'bottom-right',
      size: config.companion.size ?? 'medium',
      gifPack: config.companion.gifPack ?? 'default',
      loopStyle: config.companion.loopStyle ?? 'classic',
      speed: config.companion.speed ?? 1,
      debug: config.companion.debug ?? false,
    };
  }

  return config;
}

/**
 * 从 prompts 目录加载某个 agent 的自定义提示词。
 * 检查两种文件：
 * - {agent}.md：完全替换默认提示词
 * - {agent}_append.md：追加到默认提示词之后
 *
 * 如果提供了预设名称且安全（仅含字母数字下划线横线），
 * 则先在 {preset}/ 子目录查找，找不到时回退到根 prompts 目录。
 *
 * 查找顺序：项目预设目录 → 项目根目录 → 用户预设目录 → 用户根目录
 *
 * Load custom prompt for an agent from the prompts directory.
 * Checks for {agent}.md (replaces default) and {agent}_append.md (appends to default).
 * If preset is provided and safe for paths, it first checks {preset}/ subdirectory,
 * then falls back to the root prompts directory.
 *
 * @param agentName - agent 名称（如 "orchestrator"、"explorer"）
 * @param optionsOrPreset - 可选的预设名称字符串或包含 preset 和 projectDirectory 的配置
 * @returns 包含 prompt 和/或 appendPrompt 的对象（文件存在时）
 */
export function loadAgentPrompt(
  agentName: string,
  optionsOrPreset?: string | { preset?: string; projectDirectory?: string },
): {
  prompt?: string;
  appendPrompt?: string;
} {
  let preset: string | undefined;
  let projectDirectory: string | undefined;

  // 兼容两种调用方式：直接传字符串（老接口），或传配置对象
  if (typeof optionsOrPreset === 'string') {
    preset = optionsOrPreset;
  } else if (optionsOrPreset && typeof optionsOrPreset === 'object') {
    preset = optionsOrPreset.preset;
    projectDirectory = optionsOrPreset.projectDirectory;
  }

  // 校验预设名称是否安全（仅含 a-z、A-Z、0-9、_、-），防止路径遍历攻击
  const presetDirName =
    preset && /^[a-zA-Z0-9_-]+$/.test(preset) ? preset : undefined;

  const searchDirs: string[] = [];

  // 构建查找目录列表，按优先级顺序：
  // 1. 项目预设子目录（如 <project>/.opencode/oh-my-opencode-slim/<preset>/）
  if (projectDirectory && presetDirName) {
    searchDirs.push(
      path.join(projectDirectory, '.opencode', PROMPTS_DIR_NAME, presetDirName),
    );
  }
  // 2. 项目根 prompts 目录（如 <project>/.opencode/oh-my-opencode-slim/）
  if (projectDirectory) {
    searchDirs.push(path.join(projectDirectory, '.opencode', PROMPTS_DIR_NAME));
  }
  // 3. 用户预设子目录（如 ~/.config/opencode/oh-my-opencode-slim/<preset>/）
  if (presetDirName) {
    for (const userDir of getConfigSearchDirs()) {
      searchDirs.push(path.join(userDir, PROMPTS_DIR_NAME, presetDirName));
    }
  }
  // 4. 用户根 prompts 目录（如 ~/.config/opencode/oh-my-opencode-slim/）
  for (const userDir of getConfigSearchDirs()) {
    searchDirs.push(path.join(userDir, PROMPTS_DIR_NAME));
  }

  /**
   * 在 searchDirs 中按顺序查找指定文件，返回第一个成功读取的文件内容。
   * 如果文件不存在则跳过，读取错误则输出警告并继续查找。
   *
   * @param fileName - 要查找的文件名
   * @param errorPrefix - 读取错误时的日志前缀
   * @returns 文件内容字符串，未找到或读取失败返回 undefined
   */
  const readFirstPrompt = (
    fileName: string,
    errorPrefix: string,
  ): string | undefined => {
    for (const dir of searchDirs) {
      const promptPath = path.join(dir, fileName);
      if (!fs.existsSync(promptPath)) {
        continue; // 文件不存在，尝试下一个目录
      }

      try {
        return fs.readFileSync(promptPath, 'utf-8');
      } catch (error) {
        // 读取错误（如权限问题）输出警告，但继续检查其他目录
        console.warn(
          `[oh-my-opencode-slim] ${errorPrefix} ${promptPath}:`,
          error instanceof Error ? error.message : String(error),
        );
      }
    }

    return undefined;
  };

  const result: { prompt?: string; appendPrompt?: string } = {};

  // 查找替换提示词文件：{agentName}.md
  result.prompt = readFirstPrompt(
    `${agentName}.md`,
    'Error reading prompt file',
  );

  // 查找追加提示词文件：{agentName}_append.md
  result.appendPrompt = readFirstPrompt(
    `${agentName}_append.md`,
    'Error reading append prompt file',
  );

  return result;
}

/**
 * 将旧版 tmux 配置迁移到新版 multiplexer 配置，保证向后兼容。
 * 仅当 multiplexer 未配置且 tmux.enabled 为 true 时才执行迁移。
 *
 * Migrate legacy tmux config to multiplexer config for backward compatibility.
 * If tmux.enabled is true and no multiplexer config is set, creates a multiplexer
 * config from the tmux settings.
 *
 * @param config - 待迁移的插件配置
 * @returns 应用了 multiplexer 设置的配置
 */
function migrateTmuxToMultiplexer(config: PluginConfig): PluginConfig {
  // multiplexer 已配置且类型非 'none'，直接使用现有配置
  if (config.multiplexer?.type && config.multiplexer.type !== 'none') {
    return config;
  }

  // tmux 已启用但未配置 multiplexer，执行迁移
  if (config.tmux?.enabled) {
    return {
      ...config,
      multiplexer: {
        type: 'tmux',
        layout: config.tmux.layout ?? 'main-vertical',    // 默认布局：主面板垂直排列
        main_pane_size: config.tmux.main_pane_size ?? 60, // 默认主面板占 60%
        zellij_pane_mode: 'agent-tab',                    // Zellij 面板模式
      },
    };
  }

  return config;
}
