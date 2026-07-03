> 本文由 AI 自动翻译生成
>

# src/hooks/

此目录是插件级别的 hook 组合层。它导出一系列工厂函数和管理器，用于 `src/index.ts` 中的所有 hook 驱动的运行时行为（工具转换、事件监听器和命令 hook）。

## 职责

- 拥有 hook 模块的稳定导出，使 `src/index.ts` 能够注册各项功能而不依赖子文件夹内部实现。
- 描述 OpenCode hook 接口与内部状态机之间的生命周期边界，这些状态机负责协调重试、定时器和会话追踪。
- 集中管理编排器工具、委托/任务工作流以及会话生命周期处理器所使用的所有 hook 功能入口点。

## 设计

- `src/hooks/index.ts` 按功能重新导出各个工厂函数和管理器。
- 大多数功能采用 `create*Hook(ctx, config?)` 工厂模式，并返回生命周期回调。
- 前台故障转移以管理器类（`ForegroundFallbackManager`）的形式提供，具有显式的 `handleEvent` 方法。
- `task-session-manager` 按父会话和 Agent 持久化可恢复的任务会话，并限制历史记录数量，支持别名。
- 副作用仅限于导出的处理器和专用工具函数，以保证 hook 行为的确定性。
- 运行时集成依赖于 `PluginInput.client` 获取会话 API 和共享工具（`log`、标记常量、提示词辅助函数）。

## 流程

1. `src/index.ts` 从此文件夹导入各个 hook 符号。
2. 插件在启动过程中创建 hook 实例，并在以下接口中注册回调：
   - `tool.execute.before`
   - `tool.execute.after`
   - `experimental.chat.messages.transform`
   - `experimental.chat.system.transform`
   - `chat.headers`
   - `chat.message`
   - `command.execute.before`
   - `event`
3. 具体实现要么修改 OpenCode 载荷（用于带内指导或 prompt/system 注入），要么调用会话 API（`todo`、`messages`、`prompt`、`promptAsync`、`abort` 以及事件/状态流）。

## Hook 接入点

| Hook 接入点 | 用途 | 实现模块 |
|---|---|---|
| `tool.execute.before` | 预处理工具输入 | `apply-patch`、`task-session-manager` |
| `tool.execute.after` | 后处理工具输出 | `delegate-task-retry`、`json-error-recovery`、`post-file-tool-nudge`、`task-session-manager` |
| `experimental.chat.messages.transform` | 改写外发用户内容 | `filter-available-skills`、`phase-reminder` |
| `experimental.chat.system.transform` | 注入系统级指令 | `post-file-tool-nudge`、`task-session-manager` |
| `chat.headers` | 修改请求头 | `chat-headers` |
| `chat.message` | 追踪运行时会话/Agent 映射 | `src/index.ts` 会话映射 |
| `command.execute.before` | 处理斜杠命令交互 | `interview`、`preset-manager`、`deepwork` |
| `event` | 响应会话生命周期和运行时故障 | `foreground-fallback`、`post-file-tool-nudge`、`auto-update-checker`、多路复用器管理器、`task-session-manager` |

## 实现说明

- `createDelegateTaskRetryHook`（`tool.execute.after`）是针对 `task` 工具失败字符串的窄防护，会在响应中直接追加结构化的重试指导。
- `ForegroundFallbackManager` 监听事件流，通过中止当前提示词并在 Agent 链中的下一个模型上重新排队最新用户消息，来修复前台速率限制故障。
- `createTaskSessionManagerHook` 追踪 V2 后台任务和可复用的已完成会话：生成面向用户的别名，在委托前解析别名/任务 ID，在任务完成后记住新的任务 ID，并在会话缺失、任务 ID 重命名或会话删除时丢弃过时条目。

## 集成

- `src/index.ts` 是唯一的运行时消费者，并决定最终的注册顺序，以确保组合转换（system 合并、提醒注入、清理）保持确定性。
- `taskSessionManager` 注册在 `tool.execute.before`、`tool.execute.after`、`experimental.chat.system.transform` 和 `event` 中，包含父/子清理逻辑。
- `src/hooks/*/codemap.md` 文件记录了各个功能的内部细节。
