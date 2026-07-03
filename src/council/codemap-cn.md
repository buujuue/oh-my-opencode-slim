> 本文由 AI 自动翻译生成
>

# Council 模块代码地图

## 职责

`src/council/` 负责编排并行/串行的多 LLM 议事会（council）会话，并产出
规范化的议事员（councillor）结果，供 `council` 代理进行综合汇总。

该模块刻意聚焦于执行层面：

- 验证议事会配置 + 预设选择，
- 启动并监控议事员子会话，
- 规范化输出 + 重试行为，
- 向调用方工具返回结构化的结果对象。

提示模板和工具 schema 定义在 `agents/` 和 `tools/` 目录中。

## 架构

- `council-manager.ts` 是核心引擎。
- `index.ts` 是模块的桶导出文件。

### council-manager 职责

- 读取注入的插件上下文（`PluginInput`）以及可选的：
  - 配置（`PluginConfig`），
  - `SubagentDepthTracker`，
  - `tmuxEnabled` 标志，用于控制窗格启动节奏。
- 拥有以下运行时辅助函数：
  - `runCouncil()` 编排入口，
  - `runCouncillors()` 扇出策略，
  - `runCouncillorWithRetry()` 和 `runAgentSession()` 用于每个议事员的生命周期管理。
- 使用来自 `utils/session.ts` 的共享会话工具：
  - `parseModelReference` 用于模型字符串验证，
  - `promptWithTimeout` 用于有超时限制的提示调用，
  - `extractSessionResult` 用于收集助手文本，
  - `shortModelLabel` 用于生成界面友好的模型名称。
- 将提示/结果整形委托给 `agents/council.ts` 中的 `formatCouncillorPrompt` 和
  `formatCouncillorResults`。

## 运行时流程

```text
runCouncil(prompt, presetName?, parentSessionId)
  ├─> 通过 SubagentDepthTracker 强制执行最大深度限制
  ├─> 从插件配置加载议事会配置
  ├─> 解析预设（回退：default_preset -> "default"）
  ├─> 预设缺失或为空时快速失败
  ├─> 向父会话发送启动通知（尽力而为，非阻塞）
  ├─> 解析运行时策略
  │     超时时间、执行模式、重试预算
  ├─> 按选定模式运行议事员
  │     - runAgentSession：创建 -> 注册深度 -> 可选的 tmux 延迟
  │       -> 提示 -> 提取文本 -> finally 中中止会话
  │     - runCouncillorWithRetry：仅对"提供商返回空响应"进行重试
  │       最多 `councillor_retries` 次
  │     - 并行模式使用索引错峰来减少窗格启动冲突
  ├─> 汇总结果，包含每个议事员的状态
  ├─> 如果没有议事员完成：返回失败结果
  └─> 格式化并返回结果供调用方综合汇总
```

## 错误与结果模型

- 每个议事员返回以下状态之一：
  - `completed` 附带 `result` 文本，
  - `failed` 附带 `error`，
  - `timed_out` 附带超时消息。
- 来自提供商的空响应被视为失败，除非通过 `fallback.retry_on_empty` 禁用了对空响应的故障转移重试。
- 单个议事员的模型字符串格式错误会被记录为该议事员的失败；会话仍会继续处理剩余的议事员。
- 深度限制违规会返回硬失败（`子代理深度超出限制`），且不会启动任何议事员会话。

## 配置语义（委托给 schema）

在 `config/council-schema.ts` 中验证，并在 `runCouncil` 中使用：

- `presets` 包含每个预设的议事员定义，
- `default_preset`，
- `timeout`，
- `councillor_execution_mode`（`parallel` / `serial`），
- `councillor_retries`。

旧版 schema 行为：

- 嵌套的旧版 `councillors` 键会被展开，
- 顶层的 `master` 键在预设级别被忽略，
- 已弃用的 `master` 字段会被记录（通过 `_deprecated`），并作为警告传递给调用方，同时保留 `_legacyMasterModel` 用于回退消息。

## 集成点

- **工具调用方：** `tools/council.ts` 创建 `council_session` 并调用
  `runCouncil(prompt, preset, parentSessionId)`。
- **插件初始化：** `src/index.ts` 使用运行时配置、
  `SubagentDepthTracker` 和多路复用器能力构建 `CouncilManager`，然后暴露 `council_session`。
- **深度生命周期：** `SubagentDepthTracker` 也用于插件事件钩子中，在子会话
  创建/删除时进行注册和清理。
- **运行时常量：** `config/constants.ts` 提供启动延迟（`TMUX_SPAWN_DELAY_MS`、
  `COUNCILLOR_STAGGER_MS`），用于避免多路复用器冲突。
