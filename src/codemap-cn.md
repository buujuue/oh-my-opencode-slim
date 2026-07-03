# src/

## 职责

- `src/index.ts` 提供插件装配层：加载配置、解析 agent 定义、预计算运行时模型回退链、连接 multiplexer/session 编排、注册 tools/MCPs/hooks，并返回 OpenCode 插件注册对象。
- `config/`、`agents/`、`tools/`、`multiplexer/`、`hooks/` 和 `utils/` 包含可复用的构建模块（加载器/schema/常量、agent 工厂/权限辅助函数、工具工厂、会话镜像管理器、hook 实现，以及运行时工具函数），为入口点提供支持。
- `hooks/task-session-manager` 现在是核心插件流程的一部分，用于支持后台任务面板追踪、简洁别名，以及为 orchestrator 调用注入提醒信息。
- `cli/` 仍是安装器界面（参数解析、交互式提示、配置编辑、skill/provider 安装）。

## 设计

- Agent 创建遵循显式工厂模式（`agents/index.ts`，每个 agent 的创建器位于 `agents/` 下），配合覆盖/权限辅助函数（`config/schema.ts`、`cli/skills.ts`、`config/agent-mcps.ts`），因此默认值位于 `config/constants.ts`，prompt 可通过 `config/loader.ts` 替换，变体标签通过 `utils/agent-variant.ts` 传播。
- 会话编排组合了 `SubagentDepthTracker`、`BackgroundJobBoard`、`MultiplexerSessionManager`、`CouncilManager` 和 `ForegroundFallbackManager`；它们负责协调子 agent 深度限制、后台任务状态、面板生命周期、council 会话创建以及前台模型故障转移。
- Hook 组合集中在 `src/index.ts`：生命周期事件处理器和工具转换处理器分发到各专用 hook，然后部分 hook 会就地后处理系统消息以确保 provider 兼容性。
- 补充工具将 AST-grep 搜索替换、council 编排和网页抓取功能封装在 OpenCode `tool` 接口之后，并在 `index.ts` 中与 hook 和 MCP 辅助函数一同挂载。

## 流程

- 启动阶段：
  - `loadPluginConfig` 根据用户/项目预设构建生效配置。
  - `createAgents` + `getAgentConfigs` 构建最终的 agent 注册表和解析后的 prompt。
  - 当用户在 `agents.<name>` 中将 `model` 配置为数组时，运行时模型链从 `_modelArray` 条目构建。
  - 在注册之前，先初始化 `SubagentDepthTracker`、共享的 `BackgroundJobBoard`、`MultiplexerSessionManager`、`CouncilManager`、`ForegroundFallbackManager` 以及 hook 工厂。
- 插件注册：`index.ts` 将 agent 配置合并/覆盖到 OpenCode 的配置中，注册工具（`council`、`webfetch`、`ast_grep_*`、todo 工具）、MCP（`createBuiltinMcps`）以及所有 hook 处理器（`event`、`tool.execute.before/after`、`experimental.chat.system/messages.transform`、`command.execute.before` 等）。
- 运行时事件流（`event`）：更新深度树、multiplexer 面板状态、自动更新检查、interview/preset 状态，以及已删除会话的 task-session 清理。
- `experimental.chat.system.transform` 管道：
  - 在需要时注入 orchestrator/系统级提醒，
  - 通过 `task-session-manager` 应用 task/session prompt 增强，
  - 对于拒绝多消息 system 数组的 provider，通过 `collapseSystemInPlace` 将所有 system 条目合并为一条消息。
- `tool.execute.before/after`（`task`）：记录待处理的 task 调用、将短别名解析为规范 ID、解析输出中的新 task ID，并更新/移除记住的会话。
- CLI 流程：`cli/install.ts` 解析标志、可选地触发提示、检查 OpenCode 安装、通过 `cli/config-io.ts` 和 `cli/paths.ts` 更新配置、禁用默认 agent、写入精简配置，并安装 skill（`cli/skills.ts`、`cli/custom-skills.ts`）。

## 集成

- 直接连接到 `@opencode-ai/plugin`：返回插件对象、修改运行时 agent 配置、处理事件 hook，并通过 `ctx.client`/`ctx.client.session` 路由 RPC。
- 通过 `src/multiplexer` 与宿主 multiplexer 后端集成，通过 `SubagentDepthTracker` 与会话生命周期约束集成。
- Hook 集成点现在包括：
  - `createTaskSessionManagerHook` 用于 V2 后台任务面板状态，
  - `createTodoContinuationHook`、`createPhaseReminderHook`、`createFilterAvailableSkillsHook` 和 `createPostFileToolNudgeHook` 用于聊天/工具行为，
  - `createInterviewManager` / `createPresetManager` 命令处理器。
- 工具集成在运行时通过以下方式体现：`utils/background-job-board.ts` + `utils/task.ts`（后台任务状态、prompt 格式化和任务输出解析）、`utils/system-collapse.ts`（系统消息规范化），以及遗留工具支持（`logger`、`env`、`polling`、`session` 等）。
