// 智能体名称
export const AGENT_ALIASES: Record<string, string> = {
  explore: 'explorer',
  'frontend-ui-ux-engineer': 'designer',
};

export const SUBAGENT_NAMES = [
  'explorer',
  'librarian',
  'oracle',
  'designer',
  'fixer',
  'observer',
  'council',
  'councillor',
] as const;

export const ALL_AGENT_NAMES = ['orchestrator', ...SUBAGENT_NAMES] as const;

// 智能体名称类型（用于 DEFAULT_MODELS）
export type AgentName = (typeof ALL_AGENT_NAMES)[number];

/** 即使配置里写进了 disabled_agents，这些智能体也不能被禁用。 */
export const PROTECTED_AGENTS = new Set(['orchestrator', 'councillor']);

/**
 * 每个智能体的默认模型。
 * 全部设为 undefined，让智能体跟随全局/会话模型。
 * 用户可以通过 oh-my-opencode-slim.json 的 agents.<name>.model 逐个智能体覆盖。
 */
export const DEFAULT_MODELS: Record<AgentName, string | undefined> = {
  orchestrator: undefined,
  oracle: undefined,
  librarian: undefined,
  explorer: undefined,
  designer: undefined,
  fixer: undefined,
  observer: undefined,
  council: undefined,
  councillor: undefined,
};

// 轮询配置
export const POLL_INTERVAL_MS = 500;
export const POLL_INTERVAL_BACKGROUND_MS = 2000;

// 超时设置
export const MAX_POLL_TIME_MS = 5 * 60 * 1000; // 5 分钟

// 子智能体嵌套深度限制
export const DEFAULT_MAX_SUBAGENT_DEPTH = 3;

// 工作流提醒
export const PHASE_REMINDER_TEXT = `!重要! 编排者工作流：规划赛道/依赖 → 派遣后台专家 → 跟踪任务 ID → 等待 hook 驱动的完成 → 调和终端结果 → 验证。不要轮询运行中作业、不要消费运行中作业输出、不要推进依赖未满足的工作。!结束!`;

export const PHASE_REMINDER = `<internal_reminder>${PHASE_REMINDER_TEXT}</internal_reminder>`;

export const WRITABLE_FILE_OPERATIONS_RULES = `**文件操作规则**：
- 常规编码工作优先使用专用文件工具：用 glob/grep/ast_grep_search 做探索发现，用 read 读取文件内容，用 edit/write/apply_patch 做针对性源码改动。
- 用 bash 做执行和自动化：git、包管理器、测试、构建、脚本、诊断、以及 shell 原生文件系统操作。
- 对于批量或机械性的文件系统改动，当用 shell 比大量单独 edit 更清晰或更安全时（例如：截断生成的日志、删除构建产物、批量重命名/移动文件），允许使用 shell，尤其是在用户明确要求该 shell 操作时。
- 在执行破坏性或大范围的 shell 操作前，先验证目标集合并给路径加引号。可行时优先先做 dry-run/列清单预览。
- 不要只用 cat/head/tail/sed/awk 把代码读入上下文；除非 shell 管道确实是更优的诊断手段，否则一律用 read/grep。`;

export const READONLY_FILE_OPERATIONS_RULES = `**文件操作规则**：
- 只读模式：只检查和报告；不要修改文件。
- 代码库检查优先使用专用文件工具：用 glob/grep/ast_grep_search 做探索发现，用 read 读取文件内容。
- 当 bash 是最清晰的工具时，允许用于非修改性的诊断和 shell 原生检查，但不得用于修改文件。
- 不要只用 cat/head/tail/sed/awk 把代码读入上下文；除非 shell 管道确实是更优的诊断手段，否则一律用 read/grep。`;

export const NO_SHELL_READONLY_FILE_OPERATIONS_RULES = `**文件操作规则**：
- 只读模式：只检查和报告；不要修改文件。
- 用 glob/grep/ast_grep_search 做探索发现，用 read 读取文件内容。
- 禁止使用 bash 或任何 shell 命令。`;

// Tmux 面板生成延迟（毫秒）——给 TmuxSessionManager 留时间创建面板
export const TMUX_SPAWN_DELAY_MS = 500;

// 并行启动多位议员之间的错开延迟（毫秒），避免 tmux 冲突
export const COUNCILLOR_STAGGER_MS = 250;

// 轮询稳定性
export const STABLE_POLLS_THRESHOLD = 3;

/** 默认被禁用的智能体。用户必须显式从 disabled_agents 中移除它们，
 *  并配置合适的模型，才能启用。 */
export const DEFAULT_DISABLED_AGENTS: string[] = ['observer'];
