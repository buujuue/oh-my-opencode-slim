// ============================================================================
// Agent 定义与配置模块
// ============================================================================
// 本模块负责创建和管理所有 Agent 定义，包括：
//   1. 内置子 Agent（explorer, librarian, oracle, designer, fixer, observer,
//      council, councillor）
//   2. 用户自定义 Agent（通过 config.agents 配置）
//   3. 外部 ACP Agent（通过 config.acpAgents 配置）
//   4. 编排器（Orchestrator）—— 负责将任务路由到合适的子 Agent
//
// 核心流程：
//   createAgents() → 收集所有 Agent 原型 → 应用覆盖配置 + 默认权限
//                  → 注入 displayName 到编排器 prompt → 返回完整 Agent 列表
//   getAgentConfigs() → 调用 createAgents() → 转换为 SDK 兼容格式
//                    → 应用分类标记（primary/subagent/all/hidden）
// ============================================================================

import type { AgentConfig as SDKAgentConfig } from '@opencode-ai/sdk/v2';
import { getSkillPermissionsForAgent } from '../cli/skills';
import {
  AGENT_ALIASES,
  type AgentOverrideConfig,
  ALL_AGENT_NAMES,
  DEFAULT_DISABLED_AGENTS,
  DEFAULT_MODELS,
  getAcpAgentNames,
  getAgentOverride,
  getCustomAgentNames,
  loadAgentPrompt,
  type PluginConfig,
  PROTECTED_AGENTS,
  SUBAGENT_NAMES,
} from '../config';
import { getAgentMcpList } from '../config/agent-mcps';

// 内置子 Agent 工厂函数：每个函数返回对应类型的 AgentDefinition
import { createCouncilAgent } from './council';
import { createCouncillorAgent } from './councillor';
import { createDesignerAgent } from './designer';
import { createExplorerAgent } from './explorer';
import { createFixerAgent } from './fixer';
import { createLibrarianAgent } from './librarian';
import { createObserverAgent } from './observer';
import { createOracleAgent } from './oracle';
import {
  type AgentDefinition,
  createOrchestratorAgent,
  resolvePrompt,
} from './orchestrator';

export type { AgentDefinition } from './orchestrator';

// Agent 工厂函数类型签名：
//   接收 model + 可选自定义 prompt，返回 AgentDefinition
type AgentFactory = (
  model: string,
  customPrompt?: string,
  customAppendPrompt?: string,
) => AgentDefinition;

// ============================================================================
// 常量定义
// ============================================================================

// council_session 工具仅允许 council agent 使用
const COUNCIL_TOOL_ALLOWED_AGENTS = new Set(['council']);
// cancel_task 工具仅允许 orchestrator 使用
const CANCEL_TASK_ALLOWED_AGENTS = new Set(['orchestrator']);
// Agent 别名安全正则：必须以字母开头，后续可包含字母、数字、下划线、连字符
const SAFE_AGENT_ALIAS_RE = /^[a-z][a-z0-9_-]*$/i;

// ============================================================================
// 通用工具函数
// ============================================================================

/**
 * 规范化显示名称：去除首尾空白和前导 '@' 符号。
 * 例：'@my-agent' → 'my-agent'，'  my-agent  ' → 'my-agent'
 */
function normalizeDisplayName(displayName: string): string {
  const trimmed = displayName.trim();
  return trimmed.startsWith('@') ? trimmed.slice(1) : trimmed;
}

/**
 * 从 AgentOverrideConfig 中提取首个模型标识符。
 * 支持三种格式：
 *   - 字符串：直接返回
 *   - 模型数组：返回数组中第一个元素的 id 或字符串值
 *   - undefined：返回 undefined
 */
function getPrimaryModelFromOverride(
  override: AgentOverrideConfig | undefined,
): string | undefined {
  const model = override?.model;
  if (typeof model === 'string') {
    return model;
  }
  if (Array.isArray(model) && model.length > 0) {
    const first = model[0];
    return typeof first === 'string' ? first : first?.id;
  }
  return undefined;
}

/**
 * 从当前激活的 preset 配置中提取首个模型标识符。
 * 查找优先级：orchestrator override → 逐个 SUBAGENT override
 * 这用于确定用户配置的"主要"模型，以便在模型降级回退时使用。
 */
function getActivePresetPrimaryModel(
  config: PluginConfig | undefined,
): string | undefined {
  const activePreset = config?.preset
    ? config.presets?.[config.preset]
    : undefined;
  if (!activePreset) {
    return undefined;
  }

  // 优先从 orchestrator 的配置中获取模型
  const orchestratorModel = getPrimaryModelFromOverride(
    activePreset.orchestrator,
  );
  if (orchestratorModel) {
    return orchestratorModel;
  }

  // 遍历所有子 Agent 查找第一个配置了模型的
  for (const name of SUBAGENT_NAMES) {
    const model = getPrimaryModelFromOverride(activePreset[name]);
    if (model) {
      return model;
    }
  }

  return undefined;
}

/**
 * 从配置中获取主要模型（当前实现等同于 getActivePresetPrimaryModel）。
 * 保留为独立函数以便将来扩展其他配置源的查找逻辑。
 */
function getConfigPrimaryModel(
  config: PluginConfig | undefined,
): string | undefined {
  return getActivePresetPrimaryModel(config);
}

/**
 * 构建 ACP（Agent Communication Protocol）外部 Agent 的定义。
 * ACP Agent 是外部进程代理，通过 acp_run 工具与外部命令通信。
 * 该 Agent 的唯一职责是将用户任务转发给外部 ACP 进程，不做任何本地编辑。
 *
 * @param name - ACP Agent 名称
 * @param config - ACP Agent 配置（包含命令、描述等）
 * @param fallbackModel - 未配置 wrapperModel 时使用的回退模型
 */
function buildAcpAgentDefinition(
  name: string,
  config: NonNullable<PluginConfig['acpAgents']>[string],
  fallbackModel?: string,
): AgentDefinition {
  const description =
    config.description ?? `External ACP agent '${name}' via ${config.command}`;
  const prompt =
    config.prompt ??
    [
      `You are the ${name} ACP wrapper agent.`,
      '',
      'Your only job is to send the user task to the configured external ACP agent using the acp_run tool, then return the ACP agent result.',
      `Always call acp_run with agent: ${JSON.stringify(name)} and pass the full user task as prompt.`,
      'Do not edit files yourself unless the ACP result explicitly asks you to report a local follow-up to the orchestrator.',
    ].join('\n');

  return {
    name,
    description,
    config: {
      model: config.wrapperModel ?? fallbackModel ?? DEFAULT_MODELS.oracle,
      temperature: 0,
      prompt,
      permission: {
        // ACP 包装 Agent 只允许 acp_run，禁止所有本地操作
        read: 'deny',
        edit: 'deny',
        bash: 'deny',
        task: 'deny',
        glob: 'deny',
        grep: 'deny',
        list: 'deny',
        webfetch: 'deny',
        question: 'deny',
        skill: 'deny',
        acp_run: 'allow',
      },
    },
  } as AgentDefinition;
}

/**
 * 检查 displayName 是否符合安全命名规范。
 * 必须以字母开头，仅含字母、数字、下划线和连字符。
 */
function isSafeDisplayName(displayName: string): boolean {
  return SAFE_AGENT_ALIAS_RE.test(displayName);
}

/**
 * 转义正则表达式中的特殊字符，确保用于动态构建正则时不会误匹配。
 */
function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// ============================================================================
// Agent 配置辅助函数
// ============================================================================

/**
 * 将用户提供的覆盖配置应用到 Agent 定义上。
 * 支持覆盖：model（字符串或优先级数组）、variant、temperature、options、displayName。
 *
 * 当 model 为数组时，将其存入 _modelArray 供运行时按优先级回退解析，
 * 同时清除 config.model，防止 OpenCode 的 chat.message hook 在运行时之前
 * 预先解析一个过期的值。
 */
function applyOverrides(
  agent: AgentDefinition,
  override: AgentOverrideConfig,
): void {
  if (override.model) {
    if (Array.isArray(override.model)) {
      // 模型数组：存储为 _modelArray，运行时按优先级回退
      agent._modelArray = override.model.map((m) =>
        typeof m === 'string' ? { id: m } : m,
      );
      agent.config.model = undefined; // 清除静态值，由运行时 hook 解析
    } else {
      agent.config.model = override.model;
    }
  }
  if (override.variant) agent.config.variant = override.variant;
  if (override.temperature !== undefined)
    agent.config.temperature = override.temperature;
  if (override.options) {
    agent.config.options = {
      ...agent.config.options,
      ...override.options,
    };
  }
  if (override.displayName) {
    agent.displayName = override.displayName;
  }
}

/**
 * 判断给定名称是否为已知的内置 Agent 名称。
 */
function isKnownAgentName(name: string): boolean {
  return (ALL_AGENT_NAMES as readonly string[]).includes(name);
}

/**
 * 规范化自定义 Agent 名称：去除首尾空白。
 */
function normalizeCustomAgentName(name: string): string {
  return name.trim();
}

/**
 * 检查自定义 Agent 名称是否合法：
 *   1. 符合安全正则（字母开头，仅含字母数字下划线连字符）
 *   2. 不与内置 Agent 名称冲突
 */
function isSafeCustomAgentName(name: string): boolean {
  return SAFE_AGENT_ALIAS_RE.test(name) && !isKnownAgentName(name);
}

/**
 * 类型守卫：检查 AgentOverrideConfig 是否配置了有效的 model。
 * 返回 true 表示 override 存在且有非空模型配置（字符串或非空数组）。
 */
function hasCustomAgentModel(
  override: AgentOverrideConfig | undefined,
): override is AgentOverrideConfig & {
  model: NonNullable<AgentOverrideConfig['model']>;
} {
  if (!override?.model) {
    return false;
  }

  return !Array.isArray(override.model) || override.model.length > 0;
}

/**
 * 构建自定义 Agent 的定义对象。
 * 用户通过 config.agents 配置的自定义 Agent 由此函数生成。
 *
 * @param name - Agent 名称
 * @param override - 用户提供的覆盖配置
 * @param filePrompt - 从文件加载的自定义 prompt（优先于默认 prompt）
 * @param fileAppendPrompt - 从文件加载的追加 prompt（拼接在末尾）
 */
function buildCustomAgentDefinition(
  name: string,
  override: AgentOverrideConfig,
  filePrompt?: string,
  fileAppendPrompt?: string,
): AgentDefinition {
  const basePrompt = override.prompt ?? `You are the ${name} specialist.`;
  const primaryModel = getPrimaryModelFromOverride(override);

  return {
    name,
    config: {
      model: primaryModel ?? DEFAULT_MODELS.oracle,
      temperature: 0.2,
      prompt: resolvePrompt(basePrompt, filePrompt, fileAppendPrompt),
    },
  } as AgentDefinition;
}

/**
 * 将 displayName 注入到 orchestrator 的 prompt 中。
 * 遍历 nameMap，将 prompt 中所有 `@internalName` 替换为 `@displayName`，
 * 实现 Agent 引用名称的透明替换。
 */
function injectDisplayNames(
  orchestrator: AgentDefinition,
  nameMap: Map<string, string>,
): void {
  if (nameMap.size === 0) return;
  let prompt = orchestrator.config.prompt;
  if (!prompt) return;

  for (const [internalName, displayName] of nameMap) {
    prompt = prompt.replace(
      new RegExp(`@${escapeRegExp(internalName)}\\b`, 'g'),
      `@${normalizeDisplayName(displayName)}`,
    );
  }

  orchestrator.config.prompt = prompt;
}

/**
 * 为 Agent 应用默认权限配置。
 *
 * 权限设置逻辑：
 *   - question：默认 'allow'，但如果 Agent 已显式设为 'deny'（如 councillor），则保留 deny
 *   - council_session：仅 council agent 允许，其余 deny
 *   - cancel_task：仅 orchestrator 允许，其余 deny
 *   - skill：根据配置的技能列表，构建嵌套的 skill 权限对象
 *
 * @param agent - 目标 Agent 定义
 * @param configuredSkills - 用户为该 Agent 配置的技能列表（覆盖默认技能）
 * @param disabledSkills - 全局禁用的技能列表
 */
function applyDefaultPermissions(
  agent: AgentDefinition,
  configuredSkills?: string[],
  disabledSkills?: string[],
): void {
  const existing = (agent.config.permission ?? {}) as Record<
    string,
    'ask' | 'allow' | 'deny' | Record<string, 'ask' | 'allow' | 'deny'>
  >;

  // 获取该 Agent 的技能权限
  const skillPermissions = getSkillPermissionsForAgent(
    agent.name,
    configuredSkills,
    disabledSkills,
  );

  // councillor 等 Agent 显式设置 question: 'deny'，应予以保留
  const questionPerm = existing.question === 'deny' ? 'deny' : 'allow';
  // 仅 council agent 可调用 council_session 工具
  const councilSessionPerm = COUNCIL_TOOL_ALLOWED_AGENTS.has(agent.name)
    ? (existing.council_session ?? 'allow')
    : 'deny';
  // 仅 orchestrator 可取消任务
  const cancelTaskPerm = CANCEL_TASK_ALLOWED_AGENTS.has(agent.name)
    ? (existing.cancel_task ?? 'allow')
    : 'deny';

  agent.config.permission = {
    ...existing,
    question: questionPerm,
    council_session: councilSessionPerm,
    cancel_task: cancelTaskPerm,
    // 技能权限以嵌套对象形式存入 permission.skill
    skill: {
      ...(typeof existing.skill === 'object' ? existing.skill : {}),
      ...skillPermissions,
    },
  } as SDKAgentConfig['permission'];
}

// ============================================================================
// Agent 分类
// ============================================================================

/** 子 Agent 名称的联合类型，从 SUBAGENT_NAMES 常量推导 */
export type SubagentName = (typeof SUBAGENT_NAMES)[number];

/**
 * 类型守卫：判断给定的名称是否为内置子 Agent。
 */
export function isSubagent(name: string): name is SubagentName {
  return (SUBAGENT_NAMES as readonly string[]).includes(name);
}

// ============================================================================
// Agent 工厂注册表
// ============================================================================

/**
 * 内置子 Agent 名称到工厂函数的映射。
 * 每个工厂函数接收 model 和可选 prompt，返回该类型 Agent 的完整定义。
 */
const SUBAGENT_FACTORIES: Record<SubagentName, AgentFactory> = {
  explorer: createExplorerAgent,     // 探索者：代码库搜索与导航
  librarian: createLibrarianAgent,   // 图书管理员：知识库检索
  oracle: createOracleAgent,         // 先知：复杂推理与判断
  designer: createDesignerAgent,     // 设计师：UI/UX 设计建议
  fixer: createFixerAgent,           // 修复者：Bug 修复与代码修正
  observer: createObserverAgent,     // 观察者：代码审查与分析
  council: createCouncilAgent,       // 委员会：多 Agent 协作决策
  councillor: createCouncillorAgent, // 委员：council 中的单个投票成员（内部使用）
};

// ============================================================================
// 公开 API
// ============================================================================

/**
 * 创建所有 Agent 定义，含可选的配置覆盖。
 *
 * 完整流程：
 *   1. 计算被禁用的 Agent 集合（council 在非 council 模式下也会被禁用）
 *   2. 收集所有内置子 Agent 原型，加载自定义 prompt 文件
 *   3. 发现并构建用户自定义 Agent（config.agents）
 *   4. 发现并构建 ACP 外部 Agent（config.acpAgents）
 *   5. 对所有 Agent 应用配置覆盖和默认权限
 *   6. 兼容旧版 council.master.model 配置
 *   7. 创建 Orchestrator 编排器
 *   8. 注入 displayName 到编排器 prompt
 *   9. 追加项目特定路由指引和 ACP Agent 描述到编排器 prompt
 *  10. 返回 [orchestrator, ...allSubAgents] 数组
 *
 * @param config - 可选的插件配置，包含 Agent 覆盖和 preset 设置
 * @param options - 可选选项，如 projectDirectory 用于加载项目本地 prompt 文件
 * @returns Agent 定义数组（orchestrator 在首位，后续为所有子 Agent）
 */
export function createAgents(
  config?: PluginConfig,
  options?: { projectDirectory?: string },
): AgentDefinition[] {
  // ----- 计算禁用的 Agent -----
  const disabled = getDisabledAgents(config);
  if (!config?.council) {
    // 未启用 council 模式时，强制禁用 council
    disabled.add('council');
  }

  const primaryModel = getConfigPrimaryModel(config);

  // ----- 获取 Agent 模型（含 fixer 特殊兼容处理） -----
  // TEMP: 如果 fixer 没有独立配置的 model，则继承 librarian 的 model，
  // 这样尚未为 fixer 添加配置的现有用户不会因模型变更而出错。
  const getModelForAgent = (name: SubagentName): string => {
    if (name === 'fixer' && !getAgentOverride(config, 'fixer')?.model) {
      const librarianOverride = getAgentOverride(config, 'librarian')?.model;
      let librarianModel: string | undefined;
      if (Array.isArray(librarianOverride)) {
        const first = librarianOverride[0];
        librarianModel = typeof first === 'string' ? first : first?.id;
      } else {
        librarianModel = librarianOverride;
      }
      return (
        librarianModel ?? primaryModel ?? (DEFAULT_MODELS.librarian as string)
      );
    }
    return primaryModel ?? (DEFAULT_MODELS[name] as string);
  };

  // ===== 步骤 1：收集所有内置子 Agent 原型 =====
  // 对每个未禁用的内置子 Agent，使用工厂函数创建基础定义，
  // 然后加载文件系统上的自定义 prompt（如 .omo/agent/oracle.md），
  // 并使用 resolvePrompt 合并内联 prompt 与文件 prompt。
  const protoSubAgents = (
    Object.entries(SUBAGENT_FACTORIES) as [SubagentName, AgentFactory][]
  )
    .filter(([name]) => !disabled.has(name))
    .map(([name, factory]) => {
      // 使用 undefined prompt 获取 Agent 的基础定义
      const agent = factory(getModelForAgent(name), undefined, undefined);

      // 加载文件系统中的自定义 prompt
      const customPrompts = loadAgentPrompt(name, {
        preset: config?.preset,
        projectDirectory: options?.projectDirectory,
      });

      const override = getAgentOverride(config, name);
      const inlinePrompt = override?.prompt;
      const defaultPrompt = agent.config.prompt ?? '';

      // 内联 prompt 优先于默认 prompt；文件 prompt 拼接在末尾
      const basePrompt =
        inlinePrompt !== undefined ? inlinePrompt : defaultPrompt;
      agent.config.prompt = resolvePrompt(
        basePrompt,
        customPrompts.prompt,
        customPrompts.appendPrompt,
      );

      return agent;
    });

  // ===== 步骤 1b：发现并构建自定义 Agent =====
  // 遍历 config.agents 中不属于内置类型的 key，构建为自定义 Agent。
  // 名称必须安全（不与内置名称冲突），且必须配置 model。
  const customAgentNames = getCustomAgentNames(config)
    .map(normalizeCustomAgentName)
    .filter((name) => name.length > 0)
    .filter((name) => {
      if (!isSafeCustomAgentName(name)) {
        throw new Error(`Unsafe custom agent name '${name}'`);
      }
      if (disabled.has(name)) {
        return false;
      }
      return true;
    });

  const protoCustomAgents = customAgentNames.flatMap((name) => {
    const override = getAgentOverride(config, name);
    if (!hasCustomAgentModel(override)) {
      // 未配置 model 的自定义 Agent 将被跳过
      console.warn(
        `[oh-my-opencode] Custom agent '${name}' skipped: 'model' is required`,
      );
      return [];
    }

    const customPrompts = loadAgentPrompt(name, {
      preset: config?.preset,
      projectDirectory: options?.projectDirectory,
    });

    return [
      buildCustomAgentDefinition(
        name,
        override,
        customPrompts.prompt,
        customPrompts.appendPrompt,
      ),
    ];
  });

  // ===== 步骤 1c：发现并构建 ACP 外部 Agent =====
  // ACP Agent 的名称不能与内置 Agent 或自定义 Agent 冲突。
  const acpAgentNames = getAcpAgentNames(config)
    .map(normalizeCustomAgentName)
    .filter((name) => name.length > 0)
    .filter((name) => {
      if (!SAFE_AGENT_ALIAS_RE.test(name)) {
        throw new Error(
          `ACP agent name '${name}' must match /^[a-z][a-z0-9_-]*$/i`,
        );
      }
      if (isKnownAgentName(name) || AGENT_ALIASES[name] !== undefined) {
        throw new Error(
          `ACP agent '${name}' conflicts with a built-in agent name or alias`,
        );
      }
      if (customAgentNames.includes(name)) {
        throw new Error(
          `ACP agent '${name}' conflicts with a custom agent of the same name`,
        );
      }
      return !disabled.has(name);
    });

  const protoAcpAgents = acpAgentNames.map((name) => {
    const acp = config?.acpAgents?.[name];
    if (!acp) throw new Error(`ACP agent '${name}' is missing config`);
    return buildAcpAgentDefinition(name, acp, primaryModel);
  });

  // ===== 步骤 2：对内置子 Agent 应用覆盖配置和默认权限 =====
  const builtInSubAgents = protoSubAgents.map((agent) => {
    const override = getAgentOverride(config, agent.name);
    if (override) {
      applyOverrides(agent, override);
    }
    applyDefaultPermissions(agent, override?.skills, config?.disabled_skills);
    return agent;
  });

  // ===== 步骤 2b：兼容旧版 council.master.model 配置 =====
  // 如果 council 未通过 preset 配置覆盖 model，且当前使用的仍是硬编码默认模型，
  // 则回退到已弃用的 council._legacyMasterModel 配置。
  // 参见 https://github.com/alvinunreal/oh-my-opencode-slim/issues/369
  const legacyMasterModel = config?.council?._legacyMasterModel;
  if (legacyMasterModel) {
    const councilAgent = builtInSubAgents.find((a) => a.name === 'council');
    if (
      councilAgent &&
      !getAgentOverride(config, 'council')?.model &&
      councilAgent.config.model === DEFAULT_MODELS.council
    ) {
      councilAgent.config.model = legacyMasterModel;
    }
  }

  // ===== 步骤 2c：对自定义 Agent 应用覆盖配置和默认权限 =====
  const customSubAgents = protoCustomAgents.map((agent) => {
    const override = getAgentOverride(config, agent.name);
    if (override) {
      applyOverrides(agent, override);
    }
    applyDefaultPermissions(agent, override?.skills, config?.disabled_skills);
    return agent;
  });

  // ===== 步骤 2d：对 ACP Agent 应用默认权限 =====
  const acpSubAgents = protoAcpAgents.map((agent) => {
    applyDefaultPermissions(agent, undefined, config?.disabled_skills);
    return agent;
  });

  // 合并所有子 Agent
  const allSubAgents = [
    ...builtInSubAgents,
    ...customSubAgents,
    ...acpSubAgents,
  ];

  // ===== 步骤 3：创建 Orchestrator 编排器 =====
  // DEFAULT_MODELS.orchestrator 为 undefined；
  // model 通过 override 解析，或留空由运行时 chat.message hook 从 _modelArray 选取。
  const orchestratorOverride = getAgentOverride(config, 'orchestrator');
  const orchestratorModel =
    orchestratorOverride?.model ?? DEFAULT_MODELS.orchestrator;
  const orchestratorPrompts = loadAgentPrompt('orchestrator', {
    preset: config?.preset,
    projectDirectory: options?.projectDirectory,
  });
  const orchestrator = createOrchestratorAgent(
    orchestratorModel,
    undefined,
    undefined,
    disabled,
  );

  // 内联 prompt 优先于默认 prompt；文件 prompt 拼接在末尾
  const inlineOrchestratorPrompt = orchestratorOverride?.prompt;
  const defaultOrchestratorPrompt = orchestrator.config.prompt ?? '';

  const baseOrchestratorPrompt =
    inlineOrchestratorPrompt !== undefined
      ? inlineOrchestratorPrompt
      : defaultOrchestratorPrompt;
  orchestrator.config.prompt = resolvePrompt(
    baseOrchestratorPrompt,
    orchestratorPrompts.prompt,
    orchestratorPrompts.appendPrompt,
  );

  // 应用默认权限和用户覆盖
  applyDefaultPermissions(
    orchestrator,
    orchestratorOverride?.skills,
    config?.disabled_skills,
  );
  if (orchestratorOverride) {
    applyOverrides(orchestrator, orchestratorOverride);
  }

  // ===== 步骤 3a：收集所有 displayName 映射 =====
  // displayName 是用户给 Agent 设置的别名，将注入到 orchestrator 的 prompt 中，
  // 使编排队可以按用户偏好引用 Agent。
  const displayNameMap = new Map<string, string>();
  if (orchestrator.displayName) {
    displayNameMap.set('orchestrator', orchestrator.displayName);
  }
  for (const agent of allSubAgents) {
    if (agent.displayName) {
      displayNameMap.set(agent.name, agent.displayName);
    }
  }

  // ===== 步骤 3b：收集并追加编排器路由指引 =====
  // 内置和自定义 Agent 可通过 orchestratorPrompt 字段向编排器 prompt 添加定制化路由提示。
  const extraOrchestratorPromptsList = [...builtInSubAgents, ...customSubAgents]
    .map((agent) => {
      const override = getAgentOverride(config, agent.name);
      return override?.orchestratorPrompt;
    })
    .filter((prompt): prompt is string => Boolean(prompt));

  // ACP Agent 自动生成路由指引，描述其角色和使用场景
  const acpOrchestratorPrompts = acpSubAgents.map((agent) => {
    const acp = config?.acpAgents?.[agent.name];
    if (acp?.orchestratorPrompt) return acp.orchestratorPrompt;
    return [
      `@${agent.name}`,
      `- Lane: External ACP-connected agent (${acp?.command ?? 'unknown command'})`,
      `- Role: ${agent.description ?? `External ACP agent ${agent.name}`}`,
      '- **Delegate when:** The user explicitly asks for this ACP-backed agent, or the task matches its role and benefits from software/subscription-specific capabilities outside OpenCode.',
      '- **Do not delegate when:** The built-in specialists can handle the task more directly or local file ownership would conflict with another writer lane.',
      '- **Result handling:** Treat returned output as external-agent work. Reconcile any reported file changes before continuing.',
    ].join('\n');
  });

  // ===== 步骤 3c：验证 displayName =====
  // 检查 displayName 是否符合命名规范、是否重复、是否与已有 Agent 名称冲突。
  const usedDisplayNames = new Set<string>();
  for (const [, displayName] of displayNameMap) {
    const normalizedDisplayName = normalizeDisplayName(displayName);
    if (!isSafeDisplayName(normalizedDisplayName)) {
      throw new Error(
        `displayName '${normalizedDisplayName}' must match /^[a-z][a-z0-9_-]*$/i`,
      );
    }
    if (usedDisplayNames.has(normalizedDisplayName)) {
      throw new Error(
        `Duplicate displayName '${normalizedDisplayName}' assigned to multiple agents`,
      );
    }
    usedDisplayNames.add(normalizedDisplayName);
  }
  for (const displayName of usedDisplayNames) {
    if (
      (ALL_AGENT_NAMES as readonly string[]).includes(displayName) ||
      customAgentNames.includes(displayName) ||
      acpAgentNames.includes(displayName)
    ) {
      throw new Error(
        `displayName '${displayName}' conflicts with an agent name`,
      );
    }
  }

  // ===== 步骤 3d：注入 displayName 到编排器 prompt =====
  injectDisplayNames(orchestrator, displayNameMap);

  // ===== 步骤 3e：重写所有路由指引中的 Agent 引用名 =====
  // 将提示文本中的 @internalName 替换为 @displayName
  const rewritePrompt = (promptText: string) => {
    let text = promptText;
    for (const [internalName, displayName] of displayNameMap) {
      text = text.replace(
        new RegExp(`@${escapeRegExp(internalName)}\\b`, 'g'),
        `@${normalizeDisplayName(displayName)}`,
      );
    }
    return text;
  };

  const rewrittenOverrides = extraOrchestratorPromptsList.map(rewritePrompt);
  const rewrittenAcps = acpOrchestratorPrompts.map(rewritePrompt);

  // ===== 步骤 3f：将所有路由指引合并到编排器 prompt 尾部 =====
  let updatedPrompt = orchestrator.config.prompt ?? '';

  if (rewrittenOverrides.length > 0) {
    updatedPrompt = `${updatedPrompt}\n\n# Project-specific routing guidance\n\n${rewrittenOverrides.join(
      '\n\n',
    )}`;
  }

  if (rewrittenAcps.length > 0) {
    updatedPrompt = `${updatedPrompt}\n\n${rewrittenAcps.join('\n\n')}`;
  }

  orchestrator.config.prompt = updatedPrompt;

  // 返回 orchestrator 在首位，子 Agent 在后的数组
  return [orchestrator, ...allSubAgents];
}

/**
 * 获取格式化为 OpenCode SDK 兼容格式的 Agent 配置。
 *
 * 此函数是 createAgents() 的上层封装，负责：
 *   1. 调用 createAgents() 获取所有 Agent 定义
 *   2. 应用分类标记（mode）：
 *      - 'council'    → mode: 'all'（即可作为 primary 也可作为 subagent）
 *      - 'councillor' → mode: 'subagent' + hidden: true（内部 Agent，不出现在 @ 补全中）
 *      - 其他子 Agent  → mode: 'subagent'
 *      - 'orchestrator' → mode: 'primary'
 *      - 自定义 Agent  → mode: 'subagent'
 *   3. 处理 displayName：有别名时同时以别名和原名注册两个条目，原名标记为 hidden
 *   4. 附加 MCP 配置
 *
 * @param config - 可选的插件配置
 * @param options - 可选选项，如 projectDirectory
 * @returns 以 Agent 名称（或 displayName）为 key 的 SDK 配置映射
 */
export function getAgentConfigs(
  config?: PluginConfig,
  options?: { projectDirectory?: string },
): Record<string, SDKAgentConfig> {
  const agents = createAgents(config, options);

  /**
   * 根据 Agent 名称应用分类标记（mode、hidden）。
   *
   * mode 的含义：
   *   - 'primary'  : 仅作为主 Agent 供用户直接调用
   *   - 'subagent'  : 仅作为子 Agent 供编排器委派
   *   - 'all'       : 既可以作为主 Agent 也可以作为子 Agent
   */
  const applyClassification = (
    name: string,
    sdkConfig: SDKAgentConfig & {
      mcps?: string[];
      displayName?: string;
      hidden?: boolean;
    },
  ): void => {
    if (name === 'council') {
      // Council 支持双模式：用户可直接调用，编排器也可委派给它
      sdkConfig.mode = 'all';
    } else if (name === 'councillor') {
      // Councillor 是纯内部 Agent，隐藏不可见，仅供 council 内部使用
      sdkConfig.mode = 'subagent';
      sdkConfig.hidden = true;
    } else if (isSubagent(name)) {
      sdkConfig.mode = 'subagent';
    } else if (name === 'orchestrator') {
      sdkConfig.mode = 'primary';
    } else {
      // 自定义和 ACP Agent 默认为 subagent 模式
      sdkConfig.mode = 'subagent';
    }
  };

  /** 判断是否仅为内部 Agent（不应暴露为独立入口） */
  const isInternalOnly = (name: string): boolean => name === 'councillor';

  const entries: Array<[string, SDKAgentConfig]> = [];

  for (const a of agents) {
    const sdkConfig: SDKAgentConfig & {
      mcps?: string[];
      displayName?: string;
      hidden?: boolean;
    } = {
      ...a.config,
      description: a.description,
      mcps: getAgentMcpList(a.name, config),
    };

    if (a.displayName) {
      sdkConfig.displayName = a.displayName;
    }

    applyClassification(a.name, sdkConfig);

    const normalizedDisplayName = a.displayName
      ? normalizeDisplayName(a.displayName)
      : undefined;

    // 如果有 displayName 且非内部 Agent，注册两个条目：
    //   1. 以 displayName 为 key（用户可见）
    //   2. 以原始名称为 key，标记为 hidden（供内部引用但不显示）
    if (normalizedDisplayName && !isInternalOnly(a.name)) {
      entries.push([normalizedDisplayName, sdkConfig]);
      entries.push([a.name, { ...sdkConfig, hidden: true }]);
      continue;
    }

    // 无 displayName 或内部 Agent：仅以原始名称注册
    entries.push([a.name, sdkConfig]);
  }

  return Object.fromEntries(entries);
}

/**
 * 从配置中获取被禁用的 Agent 名称集合。
 *
 * 规则：
 *   - 如果用户指定了 disabled_agents，使用用户的列表
 *   - 否则使用 DEFAULT_DISABLED_AGENTS 默认列表
 *   - PROTECTED_AGENTS（受保护的 Agent）不能被禁用，会被自动过滤掉
 *
 * @param config - 可选的插件配置
 * @returns 被禁用的 Agent 名称集合
 */
export function getDisabledAgents(config?: PluginConfig): Set<string> {
  const userDisabled = config?.disabled_agents;
  const disabledSource =
    userDisabled !== undefined ? userDisabled : DEFAULT_DISABLED_AGENTS;
  const disabled = new Set<string>();
  for (const name of disabledSource) {
    if (!PROTECTED_AGENTS.has(name)) {
      disabled.add(name);
    }
  }
  return disabled;
}

/**
 * 获取所有已启用（未被禁用）的 Agent 名称列表。
 * 包含内置 Agent、自定义 Agent 和 ACP Agent。
 *
 * 注意：如果未启用 council 模式，council 会被自动加入禁用列表。
 *
 * @param config - 可选的插件配置
 * @returns 已启用的 Agent 名称数组
 */
export function getEnabledAgentNames(config?: PluginConfig): string[] {
  const disabled = getDisabledAgents(config);
  if (!config?.council) {
    disabled.add('council');
  }
  const customAgentNames = getCustomAgentNames(config).filter(
    (name) => !disabled.has(name),
  );
  const acpAgentNames = getAcpAgentNames(config).filter(
    (name) => !disabled.has(name),
  );
  return [
    ...ALL_AGENT_NAMES.filter((name) => !disabled.has(name)),
    ...customAgentNames,
    ...acpAgentNames,
  ];
}
