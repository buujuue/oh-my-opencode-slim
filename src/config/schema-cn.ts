import { z } from 'zod';
import { CouncilConfigSchema } from './council-schema';

/**
 * 需要手动指定模型计划的 Agent 名称列表。
 * 这些 Agent 各自需要配置一个主模型和三个备用模型（用于故障转移）。
 */
const MANUAL_AGENT_NAMES = [
  'orchestrator',
  'oracle',
  'designer',
  'explorer',
  'librarian',
  'fixer',
] as const;

/**
 * 供应商/模型 ID 格式校验。
 * 格式要求：`provider/model` 或 `provider/.../model`，不能包含空白字符。
 */
export const ProviderModelIdSchema = z
  .string()
  .regex(
    /^[^/\s]+\/[^\s]+$/,
    '应为 provider/model 格式（例如 provider/.../model）',
  );

/**
 * 单个 Agent 的手动模型计划。
 * 包含 1 个主模型 + 3 个备用模型，按顺序进行故障转移。
 * 四个模型必须各不相同。
 */
export const ManualAgentPlanSchema = z
  .object({
    primary: ProviderModelIdSchema,
    fallback1: ProviderModelIdSchema,
    fallback2: ProviderModelIdSchema,
    fallback3: ProviderModelIdSchema,
  })
  .superRefine((value, ctx) => {
    const unique = new Set([
      value.primary,
      value.fallback1,
      value.fallback2,
      value.fallback3,
    ]);
    if (unique.size !== 4) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: '主模型和各备用模型必须互不相同',
      });
    }
  });

/**
 * 完整的手动模型计划配置。
 * 为每个需要手动配置的 Agent 分别指定模型方案。
 * 使用 `.strict()` 拒绝未知字段。
 */
export const ManualPlanSchema = z
  .object({
    orchestrator: ManualAgentPlanSchema,
    oracle: ManualAgentPlanSchema,
    designer: ManualAgentPlanSchema,
    explorer: ManualAgentPlanSchema,
    librarian: ManualAgentPlanSchema,
    fixer: ManualAgentPlanSchema,
  })
  .strict();

export type ManualAgentName = (typeof MANUAL_AGENT_NAMES)[number];
export type ManualAgentPlan = z.infer<typeof ManualAgentPlanSchema>;
export type ManualPlan = z.infer<typeof ManualPlanSchema>;

/**
 * Agent 覆盖配置（与 SDK 的 AgentConfig 不同，这是插件层面的配置）。
 *
 * 允许按 Agent 名称覆盖：模型、温度、变体、技能、MCP、提示词、选项等。
 * 支持两种模型指定方式：
 * - 单个字符串（provider/model 格式）
 * - 模型数组（按顺序尝试，支持故障转移），每项可以是字符串或 {id, variant} 对象
 *
 * 注意：模型数组至少需要 1 个元素；skills 和 mcps 支持 "*"（全部）和 "!item"（排除）语法。
 */
export const AgentOverrideConfigSchema = z
  .object({
    model: z
      .union([
        z.string(),
        z
          .array(
            z.union([
              z.string(),
              z.object({
                id: z.string(),
                variant: z.string().optional(),
              }),
            ]),
          )
          .min(1),
      ])
      .optional(),
    temperature: z.number().min(0).max(2).optional(),
    variant: z.string().optional().catch(undefined),
    skills: z.array(z.string()).optional(), // 该 Agent 可使用的技能（"*" = 全部，"!item" = 排除）
    mcps: z.array(z.string()).optional(), // 该 Agent 可使用的 MCP（"*" = 全部，"!item" = 排除）
    prompt: z.string().min(1).optional(),
    orchestratorPrompt: z.string().min(1).optional(),
    options: z.record(z.string(), z.unknown()).optional(), // 供应商特定的模型选项（如 textVerbosity、thinking budget 等）
    displayName: z.string().min(1).optional(),
  })
  .strict();

/**
 * 多路复用器类型选项。
 * - auto：自动检测可用的多路复用器
 * - tmux / zellij / herdr：指定具体实现
 * - none：禁用多路复用
 */
export const MultiplexerTypeSchema = z.enum([
  'auto',
  'tmux',
  'zellij',
  'herdr',
  'none',
]);
export type MultiplexerType = z.infer<typeof MultiplexerTypeSchema>;

/**
 * 多路复用器布局选项（所有多路复用器通用）。
 * - main-horizontal：主面板在上方，Agent 面板堆叠在下方
 * - main-vertical：主面板在左侧，Agent 面板堆叠在右侧
 * - tiled：所有面板等分网格排列
 * - even-horizontal：所有面板水平并排
 * - even-vertical：所有面板垂直堆叠
 */
export const MultiplexerLayoutSchema = z.enum([
  'main-horizontal',
  'main-vertical',
  'tiled',
  'even-horizontal',
  'even-vertical',
]);

export type MultiplexerLayout = z.infer<typeof MultiplexerLayoutSchema>;

/**
 * Zellij 面板放置模式。
 * - agent-tab：每个 Agent 放在独立标签页中
 * - current-tab：Agent 放在当前标签页的新面板中
 */
export const ZellijPaneModeSchema = z.enum(['agent-tab', 'current-tab']);
export type ZellijPaneMode = z.infer<typeof ZellijPaneModeSchema>;

/** 旧版 Tmux 布局选项（为向后兼容保留，实际等同于 MultiplexerLayoutSchema） */
export const TmuxLayoutSchema = MultiplexerLayoutSchema;
export type TmuxLayout = MultiplexerLayout;

/**
 * 多路复用器集成配置（新版统一配置，推荐使用）。
 *
 * - type：多路复用器类型，默认 'none'
 * - layout：面板布局方式，默认 'main-vertical'
 * - main_pane_size：主面板占比百分比（20-80），默认 60
 * - zellij_pane_mode：Zellij 特有的面板放置方式，默认 'agent-tab'
 */
export const MultiplexerConfigSchema = z.object({
  type: MultiplexerTypeSchema.default('none'),
  layout: MultiplexerLayoutSchema.default('main-vertical'),
  main_pane_size: z.number().min(20).max(80).default(60),
  zellij_pane_mode: ZellijPaneModeSchema.default('agent-tab'),
});

export type MultiplexerConfig = z.infer<typeof MultiplexerConfigSchema>;

/**
 * 旧版 Tmux 集成配置（为向后兼容保留）。
 * 当 tmux.enabled 为 true 时，等价于 multiplexer.type = 'tmux'。
 */
export const TmuxConfigSchema = z.object({
  enabled: z.boolean().default(false),
  layout: TmuxLayoutSchema.default('main-vertical'),
  main_pane_size: z.number().min(20).max(80).default(60),
});

export type TmuxConfig = z.infer<typeof TmuxConfigSchema>;

export type AgentOverrideConfig = z.infer<typeof AgentOverrideConfigSchema>;

/** 标准化后的模型条目，包含模型 ID 和可选的模型变体。 */
export type ModelEntry = { id: string; variant?: string };

/**
 * 预设（Preset）配置。
 * 预设是按 Agent 名称组织的配置模板，key 为 Agent 名称，value 为覆盖配置。
 * 用户可以创建多个预设（如 "fast"、"thorough"），在不同场景间快速切换。
 */
export const PresetSchema = z.record(z.string(), AgentOverrideConfigSchema);

export type Preset = z.infer<typeof PresetSchema>;

/** 网页搜索供应商配置，支持 exa 和 tavily 两种后端。 */
export const WebsearchConfigSchema = z.object({
  provider: z.enum(['exa', 'tavily']).default('exa'),
});
export type WebsearchConfig = z.infer<typeof WebsearchConfigSchema>;

/** 支持的 MCP 名称枚举：websearch（网页搜索）、context7（上下文检索）、gh_grep（GitHub 代码搜索）。 */
export const McpNameSchema = z.enum(['websearch', 'context7', 'gh_grep']);
export type McpName = z.infer<typeof McpNameSchema>;

/**
 * 访谈（Interview）功能配置。
 *
 * - maxQuestions：最多提问数量（1-10），默认 2
 * - outputFolder：输出目录，默认 'interview'
 * - autoOpenBrowser：交互运行时是否自动打开浏览器，测试和 CI 环境会自动禁用
 * - port：监听端口，0 表示自动分配
 * - dashboard：是否启用仪表盘视图
 */
export const InterviewConfigSchema = z.object({
  maxQuestions: z.number().int().min(1).max(10).default(2),
  outputFolder: z.string().min(1).default('interview'),
  autoOpenBrowser: z
    .boolean()
    .default(true)
    .describe(
      '在交互运行时自动打开访谈界面的默认浏览器。测试和 CI 环境下自动禁用。',
    ),
  port: z.number().int().min(0).max(65535).default(0),
  dashboard: z.boolean().default(false),
});

export type InterviewConfig = z.infer<typeof InterviewConfigSchema>;

/**
 * 后台任务配置。
 *
 * - maxSessionsPerAgent：每个 Agent 同时运行的最大会话数（1-10），默认 2
 * - readContextMinLines：读取上下文的最小行数（0-1000），默认 10
 * - readContextMaxFiles：读取上下文的最大文件数（0-50），默认 8
 */
export const BackgroundJobsConfigSchema = z.object({
  maxSessionsPerAgent: z.number().int().min(1).max(10).default(2),
  readContextMinLines: z.number().int().min(0).max(1000).default(10),
  readContextMaxFiles: z.number().int().min(0).max(50).default(8),
});

export type BackgroundJobsConfig = z.infer<typeof BackgroundJobsConfigSchema>;

/**
 * 故障转移配置。
 *
 * - enabled：是否启用故障转移，默认 true
 * - timeoutMs：超时时间（毫秒），默认 15000
 * - retryDelayMs：重试间隔（毫秒），默认 500
 * - retry_on_empty：为 true（默认）时，空响应视为失败并触发重试/备用模型
 */
export const FailoverConfigSchema = z
  .object({
    enabled: z.boolean().default(true),
    timeoutMs: z.number().min(0).default(15000),
    retryDelayMs: z.number().min(0).default(500),
    retry_on_empty: z
      .boolean()
      .default(true)
      .describe(
        '为 true（默认）时，服务商返回的空响应将被视为失败，' +
          '触发故障转移/重试。设为 false 则将其视为成功。',
      ),
  })
  .strict();

export type FailoverConfig = z.infer<typeof FailoverConfigSchema>;

/**
 * Companion（桌面伙伴）动画配置。
 *
 * - enabled：是否启用
 * - binaryPath：自定义 companion 二进制文件路径
 * - position：窗口位置（四个角），默认右下
 * - size：窗口大小（small / medium / large）
 * - gifPack：内置动画包
 * - loopStyle：播放风格，classic 为循环播放，smooth 为往复播放
 * - speed：播放速度倍率（0.25-4），默认 1
 * - debug：是否输出详细的原生调试日志
 */
export const CompanionConfigSchema = z.object({
  enabled: z.boolean().optional(),
  binaryPath: z
    .string()
    .min(1)
    .optional()
    .describe('自定义 companion 二进制文件的路径。'),
  position: z
    .enum(['bottom-right', 'bottom-left', 'top-right', 'top-left'])
    .optional(),
  size: z.enum(['small', 'medium', 'large']).optional(),
  gifPack: z
    .enum(['default'])
    .optional()
    .describe('要使用的内置 companion 动画包。'),
  loopStyle: z
    .enum(['classic', 'smooth'])
    .optional()
    .describe(
      'Companion 动画播放风格：classic 为循环播放，smooth 为平滑往复播放。',
    ),
  speed: z
    .number()
    .min(0.25)
    .max(4)
    .optional()
    .describe('Companion 动画播放速度倍率。默认为 1。'),
  debug: z
    .boolean()
    .optional()
    .describe('启用详细的 companion 原生调试日志。'),
});

export type CompanionConfig = z.infer<typeof CompanionConfigSchema>;

/**
 * ACP Agent 权限模式。
 * - ask：每次操作前询问用户
 * - allow：自动允许所有操作
 * - reject：自动拒绝所有操作
 */
export const AcpAgentPermissionModeSchema = z.enum(['ask', 'allow', 'reject']);

/** ACP 超时时间上限（约 24.8 天），即 32 位有符号整数的最大值。 */
export const MAX_ACP_TIMEOUT_MS = 2_147_483_647;

/**
 * ACP Agent 配置。
 *
 * 定义通过 ACP（Agent Communication Protocol）接入的外部 Agent。
 * - command：启动命令
 * - args：命令参数，默认空数组
 * - env：环境变量，默认空对象
 * - cwd：工作目录，可选
 * - wrapperModel：包装的模型 ID，可选
 * - timeoutMs：单次运行的超时时间（毫秒），0 表示不限制
 * - permissionMode：权限模式，默认 'ask'
 */
export const AcpAgentConfigSchema = z
  .object({
    command: z.string().min(1),
    args: z.array(z.string()).default([]),
    env: z.record(z.string(), z.string()).default({}),
    cwd: z.string().min(1).optional(),
    description: z.string().min(1).optional(),
    prompt: z.string().min(1).optional(),
    orchestratorPrompt: z.string().min(1).optional(),
    wrapperModel: ProviderModelIdSchema.optional(),
    timeoutMs: z
      .number()
      .int()
      .min(0)
      .max(MAX_ACP_TIMEOUT_MS)
      .default(0)
      .describe(
        '单次 ACP 运行的超时时间（毫秒）。设为 0 表示不限制超时。',
      ),
    permissionMode: AcpAgentPermissionModeSchema.default('ask'),
  })
  .strict();

/** ACP Agent 配置映射：key 为 Agent 名称，value 为对应的 ACP 配置。 */
export const AcpAgentsConfigSchema = z.record(z.string(), AcpAgentConfigSchema);

export type AcpAgentPermissionMode = z.infer<
  typeof AcpAgentPermissionModeSchema
>;
export type AcpAgentConfig = z.infer<typeof AcpAgentConfigSchema>;
export type AcpAgentsConfig = z.infer<typeof AcpAgentsConfigSchema>;

/**
 * 在 Agent 覆盖配置中校验：orchestrator Agent 不能设置 orchestratorPrompt。
 *
 * orchestrator 自己使用 orchestratorPrompt 会导致递归/自引用问题，
 * 因此在 schema 层面禁止。此函数会遍历所有覆盖配置，检测违规项。
 *
 * @param overrides - Agent 名称到覆盖配置的映射
 * @param ctx - Zod 校验上下文
 * @param pathPrefix - 错误路径的前缀（用于定位 presets 或 agents 下的具体位置）
 */
function rejectOrchestratorPromptOnOrchestrator(
  overrides: Record<string, z.infer<typeof AgentOverrideConfigSchema>>,
  ctx: z.RefinementCtx,
  pathPrefix: Array<string | number>,
): void {
  for (const [name, override] of Object.entries(overrides)) {
    if (name === 'orchestrator' && override.orchestratorPrompt !== undefined) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: [...pathPrefix, name, 'orchestratorPrompt'],
        message:
          'orchestratorPrompt 不支持用于 orchestrator Agent',
      });
    }
  }
}

/**
 * 插件顶层配置 Schema。
 *
 * 这是用户在 opencode.json / opencode.local.json 中定义的完整配置结构。
 * 包含：预设、Agent 覆盖、多路复用器、搜索、访谈、后台任务、故障转移、
 * Council、Companion、ACP Agent 等全部子配置。
 *
 * 校验规则：
 * - orchestrator Agent 不能设置 orchestratorPrompt（递归检查 agents 和所有 presets）
 */
export const PluginConfigSchema = z
  .object({
    preset: z.string().optional(),
    setDefaultAgent: z.boolean().optional(),
    compactSidebar: z
      .boolean()
      .optional()
      .describe('启用紧凑模式 TUI 侧边栏布局。'),
    autoUpdate: z
      .boolean()
      .optional()
      .describe(
        '设为 false 时禁用插件的自动更新。默认为 true。',
      ),
    presets: z.record(z.string(), PresetSchema).optional(),
    agents: z.record(z.string(), AgentOverrideConfigSchema).optional(),
    disabled_agents: z
      .array(z.string())
      .optional()
      .describe(
        '要完全禁用的 Agent 名称列表。' +
          '被禁用的 Agent 不会被实例化，也无法被委派任务。' +
          'Orchestrator 和 Council 内部 Agent（councillor）不可被禁用。' +
          '默认情况下，"observer" 是被禁用的。将其从列表中移除并配置支持视觉的模型即可启用。',
      ),
    disabled_mcps: z.array(z.string()).optional(),
    disabled_tools: z
      .array(z.string())
      .optional()
      .describe(
        '要完全禁用的工具名称列表。被禁用的工具不会注册到 OpenCode，Agent 也无法使用它们。',
      ),
    disabled_skills: z
      .array(z.string())
      .optional()
      .describe(
        '要完全禁用的技能名称列表。被禁用的技能不会授予任何 Agent，即使预设或 Agent 覆盖中引用了它们。',
      ),
    /** 多路复用器配置（新版统一配置，推荐使用） */
    multiplexer: MultiplexerConfigSchema.optional(),
    /**
     * 旧版 Tmux 配置（为向后兼容保留）。
     * 当 tmux.enabled 为 true 时，等价于 multiplexer.type = 'tmux'。
     */
    tmux: TmuxConfigSchema.optional(),
    websearch: WebsearchConfigSchema.optional(),
    interview: InterviewConfigSchema.optional(),
    backgroundJobs: BackgroundJobsConfigSchema.optional(),
    fallback: FailoverConfigSchema.optional(),
    council: CouncilConfigSchema.optional(),
    companion: CompanionConfigSchema.optional(),
    acpAgents: AcpAgentsConfigSchema.optional(),
  })
  .superRefine((value, ctx) => {
    // 校验 agents 覆盖中是否违规设置了 orchestratorPrompt
    if (value.agents) {
      rejectOrchestratorPromptOnOrchestrator(value.agents, ctx, ['agents']);
    }

    // 校验所有预设中是否违规设置了 orchestratorPrompt
    if (value.presets) {
      for (const [presetName, preset] of Object.entries(value.presets)) {
        rejectOrchestratorPromptOnOrchestrator(preset, ctx, [
          'presets',
          presetName,
        ]);
      }
    }
  });

export type PluginConfig = z.infer<typeof PluginConfigSchema>;

/** Agent 名称类型，从 constants 模块重新导出以便使用。 */
export type { AgentName } from './constants';
