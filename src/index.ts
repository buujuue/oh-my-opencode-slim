// ============================================================================
// 导入区
// ============================================================================
// OpenCode 插件类型定义
import type { Plugin, ToolDefinition } from '@opencode-ai/plugin';
// Agent 工厂：创建 Agent 定义、配置、禁用列表
import { createAgents, getAgentConfigs, getDisabledAgents } from './agents';
// 编排器（orchestrator）的 prompt 构建函数
import { buildOrchestratorPrompt } from './agents/orchestrator';
// Companion 进程管理器 + 版本自动更新
import { CompanionManager } from './companion/manager';
import { ensureCompanionVersion } from './companion/updater';
// 配置加载与合并：Agent 覆盖配置类型、深度合并、加载配置、多路复用器配置
import {
  type AgentOverrideConfig,
  deepMerge,
  loadPluginConfig,
  type MultiplexerConfig,
} from './config';
// MCP 列表解析器（支持通配符 * 和排除符 !）
import { parseList } from './config/agent-mcps';
// Agent 别名映射（如 explore→explorer）
import { AGENT_ALIASES } from './config/constants';
// 运行时 preset 切换：当前/上一个 preset，以及设置当前 preset
import {
  getActiveRuntimePreset,
  getPreviousRuntimePreset,
  setActiveRuntimePreset,
} from './config/runtime-preset';
// Council 多 Agent 审议管理器
import { CouncilManager } from './council';
// 各种 OpenCode 生命周期钩子工厂函数
import {
  createApplyPatchHook,
  createAutoUpdateCheckerHook,
  createChatHeadersHook,
  createDeepworkCommandHook,
  createDelegateTaskRetryHook,
  createFilterAvailableSkillsHook,
  createJsonErrorRecoveryHook,
  createLoopCommandHook,
  createPhaseReminderHook,
  createPostFileToolNudgeHook,
  createReflectCommandHook,
  createTaskSessionManagerHook,
  ForegroundFallbackManager,
} from './hooks';
// 图片附件处理钩子（当 orchestrator 无法处理图片时转交给 @observer）
import { processImageAttachments } from './hooks/image-hook';
// 带 parts 分段结构的消息类型（用于 messages.transform 钩子）
import type { MessageWithParts } from './hooks/types';
// Interview 交互式提问管理器
import { createInterviewManager } from './interview';
// 内置 MCP 服务器定义
import { createBuiltinMcps } from './mcp';
// 多路复用器（tmux/zellij）：获取实例、会话管理、可用性后台检测
import {
  getMultiplexer,
  MultiplexerSessionManager,
  startAvailabilityCheck,
} from './multiplexer';
// 内置工具定义：ast-grep 搜索/替换、ACP 运行、取消任务、Council、Preset 管理、网页抓取
import {
  ast_grep_replace,
  ast_grep_search,
  createAcpRunTool,
  createCancelTaskTool,
  createCouncilTool,
  createPresetManager,
  createWebfetchTool,
} from './tools';
// TUI 状态记录：记录单个/全部 Agent 当前使用的模型与变体
import { recordTuiAgentModel, recordTuiAgentModels } from './tui-state';
// 通用工具：后台任务看板、@显示名 重写器、运行时 Agent 名解析
import {
  BackgroundJobBoard,
  createDisplayNameMentionRewriter,
  resolveRuntimeAgentName,
} from './utils';
// 环境变量插件开关检测（OH_MY_OPENCODE_SLIM_DISABLE）
import { isPluginDisabledByEnv } from './utils/env';
// 日志初始化与 log 函数
import { initLogger, log } from './utils/logger';
// 子 Agent 调用深度追踪器（防止无限递归委派）
import { SubagentDepthTracker } from './utils/subagent-depth';
// 系统消息合并器（将多条 system 合并为一条以兼容部分 provider）
import { collapseSystemInPlace } from './utils/system-collapse';

// ============================================================================
// 辅助函数与常量
// ============================================================================

/**
 * 尽力而为地把日志写入 OpenCode 的 app 日志通道。
 * 用 try/catch 包裹是因为 opencode v1.4.8–v1.4.9 在初始化阶段调用
 * client.app.log() 会触发中间件循环导致死锁。
 *
 * @param ctx    - 插件上下文（Plugin 第一个参数）
 * @param level  - 日志级别：error / warn / info
 * @param message - 日志消息文本
 */
async function appLog(
  ctx: Parameters<Plugin>[0],
  level: 'error' | 'warn' | 'info',
  message: string,
): Promise<void> {
  try {
    await ctx.client.app.log({
      body: { service: 'oh-my-opencode-slim', level, message },
    });
  } catch {
    // client.app.log 可能死锁或不可用；降级写到 stderr
    const prefix =
      level === 'error' ? 'ERROR' : level === 'warn' ? 'WARN' : 'INFO';
    console.error(`[oh-my-opencode-slim] ${prefix}: ${message}`);
  }
}

/* 健康检查阈值：插件加载成功时至少应注册的数量（低于会告警） */
const HEALTH_CHECK = {
  minAgents: 5,
  // 当未配置 council 和 ACP Agent 时的默认工具集合：
  // cancel_task, webfetch, ast_grep_search, ast_grep_replace
  minTools: 4,
  minMcps: 1,
} as const;

/**
 * 启动时预探测 jsdom 是否可用，避免第一次 webfetch 才静默失败。
 * 若 jsdom 无法导入或实例化，返回错误字符串（仅记录警告，不抛异常）；
 * 即使 webfetch 不可用，插件其余功能仍正常工作。
 */
async function probeJSDOM(): Promise<string | null> {
  try {
    const { JSDOM } = await import('jsdom');
    new JSDOM('<!DOCTYPE html><html><body>test</body></html>');
    return null;
  } catch (err) {
    return String(err);
  }
}

// 模块级运行时 preset 追踪。状态保存在 config/runtime-preset.ts，
// 在 client.config.update() → Instance.dispose() 触发的插件重新初始化
// 中依然存活。插件函数重新执行时会优先应用运行时 preset（而非配置文件
// 中的 preset），保证 /preset 切换在热重载后不丢失。

// ============================================================================
// 插件主入口
// ============================================================================
//
// ╔══════════════════════════════════════════════════════════════════════════════╗
// ║  二次开发注意事项（READ THIS BEFORE MODIFYING）                               ║
// ╚══════════════════════════════════════════════════════════════════════════════╝
//
// 1. 【变量提升模式】所有在 try 块内赋值、在下方 return 闭包中使用的变量，
//    必须先用 `let` 在外层声明（见下方"预先声明所有变量"区域）。
//    原因：try 块内用 const/let 声明的变量受块级作用域限制，闭包捕获不到。
//    规则：新增任何被钩子函数引用的变量，按同样模式在外层声明。
//
// 2. 【闭包捕获陷阱】返回的 { config(), event(), 'tool.execute.after'() ... }
//    对象中的所有函数都是闭包，它们捕获的是外层 `let` 声明的变量引用。
//    这意味着：若在 try 块内给某个变量赋新值（如 config = newConfig），
//    闭包里看到的是最新值，而不是赋值前的旧值。利用这一特性可实现热重载。
//
// 3. 【config() 钩子的重执行】当用户调用 client.config.update()（包括
//    /preset 切换后 Instance.dispose()）时，config() 钩子会被**重新执行**，
//    但外层插件函数不会重跑。因此：
//    - modelArrayMap / runtimeChains 等状态必须在闭包中保持最新
//    - 运行时 preset 覆盖必须在 config() 钩子中重新应用
//    - 新增配置项需要考虑"首次执行"和"重执行"两种路径
//
// 4. 【运行时 Preset 生命周期】getActiveRuntimePreset() 的状态存储在
//    config/runtime-preset.ts 中，**不受插件重初始化影响**。
//    loadPluginConfig() 只合并配置文件里的 preset，不含运行时 preset。
//    因此需要在 try 块开头（行 ~212）手动将运行时 preset 覆盖到 config 上。
//    config() 钩子中也有一段运行时 preset 覆盖逻辑，那是给重执行路径用的。
//
// 5. 【fail-open 模式】tool.execute.after 中的每个 post-tool 子钩子都用
//    try/catch 包裹（runPostToolHook 辅助函数）。单个钩子失败不影响其余。
//    新增 post-tool 钩子时务必遵循同一模式——否则一个钩子的异常会导致后续
//    钩子全部跳过，LLM 可能收到不完整的上下文。
//
// 6. 【session.deleted 双处理】event() 钩子中有两段 session.deleted 处理：
//    第一段通知 Companion，第二段清理 depthTracker + sessionAgentMap。
//    这两段逻辑独立，刻意分开以保持职责清晰。新增 session 生命周期逻辑时，
//    选择加入已有的合适段落，而非在末尾追加。
//
// 7. 【system.transform 注入时机】orchestrator 的 system prompt 在某些模式
//    （如 serve 模式）下可能不会在 config() 阶段注入，因为 Agent registry
//    构建早于插件 config 钩子执行。因此 experimental.chat.system.transform
//    钩子在每次 LLM 调用前检查并补注。如果新增需要保证"一定存在"的 system
//    内容，考虑在这个钩子里做兜底注入。
//
// 8. 【appLog 死锁风险】ctx.client.app.log() 在 OpenCode v1.4.8–v1.4.9
//    初始化阶段调用会触发中间件循环死锁。封装为 appLog() 辅助函数，
//    内部用 try/catch 包裹，降级写到 stderr。新增日志时优先使用 appLog
//    而非直接调用 ctx.client.app.log()。
//
// 9. 【模型数组解析】当用户在 agents.<name>.model 配置了数组（回退链），
//    config() 钩子取第一个写入 config，运行时 API 限流/错误的降级回退由
//    ForegroundFallbackManager 通过 event 钩子处理。这两个阶段互不干扰：
//    前者管启动选择，后者管运行时切换。不要混淆两者的职责。
//
// 10.【MCP 权限自动生成】config() 钩子中会为每个 Agent 自动生成 MCP 的
//    allow/deny 权限（基于 agents.<name>.mcps 白名单 + parseList 解析）。
//    权限键格式为 <sanitized_mcp_name>_*。如果某个 MCP 工具调用被拒绝，
//    首先检查这里的自动权限生成逻辑是否正确。
//
// 11.【消息转换管线顺序】experimental.chat.messages.transform 中三个子钩子
//    + 两个内联处理按固定顺序执行，顺序改变可能影响结果：
//    displayName重写 → image剥离 → task会话 → 阶段提醒 → skill过滤。
//
// 12.【健康检查阈值】HEALTH_CHECK 常量定义了启动后健康检查的最低注册数。
//    新增 Agent/工具/MCP 后记得同步检查阈值是否合理，避免误告警。
//
// 13.【jsdom 异步探测】probeJSDOM() 不 await——不能因 jsdom 探测阻塞插件
//    初始化。webfetch 的可用性在后台异步确认。新增类似的"可选依赖"探测时，
//    遵循同样的非阻塞模式。
//
// 14.【类型导出】文件末尾的 export type 供第三方消费插件类型使用。
//    新增可导出的类型定义时，在此处补充导出声明。
// ────────────────────────────────────────────────────────────────────────────
const OhMyOpenCodeLite: Plugin = async (ctx) => {
  // 生成当前会话 ID（精确到分钟，用于日志文件命名）
  const sessionId = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
  initLogger(sessionId);

  // 通过环境变量 OH_MY_OPENCODE_SLIM_DISABLE 可一键禁用整个插件
  if (isPluginDisabledByEnv()) {
    log('[plugin] disabled by OH_MY_OPENCODE_SLIM_DISABLE');
    return {};
  }

  // ── 预先声明所有变量（try 内赋值，return 闭包使用） ──
  // 这些变量需要跨越 try/catch 边界才能被下方 return 的钩子函数捕获，
  // 所以必须先在外层声明为未初始化的 let。
  //
  // 【二次开发】新增任何会被 return 闭包引用的变量时，必须在这里添加
  // `let xxx;` 声明。变量类型标注用 `ReturnType<typeof someFactory>` 或
  // 显式类型注解——在声明行写，不要在 try 内用 const 声明。
  let config: ReturnType<typeof loadPluginConfig>;       // 加载后的完整插件配置
  let disabledAgents: Set<string>;                      // 被禁用的 Agent 名集合
  let agentDefs: ReturnType<typeof createAgents>;       // Agent 原始定义数组
  let agents: ReturnType<typeof getAgentConfigs>;       // 转为 SDK 兼容格式的 Agent 字典
  let mcps: ReturnType<typeof createBuiltinMcps>;       // 内置 MCP 服务器字典
  let modelArrayMap: Record<string, Array<{ id: string; variant?: string }>>; // 每个 Agent 的模型数组（含变体）
  let runtimeChains: Record<string, string[]>;          // 每个 Agent 的模型 ID 回退链
  let multiplexerConfig: MultiplexerConfig;             // 多路复用器（tmux/zellij）配置
  let multiplexerEnabled: boolean;                      // 当前是否在多路复用器会话内且启用
  let depthTracker: SubagentDepthTracker;               // 子 Agent 委派深度追踪器
  let multiplexerSessionManager: MultiplexerSessionManager; // 多路复用器会话/窗格管理器
  let autoUpdateChecker: ReturnType<typeof createAutoUpdateCheckerHook>;   // 自动更新检查钩子
  let phaseReminderHook: ReturnType<typeof createPhaseReminderHook>;       // 工作流阶段提醒钩子
  let filterAvailableSkillsHook: ReturnType<typeof createFilterAvailableSkillsHook>; // 可用 skill 过滤钩子
  let sessionAgentMap: Map<string, string>;             // 会话 ID → 使用的 Agent 名（serve 模式用）
  let postFileToolNudgeHook: ReturnType<typeof createPostFileToolNudgeHook>; // 文件工具调用后提示钩子
  let chatHeadersHook: ReturnType<typeof createChatHeadersHook>;           // 聊天请求头注入钩子
  let delegateTaskRetryHook: ReturnType<typeof createDelegateTaskRetryHook>; // 委派任务失败重试引导钩子
  let applyPatchHook: ReturnType<typeof createApplyPatchHook>;             // apply_patch 参数兼容钩子
  let jsonErrorRecoveryHook: ReturnType<typeof createJsonErrorRecoveryHook>; // JSON 解析错误恢复钩子
  let foregroundFallback: ForegroundFallbackManager;    // 前台会话模型降级回退管理器
  let deepworkCommandHook: ReturnType<typeof createDeepworkCommandHook>;   // /deepwork 命令钩子
  let reflectCommandHook: ReturnType<typeof createReflectCommandHook>;     // /reflect 命令钩子
  let loopCommandHook: ReturnType<typeof createLoopCommandHook>;           // /loop 命令钩子
  let taskSessionManagerHook: ReturnType<typeof createTaskSessionManagerHook>; // task 会话（复用后台任务）管理钩子
  let backgroundJobBoard: BackgroundJobBoard;           // 后台任务（可复用会话）看板
  let interviewManager: ReturnType<typeof createInterviewManager>;         // /interview 交互式提问管理器
  let presetManager: ReturnType<typeof createPresetManager>;               // /preset 切换管理器
  let companionManager: CompanionManager;               // Companion 进程生命周期管理器
  let councilTools: ReturnType<typeof createCouncilTool>;                  // /council 工具（条件创建）
  let cancelTaskTools: ReturnType<typeof createCancelTaskTool>;            // cancel_task 工具
  let acpRunTools: Record<string, ReturnType<typeof createAcpRunTool>>;    // acp_run 工具（按 ACP Agent 配置情况创建）
  let webfetch: ReturnType<typeof createWebfetchTool>;                     // webfetch 网页抓取工具
  let tools: Record<string, ToolDefinition>;            // 所有最终注册的工具字典
  let rewriteDisplayNameMentions: ReturnType<typeof createDisplayNameMentionRewriter>; // @显示名 → @Agent名 重写器

  // 初始化后健康检查用的计数器（try 内赋值，外部判断）
  let toolCount = 0;

  try {
    // ── 1. 加载配置文件（合并全局 + 项目级 + preset 覆盖） ──
    config = loadPluginConfig(ctx.directory);

    // 安全网：如果通过 /preset 命令切换过运行时 preset，且 OpenCode 触发
    // 了整个插件函数的重跑（不只是 config() 钩子），这里把 preset 覆盖回
    // config.preset，确保 Agent 用正确的模型创建。当前只有 config() 钩子
    // 在 Instance.dispose() 后会重跑，所以这是一道防御性保险。
    const runtimePreset = getActiveRuntimePreset();
    if (runtimePreset && config.presets?.[runtimePreset]) {
      config.preset = runtimePreset;
      // 把运行时 preset 的 Agent 覆盖重新合并到 config.agents
      // （loadPluginConfig 只合并了配置文件里的 preset，不含运行时的）
      // 运行时 preset 是 override 语义，所以放在后面赢过配置文件 preset
      const presetAgents = config.presets[runtimePreset];
      config.agents = deepMerge(config.agents, presetAgents);
    } else if (runtimePreset) {
      // 上次切过的 preset 现在在配置里找不到了 → 清除过期状态
      setActiveRuntimePreset(null);
    }

    // ── 2. 构建 Agent 相关基础数据 ──
    disabledAgents = getDisabledAgents(config); // 算出被禁用的 Agent 集合
    // 创建 @显示名 ↔ @Agent名 的重写器（消息里 @自定义名会转成真正的 Agent 名）
    rewriteDisplayNameMentions = createDisplayNameMentionRewriter(config);
    // 创建原始 Agent 定义数组（含 prompt、权限等完整结构）
    agentDefs = createAgents(config, { projectDirectory: ctx.directory });
    // 把原始定义转换为 OpenCode SDK 兼容的 Agent 字典格式
    agents = getAgentConfigs(config, { projectDirectory: ctx.directory });

    // 从 agentDefs._modelArray 一次性构建两个数据结构：
    //   modelArrayMap   → Agent 名 → 完整模型数组（含 variant）
    //   runtimeChains   → Agent 名 → 仅模型 ID 的回退链（降级用）
    // 当用户在 agents.<name>.model 中配置了数组形式模型时会填充这两个对象
    modelArrayMap = {} as Record<
      string,
      Array<{ id: string; variant?: string }>
    >;
    runtimeChains = {} as Record<string, string[]>;
    for (const agentDef of agentDefs) {
      if (agentDef._modelArray?.length) {
        modelArrayMap[agentDef.name] = agentDef._modelArray;
        runtimeChains[agentDef.name] = agentDef._modelArray.map((m) => m.id);
      }
    }

    // ── 3. 解析多路复用器（tmux/zellij）配置，缺项补默认值 ──
    multiplexerConfig = {
      type: config.multiplexer?.type ?? 'none',         // none / tmux / zellij
      layout: config.multiplexer?.layout ?? 'main-vertical', // 子 Agent 窗格布局
      main_pane_size: config.multiplexer?.main_pane_size ?? 60, // 主窗格百分比
      zellij_pane_mode: config.multiplexer?.zellij_pane_mode ?? 'agent-tab', // zellij 模式
    };

    // 判断多路复用器是否可用（配置了 + 当前在多路复用器会话内）
    const multiplexer = getMultiplexer(multiplexerConfig);
    multiplexerEnabled =
      multiplexerConfig.type !== 'none' &&
      multiplexer !== null &&
      multiplexer.isInsideSession();

    log('[plugin] initialized with multiplexer config', {
      multiplexerConfig,
      enabled: multiplexerEnabled,
      directory: ctx.directory,
    });

    // 若启用多路复用器，后台定时检测 tmux/zellij 二进制是否仍可执行
    if (multiplexerEnabled) {
      startAvailabilityCheck(multiplexerConfig);
    }

    // ── 4. 初始化各种管理器与钩子 ──
    depthTracker = new SubagentDepthTracker(); // 子 Agent 委派深度追踪

    // Council 工具：仅当 config.council 有配置时才创建（否则返回空对象）
    councilTools = config.council
      ? createCouncilTool(
          ctx,
          new CouncilManager(ctx, config, depthTracker, multiplexerEnabled),
        )
      : {};

    // 创建内置 MCP 服务器（传入禁用列表 + websearch 配置）
    mcps = createBuiltinMcps(config.disabled_mcps, config.websearch);
    // acp_run 工具：仅当配置了至少一个 ACP Agent 时才启用
    acpRunTools =
      Object.keys(config.acpAgents ?? {}).length > 0
        ? { acp_run: createAcpRunTool(config.acpAgents) }
        : {};
    // 网页抓取工具
    webfetch = createWebfetchTool(ctx);
    // 后台任务看板（复用会话的上限、读取上下文参数）
    backgroundJobBoard = new BackgroundJobBoard({
      maxReusablePerAgent: config.backgroundJobs?.maxSessionsPerAgent ?? 2,
      readContextMinLines: config.backgroundJobs?.readContextMinLines ?? 10,
      readContextMaxFiles: config.backgroundJobs?.readContextMaxFiles ?? 8,
    });

    // 多路复用器会话管理器：处理 OpenCode 内置 Task 工具的会话，
    // 负责在 tmux/zellij 里 spawn/销毁窗格
    multiplexerSessionManager = new MultiplexerSessionManager(
      ctx,
      multiplexerConfig,
      backgroundJobBoard,
    );
    // 后台任务结束（terminal 状态）时，通知多路复用器重试延迟关闭空闲窗格
    backgroundJobBoard.addTerminalStateListener((taskID) => {
      void multiplexerSessionManager.retryDeferredIdleClose(taskID);
    });

    // 自动更新检查钩子：插件更新 + Companion 更新
    autoUpdateChecker = createAutoUpdateCheckerHook(ctx, {
      autoUpdate: config.autoUpdate ?? true,
      companion: config.companion,
    });

    // 工作流阶段提醒钩子（Plan/Spec/Execute 合规提示）
    phaseReminderHook = createPhaseReminderHook();

    // 可用 Skill 过滤钩子（根据 Agent/配置只暴露合适的 Skill）
    filterAvailableSkillsHook = createFilterAvailableSkillsHook(ctx, config);

    // 会话 ID → Agent 名 的映射（serve 模式下 system prompt 注入用）
    sessionAgentMap = new Map<string, string>();

    // 文件工具调用后提示钩子（只在 orchestrator 会话注入）
    postFileToolNudgeHook = createPostFileToolNudgeHook({
      shouldInject: (sessionID) =>
        sessionAgentMap.get(sessionID) === 'orchestrator',
    });

    // 聊天请求头注入钩子（附加额外请求头）
    chatHeadersHook = createChatHeadersHook(ctx);

    // 委派任务失败时的重试引导钩子
    delegateTaskRetryHook = createDelegateTaskRetryHook(ctx);

    // apply_patch 参数兼容钩子（修正旧格式 patch 参数）
    applyPatchHook = createApplyPatchHook(ctx);
    // JSON 解析错误恢复钩子（模型输出不合法 JSON 时自动修复并重试）
    jsonErrorRecoveryHook = createJsonErrorRecoveryHook(ctx);

    // 前台模型降级回退管理器：API 限流/错误时自动切到回退链下一个模型
    foregroundFallback = new ForegroundFallbackManager(
      ctx.client,
      runtimeChains,
      config.fallback?.enabled !== false &&
        Object.keys(runtimeChains).length > 0,
    );

    // 三个自定义命令钩子：/deepwork /reflect /loop
    deepworkCommandHook = createDeepworkCommandHook();
    reflectCommandHook = createReflectCommandHook();
    loopCommandHook = createLoopCommandHook();
    // task 会话管理器钩子（管理可复用后台会话）
    taskSessionManagerHook = createTaskSessionManagerHook(ctx, {
      maxSessionsPerAgent: config.backgroundJobs?.maxSessionsPerAgent ?? 2,
      readContextMinLines: config.backgroundJobs?.readContextMinLines ?? 10,
      readContextMaxFiles: config.backgroundJobs?.readContextMaxFiles ?? 8,
      backgroundJobBoard,
      // 只管理 orchestrator 产生的会话（子 Agent 交给 Task 工具自身处理）
      shouldManageSession: (sessionID) =>
        sessionAgentMap.get(sessionID) === 'orchestrator',
    });
    // /interview 交互式提问管理器
    interviewManager = createInterviewManager(ctx, config);
    // /preset 切换管理器
    presetManager = createPresetManager(ctx, config);
    // Companion 进程管理器（用当前 pid 作实例标识）
    companionManager = new CompanionManager(
      `proc_${process.pid}`,
      ctx.directory,
      config.companion,
    );
    // cancel_task 工具（取消运行中的任务）
    cancelTaskTools = createCancelTaskTool({
      client: ctx.client,
      backgroundJobBoard,
      shouldManageSession: (sessionID) =>
        sessionAgentMap.get(sessionID) === 'orchestrator',
    });

    // ── 5. 汇总所有工具 → 按用户 disabled_tools 列表过滤 ──
    tools = {
      ...councilTools,          // council 审议工具（可选）
      ...cancelTaskTools,       // cancel_task 取消任务
      ...acpRunTools,           // acp_run 外部 ACP 调用（可选）
      webfetch,                 // 网页抓取
      ast_grep_search,          // AST-Grep 搜索
      ast_grep_replace,         // AST-Grep 替换
    };
    // 用户配置里禁用的工具，从最终字典里剔除
    if (config.disabled_tools && config.disabled_tools.length > 0) {
      const disabledTools = new Set(config.disabled_tools);
      tools = Object.fromEntries(
        Object.entries(tools).filter(([name]) => !disabledTools.has(name)),
      );
    }

    toolCount = Object.keys(tools).length;
  } catch (err) {
    // 初始化失败：在重新抛错前写入明显日志，避免用户只看到"插件已加载但空空如也"
    log('[plugin] FATAL: init failed', String(err));
    await appLog(
      ctx,
      'error',
      `INIT FAILED: ${String(err)}. Report at github.com/alvinunreal/oh-my-opencode-slim/issues/310`,
    );
    throw err;
  }

  // ── 健康检查：注册数低于阈值则告警（不阻塞） ──
  const agentCount = Object.keys(agents).length;
  const mcpCount = Object.keys(mcps).length;
  // 若用户显式禁用了所有内置 MCP，则 MCP 阈值降为 0（不告警）
  const mcpThreshold =
    config.disabled_mcps && config.disabled_mcps.length > 0
      ? 0
      : HEALTH_CHECK.minMcps;

  if (
    agentCount < HEALTH_CHECK.minAgents ||
    toolCount < HEALTH_CHECK.minTools ||
    mcpCount < mcpThreshold
  ) {
    // 注册数太低通常说明依赖加载失败（如 jsdom 导入失败等），给用户明确提示
    const msg = [
      'Health check: registrations suspiciously low.',
      `  agents: ${agentCount} (expected >=${HEALTH_CHECK.minAgents})`,
      `  tools:  ${toolCount} (expected >=${HEALTH_CHECK.minTools})`,
      `  mcps:   ${mcpCount} (expected >=${mcpThreshold})`,
      'This usually means a dependency failed to resolve (jsdom, etc).',
      'If you recently updated opencode, see:',
      '  github.com/alvinunreal/oh-my-opencode-slim/issues/310',
    ].join('\n');
    log(`[plugin] WARN: ${msg}`);
    await appLog(ctx, 'warn', msg);
  } else {
    log('[plugin] health check passed', {
      agents: agentCount,
      tools: toolCount,
      mcps: mcpCount,
    });
  }

  // ── 异步探测 jsdom（非阻塞，不 await） ──
  // 不 await 这里：不能让 jsdom 探测阻塞初始化。
  // 如果 jsdom 有问题，告警会在启动后的短时间内出现在日志里。
  probeJSDOM().then((err) => {
    if (err) {
      const msg = `jsdom probe failed; webfetch tool will not work: ${err}`;
      log(`[plugin] WARN: ${msg}`);
      appLog(ctx, 'warn', msg).catch(() => {});
    }
  });

  // ── Companion 版本保证（启动时更新） ──
  if (config.companion?.enabled === true) {
    try {
      const companionResult = await ensureCompanionVersion({
        config: config.companion,
        downloadTimeoutMs: 3_000, // 下载超时 3 秒
        lockTimeoutMs: 500,       // 文件锁超时 500ms
      });
      if (companionResult.status === 'installed') {
        log('[companion] updated before startup', companionResult.version);
      } else if (companionResult.status === 'failed') {
        log('[companion] startup update failed', companionResult.error);
      }
    } catch (err) {
      log('[companion] startup update failed', String(err));
    }
  }

  // 通知 Companion 管理器：插件加载完成
  companionManager.onLoad();

  /**
   * 根据 TUI 中显示的模型 ID，反查对应的 variant 变体名。
   * 优先级：模型数组回退链 → agents.<name>.variant 配置
   *
   * @param agentName - Agent 名
   * @param model     - 形如 provider/modelId 的模型完整 ID
   * @returns 该模型在配置里对应的 variant（没配就 undefined）
   */
  function resolveTuiVariantForModel(
    agentName: string,
    model: string,
  ): string | undefined {
    // 先取 agents.<name> 下直接配的 variant 作为默认兜底
    const configEntry = config.agents?.[agentName];
    const defaultVariant =
      typeof configEntry?.variant === 'string'
        ? configEntry.variant
        : undefined;
    // 在该 Agent 的模型数组（回退链）里过滤所有 id 匹配项
    const chainMatches = modelArrayMap[agentName]?.filter(
      (entry) => entry.id === model,
    );
    if (chainMatches) {
      // 恰好一个匹配 → 用匹配到的 variant，否则回退 defaultVariant
      if (chainMatches.length === 1) {
        return chainMatches[0].variant ?? defaultVariant;
      }
      return undefined; // 多个同名 id 冲突 → 无法判断，不显示 variant
    }

    // 不在回退链里时：若 model 与 agents.<name>.model 字符串完全相同，
    // 且有 variant 配置，也显示该 variant
    if (
      typeof configEntry?.model === 'string' &&
      configEntry.model === model &&
      defaultVariant
    ) {
      return defaultVariant;
    }

    return undefined;
  }

  // ==========================================================================
  // 插件导出：注册给 OpenCode 的各种钩子
  // ==========================================================================
  return {
    name: 'oh-my-opencode-slim', // 插件名（日志与 UI 标识）

    // 导出注册的 Agent、工具、MCP 三大类
    agent: agents,
    tool: tools,
    mcp: mcps,

    // ── config() 钩子：合并插件配置到 OpenCode 全局 config ──
    config: async (opencodeConfig: Record<string, unknown>) => {
      // 设置 default_agent 为 orchestrator（仅当用户没配且插件没禁用此行为时）
      if (
        config.setDefaultAgent !== false &&
        !(opencodeConfig as { default_agent?: string }).default_agent
      ) {
        (opencodeConfig as { default_agent?: string }).default_agent =
          'orchestrator';
      }

      // 合并 Agent 配置：每个 Agent 浅合并，保留 opencode.json 中用户自定义字段
      // （如用户额外加的 tools、permission 等）
      if (!opencodeConfig.agent) {
        // 用户没写 agent 字段 → 直接把插件的所有 Agent 塞进去
        opencodeConfig.agent = { ...agents };
      } else {
        // 用户已经写了部分 agent 配置 → 逐个浅合并
        for (const [name, pluginAgent] of Object.entries(agents)) {
          const existing = (opencodeConfig.agent as Record<string, unknown>)[
            name
          ] as Record<string, unknown> | undefined;
          if (existing) {
            // 浅合并：插件默认值在前，用户覆盖在后（用户赢）
            (opencodeConfig.agent as Record<string, unknown>)[name] = {
              ...pluginAgent,
              ...existing,
            };
          } else {
            // 用户没配这个 Agent → 直接写入插件的默认值
            (opencodeConfig.agent as Record<string, unknown>)[name] = {
              ...pluginAgent,
            };
          }
        }
      }
      const configAgent = opencodeConfig.agent as Record<string, unknown>;

      // 前台 Agent 模型解析：启动时从 _modelArray 里取第一个模型写回 config。
      //
      // 注意：对话过程中遇到 API 限流/报错的"运行时降级回退"由另外的
      // ForegroundFallbackManager（通过 event 钩子）处理，这里只处理启动阶段
      // 的模型选择。
      if (Object.keys(modelArrayMap).length > 0) {
        for (const [agentName, models] of Object.entries(modelArrayMap)) {
          if (models.length === 0) continue;

          // 取模型数组中的第一个。注意：不是所有 provider 都需要
          // opencodeConfig.provider 里有配置——有些由 opencode 自动加载
          // （如 github-copilot、openrouter）。在 config 钩子阶段无法区分
          // 这些与未配置的 provider，所以这里不做 provider 配置检查，
          // 运行时降级统一交给 ForegroundFallbackManager 处理。
          const chosen = models[0];
          const entry = configAgent[agentName] as
            | Record<string, unknown>
            | undefined;
          if (entry) {
            // 已存在：覆盖 model 与（可选的）variant
            entry.model = chosen.id;
            if (chosen.variant) {
              entry.variant = chosen.variant;
            }
          } else {
            // slim 里有这个 Agent，但 opencodeConfig.agent 里没有 → 新建条目
            (configAgent as Record<string, unknown>)[agentName] = {
              model: chosen.id,
              ...(chosen.variant ? { variant: chosen.variant } : {}),
            };
          }
          log('[plugin] resolved model from array', {
            agent: agentName,
            model: chosen.id,
            variant: chosen.variant,
          });
        }
      }

      // 运行时 preset 覆盖：如果用 /preset 切过 preset，把 preset 中
      // 每个 Agent 的 model/variant/temperature 写回到最终 config。
      // 这段必须在普通模型解析之后执行：因为 dispose() 后 config() 钩子
      // 重新执行时拿到的 modelArrayMap 可能是旧值，但运行时 preset 数据
      // 在闭包捕获的 `config` 变量中是最新的。
      const runtimePresetName = getActiveRuntimePreset();
      if (runtimePresetName && config.presets?.[runtimePresetName]) {
        const runtimePreset = config.presets[runtimePresetName];
        for (const [agentName, override] of Object.entries(runtimePreset)) {
          // 解析历史遗留的别名（如 "explore" → "explorer"），
          // 保证用了别名的 preset 在这个路径也能正确工作
          const resolvedName = AGENT_ALIASES[agentName] ?? agentName;
          const entry = configAgent[resolvedName] as
            | Record<string, unknown>
            | undefined;
          if (!entry) continue;

          // 处理 model（支持字符串 / 对象数组两种配置形式）
          if (typeof override.model === 'string') {
            entry.model = override.model;
          } else if (
            Array.isArray(override.model) &&
            override.model.length > 0
          ) {
            const first = override.model[0];
            entry.model = typeof first === 'string' ? first : first.id;
            // 从数组形式的 model 条目中提取内联 variant
            if (typeof first !== 'string' && first.variant) {
              entry.variant = first.variant;
            }
          }
          // 显式设置或清除标量字段（variant / temperature / options）。
          // 这样切 Preset：如果 A 设了某个字段、B 没设，就不会残留 A 的旧值。
          if (typeof override.variant === 'string') {
            entry.variant = override.variant;
          } else if ('variant' in override) {
            delete entry.variant; // preset 明确写了 variant: null/undefined → 删除
          }
          if (typeof override.temperature === 'number') {
            entry.temperature = override.temperature;
          } else if ('temperature' in override) {
            delete entry.temperature;
          }
          if (
            override.options &&
            typeof override.options === 'object' &&
            !Array.isArray(override.options)
          ) {
            entry.options = override.options;
          } else if ('options' in override) {
            delete entry.options;
          }
          log('[plugin] runtime preset override', {
            preset: runtimePresetName,
            agent: agentName,
            model: entry.model as string,
          });
        }

        // 还原"上一个 preset 设过、新 preset 没设"的 Agent 字段。
        // 上面的模型解析会覆盖 preset-manager 发的重置值，所以这里
        // 从配置文件的 baseline 再重新应用一次。
        const prevPresetName = getPreviousRuntimePreset();
        if (prevPresetName && config.presets?.[prevPresetName]) {
          const prevPreset = config.presets[prevPresetName];
          // 先算出新 preset 已经覆盖的 Agent 名集合（解析别名后），
          // 这些 Agent 不需要再从旧 preset 还原
          const newPresetResolved = new Set(
            Object.keys(runtimePreset).map((k) => AGENT_ALIASES[k] ?? k),
          );
          for (const agentName of Object.keys(prevPreset)) {
            const resolvedName = AGENT_ALIASES[agentName] ?? agentName;
            if (newPresetResolved.has(resolvedName)) continue; // 新 preset 管了，跳过
            const entry = configAgent[resolvedName] as
              | Record<string, unknown>
              | undefined;
            if (!entry) continue;
            // 还原为配置文件 baseline。用上一次 preset 的 override 做
            // 参考：即使 baseline 没定义某个字段，只要旧 preset 写过，
            // 也需要明确清理掉残留值。
            const baseline = config.agents?.[resolvedName];
            const prevOverride = prevPreset[agentName] as
              | AgentOverrideConfig
              | undefined;
            if (typeof baseline?.model === 'string') {
              entry.model = baseline.model;
            }
            if (typeof baseline?.variant === 'string') {
              entry.variant = baseline.variant;
            } else if (prevOverride && 'variant' in prevOverride) {
              delete entry.variant;
            }
            if (typeof baseline?.temperature === 'number') {
              entry.temperature = baseline.temperature;
            } else if (prevOverride && 'temperature' in prevOverride) {
              delete entry.temperature;
            }
            if (
              baseline?.options &&
              typeof baseline.options === 'object' &&
              !Array.isArray(baseline.options)
            ) {
              entry.options = baseline.options;
            } else if (prevOverride && 'options' in prevOverride) {
              delete entry.options;
            }
            log('[plugin] runtime preset reset from previous', {
              previousPreset: prevPresetName,
              agent: resolvedName,
              model: entry.model as string,
            });
          }
        }
      }

      // ── 记录 TUI 中展示用的每个 Agent 的模型与变体 ──
      const tuiAgentModels: Record<string, string> = {};
      const tuiAgentVariants: Record<string, string> = {};
      for (const agentDef of agentDefs) {
        if (agentDef.name === 'councillor') continue; // councillor 是 council 内部用的，不展示

        const entry = configAgent[agentDef.name] as
          | Record<string, unknown>
          | undefined;
        // 模型优先级：合并后的 config → runtimeChain 第一个 → agentDef 默认
        const resolvedModel =
          typeof entry?.model === 'string'
            ? entry.model
            : runtimeChains[agentDef.name]?.[0]
              ? runtimeChains[agentDef.name][0]
              : typeof agentDef.config.model === 'string'
                ? agentDef.config.model
                : undefined;
        // variant 优先级：合并后的 config → agentDef 默认
        const resolvedVariant =
          typeof entry?.variant === 'string'
            ? entry.variant
            : typeof agentDef.config.variant === 'string'
              ? agentDef.config.variant
              : undefined;

        tuiAgentModels[agentDef.name] = resolvedModel ?? 'default';
        if (resolvedVariant) {
          tuiAgentVariants[agentDef.name] = resolvedVariant;
        }
      }
      // 写入 TUI 全局状态，供侧边栏/状态栏展示
      recordTuiAgentModels({
        agentModels: tuiAgentModels,
        agentVariants: tuiAgentVariants,
      });

      // ── 合并 MCP 服务器配置 ──
      const configMcp = opencodeConfig.mcp as
        | Record<string, unknown>
        | undefined;
      if (!configMcp) {
        // 用户没写 mcp 字段 → 直接写入插件的所有内置 MCP
        opencodeConfig.mcp = { ...mcps };
      } else {
        // 用户写了 → Object.assign 合并（内置 MCP 先入，用户自定义不会被覆盖）
        Object.assign(configMcp, mcps);
      }

      // 取出合并后的所有 MCP 名字（内置 + 用户自定义）
      const mergedMcpConfig = opencodeConfig.mcp as
        | Record<string, unknown>
        | undefined;
      const allMcpNames = Object.keys(mergedMcpConfig ?? mcps);

      // ── 给每个 Agent 按其 mcps 列表生成对应的 permission 规则 ──
      for (const [agentName, agentConfig] of Object.entries(agents)) {
        const agentMcps = (agentConfig as { mcps?: string[] })?.mcps;
        if (!agentMcps) continue; // 该 Agent 没声明 mcps 白名单，跳过

        // 保证 Agent 的 config 条目 + permission 对象存在
        if (!configAgent[agentName]) {
          configAgent[agentName] = { ...agentConfig };
        }
        const agentConfigEntry = configAgent[agentName] as Record<
          string,
          unknown
        >;
        const agentPermission = (agentConfigEntry.permission ?? {}) as Record<
          string,
          unknown
        >;

        // 解析 Agent 的 mcps 列表，支持通配符 * 和排除符 !
        // 例：['*', '!context7'] → 允许所有 MCP 除 context7
        const allowedMcps = parseList(agentMcps, allMcpNames);

        // 给每个 MCP 生成对应权限：MCP 工具统一命名为 <server>_<tool>，
        // 所以用 <server>_* 作为权限键来一次性放行/拒绝该 MCP 全部工具
        for (const mcpName of allMcpNames) {
          // 把 MCP 名中的特殊字符替换成下划线，得到合法的 permission 键名
          const sanitizedMcpName = mcpName.replace(/[^a-zA-Z0-9_-]/g, '_');
          const permissionKey = `${sanitizedMcpName}_*`;
          const action = allowedMcps.includes(mcpName) ? 'allow' : 'deny';

          // 仅当用户没显式配置过时才设置（用户配置优先）
          if (!(permissionKey in agentPermission)) {
            agentPermission[permissionKey] = action;
          }
        }

        // 把填好的 permission 写回 Agent 配置
        agentConfigEntry.permission = agentPermission;
      }

      // ── 注册自定义斜杠命令 ──
      interviewManager.registerCommand(opencodeConfig); // /interview
      deepworkCommandHook.registerCommand(opencodeConfig); // /deepwork
      reflectCommandHook.registerCommand(opencodeConfig);   // /reflect
      loopCommandHook.registerCommand(opencodeConfig);      // /loop
      presetManager.registerCommand(opencodeConfig);        // /preset
    },

    // ── event() 钩子：监听 OpenCode 所有运行时事件 ──
    event: async (input) => {
      // 统一把 event 声明成带完整结构的类型（SDK 里可能没给这么细的字段）
      const event = input.event as {
        type: string;
        properties?: {
          info?: {
            id?: string;
            parentID?: string;
            title?: string;
            agent?: string;
            providerID?: string;
            modelID?: string;
            model?: {
              providerID?: string;
              modelID?: string;
            };
            sessionID?: string;
          };
          sessionID?: string;
          id?: string;
          requestID?: string;
          status?: { type: string };
        };
      };

      // message.updated：消息更新时记录每个 Agent 实际用的模型+变体（用于 TUI 展示）
      if (event.type === 'message.updated') {
        const info = event.properties?.info;
        // providerID 可能在两个位置，兼容两种布局
        const providerID =
          typeof info?.providerID === 'string'
            ? info.providerID
            : typeof info?.model?.providerID === 'string'
              ? info.model.providerID
              : undefined;
        const modelID =
          typeof info?.modelID === 'string'
            ? info.modelID
            : typeof info?.model?.modelID === 'string'
              ? info.model.modelID
              : undefined;
        if (typeof info?.agent === 'string' && providerID && modelID) {
          // 解析可能的别名到真正的 Agent 名
          const agentName = resolveRuntimeAgentName(config, info.agent);
          const model = `${providerID}/${modelID}`;
          // 反查 variant 变体名
          const variant = resolveTuiVariantForModel(agentName, model);
          recordTuiAgentModel({
            agentName,
            model,
            variant: variant ?? null,
          });
        }
      }

      // session.created：记录父子会话关系（用于委派深度追踪器防递归）
      if (event.type === 'session.created') {
        const childSessionId = event.properties?.info?.id;
        const parentSessionId = event.properties?.info?.parentID;
        if (depthTracker && childSessionId && parentSessionId) {
          depthTracker.registerChild(parentSessionId, childSessionId);
        }
      }

      // 多路复用器（tmux/zellij）会话窗格管理：创建/状态/删除
      await multiplexerSessionManager.onSessionCreated(event);
      // idle 事件先处理，保证子窗格尽早关闭（即使后续钩子还有工作）
      await multiplexerSessionManager.onSessionStatus(event);
      await multiplexerSessionManager.onSessionDeleted(event);

      // 前台模型降级回退：检测 API 限流/错误并切换到回退链下一个模型
      await foregroundFallback.handleEvent(input.event);

      // 自动更新检查（有新版本时发提示）
      await autoUpdateChecker.event(input);

      // /interview 命令交互事件处理
      await interviewManager.handleEvent(
        input as {
          event: { type: string; properties?: Record<string, unknown> };
        },
      );

      // task 可复用后台会话管理事件处理
      await taskSessionManagerHook.event(
        input as {
          event: {
            type: string;
            properties?: { info?: { id?: string }; sessionID?: string };
          };
        },
      );

      // Companion 交互状态：权限/问题询问时 → 通知 Companion "等待输入"
      if (
        event.type === 'permission.asked' ||
        event.type === 'question.asked'
      ) {
        companionManager.onWaitingInput();
      }
      // 权限/问题 回答/拒绝 → 通知 Companion "输入已解决"
      if (
        event.type === 'permission.replied' ||
        event.type === 'question.replied' ||
        event.type === 'question.rejected'
      ) {
        companionManager.onInputResolved();
      }

      // session.status：同步会话状态给 Companion（idle/busy 等）
      if (input.event.type === 'session.status') {
        const props = input.event.properties as
          | { sessionID?: string; status?: { type?: string } }
          | undefined;
        const sessionID = props?.sessionID;
        companionManager.onSessionStatus({
          sessionId: sessionID,
          agent: sessionID ? sessionAgentMap.get(sessionID) : undefined,
          status: props?.status?.type,
        });
      }

      // session.deleted（第一处）：通知 Companion 会话已删除
      if (input.event.type === 'session.deleted') {
        const props = input.event.properties as
          | { info?: { id?: string }; sessionID?: string }
          | undefined;
        const sessionID = props?.info?.id ?? props?.sessionID;
        companionManager.onSessionDeleted(sessionID);
      }

      // session.deleted（第二处）：清理会话相关的本地状态
      if (input.event.type === 'session.deleted') {
        const props = input.event.properties as
          | { info?: { id?: string }; sessionID?: string }
          | undefined;
        const sessionID = props?.info?.id ?? props?.sessionID;

        if (depthTracker && sessionID) {
          depthTracker.cleanup(sessionID); // 从深度追踪器中移除
        }
        if (sessionID) {
          sessionAgentMap.delete(sessionID); // 清掉会话→Agent 映射
        }
      }
    },

    // ── tool.execute.before：工具真正执行前拦截 ──
    // 这里只做两件事：修正 apply_patch 旧格式参数 + task 会话管理
    'tool.execute.before': async (input, output) => {
      // apply_patch 旧参数格式兼容（修正过期的 patch 参数）
      await applyPatchHook['tool.execute.before'](
        input as {
          tool: string;
          directory?: string;
        },
        output as {
          args?: { patchText?: unknown; [key: string]: unknown };
        },
      );

      // task 会话管理器：记录哪些 session 正在使用可复用后台会话
      await taskSessionManagerHook['tool.execute.before'](
        input as {
          tool: string;
          sessionID?: string;
          callID?: string;
        },
        output as { args?: unknown },
      );
    },

    // ── command.execute.before：自定义命令执行前拦截 ──
    // 所有注册的斜杠命令在这里处理，把用户输入转成结构化的 parts
    'command.execute.before': async (input, output) => {
      await interviewManager.handleCommandExecuteBefore(
        input as {
          command: string;
          sessionID: string;
          arguments: string;
        },
        output as { parts: Array<{ type: string; text?: string }> },
      );

      await presetManager.handleCommandExecuteBefore(
        input as {
          command: string;
          sessionID: string;
          arguments: string;
        },
        output as { parts: Array<{ type: string; text?: string }> },
      );

      await deepworkCommandHook.handleCommandExecuteBefore(
        input as {
          command: string;
          sessionID: string;
          arguments: string;
        },
        output as { parts: Array<{ type: string; text?: string }> },
      );

      await reflectCommandHook.handleCommandExecuteBefore(
        input as {
          command: string;
          sessionID: string;
          arguments: string;
        },
        output as { parts: Array<{ type: string; text?: string }> },
      );

      await loopCommandHook.handleCommandExecuteBefore(
        input as {
          command: string;
          sessionID: string;
          arguments: string;
        },
        output as { parts: Array<{ type: string; text?: string }> },
      );
    },

    // ── chat.headers：聊天请求发出前注入请求头 ──
    'chat.headers': chatHeadersHook['chat.headers'],

    // ── chat.message：每次聊天消息时记录"会话→使用的 Agent"映射 ──
    // （serve 模式下 system prompt 注入需要用到这个映射）
    'chat.message': async (
      input: { sessionID: string; agent?: string },
      output?: { message?: { agent?: string } },
    ) => {
      // Agent 名可能在 input 或 output 里，先拿到原始值再解析别名
      const rawAgent = input.agent ?? output?.message?.agent;
      const agent = rawAgent
        ? resolveRuntimeAgentName(config, rawAgent)
        : undefined;

      // 如果解析出了别名，同步写回 output.message.agent（让 UI 显示解析后的名）
      if (
        agent &&
        output?.message &&
        typeof output.message.agent === 'string'
      ) {
        output.message.agent = agent;
      }

      if (agent) {
        sessionAgentMap.set(input.sessionID, agent);
        // 收到 chat.message 说明该会话正在工作。
        // 这也补了一条 race：session.status busy 可能在 Agent 名知道之前触发。
        companionManager.onSessionStatus({
          sessionId: input.sessionID,
          agent,
          status: 'busy',
        });
      }
    },

    // ── experimental.chat.system.transform：
    //    LLM 调用前改写 system 提示词数组
    //
    // serve 模式下 Agent registry 构建早于插件 config 钩子，导致 orchestrator
    // prompt 可能没有注入到 system。这里在每次 LLM 调用前动态补上。
    // 使用 agentDefs 中已解析好的 prompt（已经应用了用户自定义替换/追加），
    // 而不是重新构建默认值。
    'experimental.chat.system.transform': async (
      input: { sessionID?: string },
      output: { system: string[] },
    ): Promise<void> => {
      // 根据会话 ID 查是哪个 Agent 在跑
      const agentName = input.sessionID
        ? sessionAgentMap.get(input.sessionID)
        : undefined;
      if (agentName === 'orchestrator') {
        // 检查是否已注入过 orchestrator prompt（避免重复追加）
        const alreadyInjected = output.system.some(
          (s) =>
            typeof s === 'string' &&
            s.includes('<Role>') &&
            s.includes('orchestrator'),
        );
        if (!alreadyInjected) {
          // 从 agentDefs 里拿 orchestrator 已解析好的 prompt
          // （已含 orchestrator.md / orchestrator_append.md 的自定义内容），
          // 拿不到再兜底 buildOrchestratorPrompt 构建默认值
          const orchestratorDef = agentDefs.find(
            (a) => a.name === 'orchestrator',
          );
          const orchestratorPrompt =
            typeof orchestratorDef?.config?.prompt === 'string'
              ? orchestratorDef.config.prompt
              : buildOrchestratorPrompt(disabledAgents);
          // 把 orchestrator prompt 拼到 system[0] 最前面
          output.system[0] =
            orchestratorPrompt +
            (output.system[0] ? `\n\n${output.system[0]}` : '');
        }
      }

      // 合并多条 system 为一条：兼容只接受单条 system 的 provider
      // （如通过 VLLM/DashScope 接入的 Qwen 等）。前面的子钩子可能会往
      // output.system 里追加，这里在出口处再合并回一个元素。
      collapseSystemInPlace(output.system);
    },

    // ── experimental.chat.messages.transform：
    //    LLM 调用前改写整条 messages 列表（不在 UI 中显示）
    //
    // 负责：1) @显示名 → @Agent名 重写
    //       2) orchestrator 有图片时，若 observer 可用则剥离图片并提示委派
    //       3) 调用 task会话/阶段提醒/技能过滤 等注册的 messages 子钩子
    'experimental.chat.messages.transform': async (
      input: Record<string, never>,
      output: { messages: unknown[] },
    ): Promise<void> => {
      const typedOutput = output as { messages: MessageWithParts[] };

      // 把用户消息里的 "@显示名" 替换成真正的 "@Agent名"
      for (const message of typedOutput.messages) {
        if (message.info.role !== 'user') {
          continue;
        }
        for (const part of message.parts) {
          if (part.type !== 'text' || typeof part.text !== 'string') {
            continue;
          }
          part.text = rewriteDisplayNameMentions(part.text);
        }
      }

      // orchestrator 模型不支持图片输入时：从消息中剥离图片片段，
      // 换成一段文字提示让 orchestrator 把图片任务委派给 @observer，
      // 避免 API 直接报错导致 LLM 来不及响应。
      processImageAttachments({
        messages: typedOutput.messages,
        workDir: ctx.directory,
        disabledAgents,
        log,
      });

      // 依次执行注册的三个子 messages 钩子
      await taskSessionManagerHook['experimental.chat.messages.transform'](
        input,
        typedOutput,
      );
      await phaseReminderHook['experimental.chat.messages.transform'](
        input,
        typedOutput,
      );
      await filterAvailableSkillsHook['experimental.chat.messages.transform'](
        input,
        typedOutput,
      );
    },

    // ── tool.execute.after：工具执行完后的钩子 ──
    // 处理：委派任务失败重试引导 / JSON 错误恢复 /
    //       文件工具调用后提示 / task 会话清理
    'tool.execute.after': async (input, output) => {
      const meta = input as {
        tool?: string;
        sessionID?: string;
        callID?: string;
      };
      // 包装每个 post-tool 子钩子：单个失败不影响其余（open-fail 模式）
      const runPostToolHook = async (
        name: string,
        fn: () => Promise<void>,
      ): Promise<void> => {
        try {
          await fn();
        } catch (error) {
          log('[plugin] post-tool hook failed open', {
            hook: name,
            tool: meta.tool,
            sessionID: meta.sessionID,
            callID: meta.callID,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      };

      // 子钩子 1：委派任务失败时给 LLM 注入重试引导
      await runPostToolHook('delegate-task-retry', () =>
        delegateTaskRetryHook['tool.execute.after'](
          input as { tool: string },
          output as { output: unknown },
        ),
      );

      // 子钩子 2：工具返回里有 JSON 解析错误 → 生成建议让 LLM 自动修复再试
      await runPostToolHook('json-error-recovery', () =>
        jsonErrorRecoveryHook['tool.execute.after'](
          input as {
            tool: string;
            sessionID: string;
            callID: string;
          },
          output as {
            title: string;
            output: unknown;
            metadata: unknown;
          },
        ),
      );

      // 子钩子 3：文件类工具调用完后，注入文字提示让 LLM 用 /review 等命令复核
      await runPostToolHook('post-file-tool-nudge', () =>
        postFileToolNudgeHook['tool.execute.after'](
          input as {
            tool: string;
            sessionID?: string;
            callID?: string;
          },
          output as {
            title: string;
            output: string;
            metadata: Record<string, unknown>;
          },
        ),
      );

      // 子钩子 4：task 会话管理器的 post-tool 清理（更新可复用会话状态）
      await runPostToolHook('task-session-manager', () =>
        taskSessionManagerHook['tool.execute.after'](
          input as {
            tool: string;
            sessionID?: string;
            callID?: string;
          },
          output as { output: unknown },
        ),
      );
    },
  };
};

export default OhMyOpenCodeLite;

// ============================================================================
// 类型导出：供第三方消费插件类型时使用
// ============================================================================
export type {
  AgentName,               // Agent 名的联合类型
  AgentOverrideConfig,     // Agent 覆盖配置（model/variant/temperature 等）
  McpName,                 // 内置 MCP 名联合类型
  MultiplexerConfig,       // 多路复用器配置类型
  MultiplexerLayout,       // 多路复用器布局联合类型
  MultiplexerType,         // 多路复用器后端（none/tmux/zellij）
  PluginConfig,            // 完整插件配置类型
  TmuxConfig,              // tmux 专属配置类型
  TmuxLayout,              // tmux 布局联合类型
} from './config';
export type { RemoteMcpConfig } from './mcp'; // 远程 MCP 服务器配置类型
