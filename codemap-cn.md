# 仓库图谱：oh-my-opencode-slim

## 项目职责

`oh-my-opencode-slim` 是一个 OpenCode 插件，在宿主运行时之上添加了专家代理（specialist-agent）运行模型。其核心职责是：

- 定义编排器（orchestrator）和专家代理（specialist agent），
- 加载分层插件配置和按代理维度的权限，
- 暴露额外的工具和 MCP 集成，
- 管理后台任务看板调度和终端多路复用器可视化，
- 注入工作流执行钩子以及运行时命令处理器，
- 附带安装期技能（skills）和一个引导 CLI。

本图谱仅覆盖插件仓库本身，不包括嵌套的 `opencode/` 上游检出版本。

## 系统入口点

| 路径 | 角色 |
|---|---|
| `package.json` | 包清单、依赖图、发布脚本、发布文件列表。 |
| `src/index.ts` | 主插件引导：连接代理、工具、MCP、钩子、council 管理器、共享后台任务看板、多路复用器会话镜像、面试/预设管理器、任务会话追踪以及配置合并行为。 |
| `src/cli/index.ts` | 安装/引导流程的 CLI 入口点。 |
| `src/config/schema.ts` | 运行时配置的权威 schema，供验证和 schema 生成使用。 |
| `scripts/generate-schema.ts` | 从 Zod 配置 schema 生成 `oh-my-opencode-slim.schema.json`。 |

## 仓库目录映射

| 目录 | 职责概要 | 详细图谱 |
|---|---|---|
| `src/` | 主应用层，组合插件引导、运行时模型链、钩子编排、任务会话别名映射以及面向安装程序的代码。 | [查看图谱](src/codemap.md) |
| `src/agents/` | 编排器和专家代理的代理工厂层，包括提示词/模型覆盖、显示名称规范化、MCP 分配以及权限塑造。 | [查看图谱](src/agents/codemap.md) |
| `src/cli/` | 安装程序、配置编辑、提供商预设生成以及内置技能安装。 | [查看图谱](src/cli/codemap.md) |
| `src/config/` | 配置 schema、分层加载器、预设合并、兼容性迁移、常量表以及代理/MCP 策略辅助工具。 | [查看图谱](src/config/codemap.md) |
| `src/council/` | 多模型 council 编排，包括预设解析、councillor 执行模式、重试、超时处理以及合成回退流程。 | [查看图谱](src/council/codemap.md) |
| `src/hooks/` | 聚合运行时钩子层，用于提示词转换、恢复逻辑、任务会话别名映射、提示以及生命周期策略。 | [查看图谱](src/hooks/codemap.md) |
| `src/hooks/apply-patch/` | 结构化 `apply_patch` 解析、匹配、恢复和重写流水线。 | [查看图谱](src/hooks/apply-patch/codemap.md) |
| `src/hooks/auto-update-checker/` | 启动时的更新检测、缓存处理以及可选安装提示流程。 | [查看图谱](src/hooks/auto-update-checker/codemap.md) |
| `src/hooks/delegate-task-retry/` | 委托尝试失败后的工具重试指导。 | [查看图谱](src/hooks/delegate-task-retry/codemap.md) |
| `src/hooks/filter-available-skills/` | 基于代理权限策略的技能可见性过滤。 | [查看图谱](src/hooks/filter-available-skills/codemap.md) |
| `src/hooks/foreground-fallback/` | 交互式会话降级控制路径，用于限流或降级的前台执行，带事件驱动的代理映射。 | [查看图谱](src/hooks/foreground-fallback/codemap.md) |
| `src/hooks/json-error-recovery/` | 针对格式错误的模型响应的 JSON/工具输出恢复辅助工具。 | [查看图谱](src/hooks/json-error-recovery/codemap.md) |
| `src/hooks/phase-reminder/` | 消息转换提醒，强制编排器遵循工作流阶段。 | [查看图谱](src/hooks/phase-reminder/codemap.md) |
| `src/hooks/post-file-tool-nudge/` | 读写后的提醒路径，引导委托感知的下一步操作。 | [查看图谱](src/hooks/post-file-tool-nudge/codemap.md) |
| `src/hooks/task-session-manager/` | 可恢复的 `task` 会话追踪、短别名解析、提示词注入以及过期会话清理。 | [查看图谱](src/hooks/task-session-manager/codemap.md) |
| `src/interview/` | `/interview` 功能：按会话和仪表盘的提示词/状态编排、持久化、本地 UI 以及跨进程协调。 | [查看图谱](src/interview/codemap.md) |
| `src/mcp/` | 内置 MCP 注册表以及按提供商的 MCP 定义。 | [查看图谱](src/mcp/codemap.md) |
| `src/multiplexer/` | 终端多路复用器抽象层，包括后端选择、会话镜像、轮询回退以及关闭生命周期编排。 | [查看图谱](src/multiplexer/codemap.md) |
| `src/multiplexer/tmux/` | tmux 后端实现，用于面板生命周期和布局管理。 | [查看图谱](src/multiplexer/tmux/codemap.md) |
| `src/multiplexer/zellij/` | zellij 后端实现，用于标签/面板生命周期。 | [查看图谱](src/multiplexer/zellij/codemap.md) |
| `src/multiplexer/herdr/` | herdr 后端实现，用于面板生命周期。 | [查看图谱](src/multiplexer/herdr/codemap.md) |
| `src/skills/` | 作为静态负载打包的内置安装期 OpenCode 技能。 | [查看图谱](src/skills/codemap.md) |
| `src/skills/codemap/` | 仓库映射技能包和 codemap 状态管理脚本。 | [查看图谱](src/skills/codemap/codemap.md) |
| `src/skills/clonedeps/` | 仅工作流的依赖源镜像技能，通过 librarian 和编排器直接 git 操作路由发现/引用解析。 | [查看图谱](src/skills/clonedeps/codemap.md) |
| `src/skills/simplify/` | 行为保持的简化技能包。 | [查看图谱](src/skills/simplify/codemap.md) |
| `src/tools/` | 工具和运行时命令导出层，用于 AST-grep、smartfetch、council 编排以及 `/preset` 切换。 | [查看图谱](src/tools/codemap.md) |
| `src/tools/ast-grep/` | AST-grep 二进制管理和 AST 感知搜索/替换工具流程。 | [查看图谱](src/tools/ast-grep/codemap.md) |
| `src/tools/smartfetch/` | Web 内容获取/提取/缓存流水线以及次级模型摘要。 | [查看图谱](src/tools/smartfetch/codemap.md) |
| `src/utils/` | 跨领域辅助工具，用于日志记录、会话元数据、可恢复任务别名、系统消息规范化、子代理深度追踪、环境以及运行时操作。 | [查看图谱](src/utils/codemap.md) |
| `scripts/` | 构建/发布验证和生成制品维护脚本。 | [查看图谱](scripts/codemap.md) |

## 运行时控制流

1. **插件启动**
   - OpenCode 加载 `src/index.ts`。
   - 配置通过 `src/config/` 加载和规范化。
   - 代理定义由 `src/agents/` 产出。
   - 来自 `src/tools/` 的工具工厂和来自 `src/mcp/` 的 MCP 定义被注册。
   - 来自 `src/hooks/` 的钩子被挂载。
   - 委托/council 编排、多路复用器会话镜像、面试支持、任务会话别名映射以及运行时预设处理被初始化。

2. **交互式请求处理**
   - 编排器提示词驱动路由决策。
   - 工具调用通过 `src/tools/` 或内建的 OpenCode 工具解析。
   - 钩子可以转换提示词/消息、规范化系统消息数组、修复工具失败或在运行时命令执行前后进行拦截。

3. **委托执行**
   - 原生 OpenCode 后台任务从 `task` 输出中解析，注入完成消息，并在共享后台任务看板中追踪。
   - `src/hooks/task-session-manager/` 更新任务看板状态、解析短别名，并将后台/可复用任务上下文注入编排器提示词。
   - `src/multiplexer/` 可选地将这些会话镜像到 tmux/zellij 面板中。
   - 结果通过通知/输出轮询流回父会话。

4. **安装/发布路径**
   - `src/cli/` 配置宿主 OpenCode 实例。
   - `src/skills/` 被复制到用户技能目录。
   - `scripts/` 验证生成的 schema、包完整性以及宿主加载行为。

## 关键跨模块集成点

- `src/index.ts` 是几乎所有运行时代码的中心组合点。
- `src/config/` 为 `src/agents/`、会话/委托工具以及 MCP 注册提供配置数据。
- `src/cli/skills.ts` 和 `src/cli/custom-skills.ts` 将安装期技能打包与运行时权限策略桥接起来。
- 会话/委托工具依赖 `src/multiplexer/`，并与 `src/utils/` 中的辅助工具协作，用于深度追踪、结果提取、任务输出解析和别名状态管理。
- `src/tools/council.ts` 委托给 `src/council/`。
- `src/tools/preset-manager.ts` 钩入命令执行，并根据配置的预设更新运行时代理模型。
- `src/hooks/task-session-manager/` 依赖 `src/utils/background-job-board.ts` 和 `src/utils/task.ts`，以支持后台任务追踪、任务输出解析和安全别名复用。
- `src/hooks/filter-available-skills/` 和代理权限逻辑依赖 CLI/配置层的共享技能名称。
- `src/interview/` 钩入由 `src/index.ts` 暴露的插件命令/事件接口。

## 根资产

- `README.md`：面向用户的产品概览、安装文档和代理说明。
- `AGENTS.md`：本仓库的代理运行约定。
- `biome.json`：格式化/代码检查策略。
- `tsconfig.json`：TypeScript 编译器设置。
- `.slim/codemap.json`：本仓库的 codemap 变更检测状态。

## 推荐阅读顺序

1. `codemap.md`
2. `src/codemap.md`
3. 以下任选其一：
   - `src/agents/codemap.md`
   - `src/multiplexer/codemap.md`
   - `src/tools/codemap.md`
   - `src/hooks/codemap.md`
4. 根据手头任务选择相关的子系统子图谱
