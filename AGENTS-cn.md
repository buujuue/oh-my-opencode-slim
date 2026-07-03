# Agent 编码指南

本文档为在此仓库中运行的 AI Agent 提供编码指南。

## 项目概览

**oh-my-opencode-slim** - 一个轻量级的 OpenCode Agent 编排插件，是 oh-my-opencode 的精简分支。使用 TypeScript、Bun 和 Biome 构建。

## 命令

| 命令 | 描述 |
|---------|-------------|
| `bun run build` | 构建 TypeScript 到 `dist/`（包括 index.ts 和 cli/index.ts） |
| `bun run typecheck` | 运行 TypeScript 类型检查（不生成输出文件） |
| `bun test` | 使用 Bun 运行所有测试 |
| `bun run lint` | 对整个代码库运行 Biome linter |
| `bun run format` | 使用 Biome 格式化整个代码库 |
| `bun run check` | 运行 Biome 检查并自动修复（lint + format + 整理导入） |
| `bun run check:ci` | 运行 Biome 检查但不自动修复（CI 模式） |
| `bun run dev` | 构建并使用 OpenCode 运行 |

**运行单个测试：** 使用 Bun 的测试过滤功能，配合 `-t` 标志：
```bash
bun test -t "test-name-pattern"
```

## 代码风格

### 通用规则
- **格式化/代码检查：** Biome（配置在 `biome.json` 中）
- **行宽：** 80 字符
- **缩进：** 2 个空格
- **换行符：** LF（Unix）
- **引号：** JavaScript/TypeScript 中使用单引号
- **尾随逗号：** 始终启用

### TypeScript 规范
- **严格模式：** 在 `tsconfig.json` 中启用
- **禁止显式 `any`：** 会产生 linter 警告（测试文件除外）
- **模块解析：** `bundler` 策略
- **类型声明：** 在 `dist/` 中生成 `.d.ts` 文件

### 导入
- Biome 在保存时自动整理导入（`organizeImports: "on"`）
- 让格式化工具处理导入排序
- 如有配置，使用 TypeScript 中定义的路径别名

### 命名规范
- **变量/函数：** camelCase
- **类/接口：** PascalCase
- **常量：** SCREAMING_SNAKE_CASE
- **文件名：** 大多数使用 kebab-case，React 组件使用 PascalCase

### 错误处理
- 使用带有描述性消息的类型化错误
- 让错误适当地向上传播，而不是静默捕获
- 使用 Zod 进行运行时验证（已是项目依赖）

### Git 集成
- Biome 与 git 集成（已启用 VCS）
- 提交前应通过 `bun run check:ci` 检查

## 项目结构

```
oh-my-opencode-slim/
├── src/
│   ├── agents/       # Agent 工厂（orchestrator、explorer、oracle 等）
│   ├── cli/          # CLI 入口
│   ├── config/       # 常量、schema、MCP 默认配置
│   ├── council/      # Council 管理器（多 LLM 会话编排）
│   ├── hooks/        # OpenCode 生命周期钩子
│   ├── mcp/          # MCP 服务器定义
│   ├── multiplexer/  # Tmux/Zellij 面板集成（用于子会话）
│   ├── skills/       # 技能定义（包含在包发布中）
│   ├── tools/        # 工具定义（council、webfetch、AST-grep 等）
│   └── utils/        # 共享工具（tmux、会话辅助）
├── dist/             # 构建后的 JavaScript 和类型声明
├── docs/             # 面向用户的文档
├── biome.json        # Biome 配置
├── tsconfig.json     # TypeScript 配置
└── package.json      # 项目清单和脚本
```

## 核心依赖

- `@modelcontextprotocol/sdk` - MCP 协议实现
- `@opencode-ai/sdk` - OpenCode AI SDK
- `zod` - 运行时验证

## 开发工作流

1. 进行代码修改
2. 当行为、命令、配置、工作流或面向用户的输出发生变化时更新文档
   - 检查 `README.md` 以及 `docs/` 中的相关文件
   - 保持示例、命令片段和功能列表与代码同步
   - 如果不需要更新文档，请在最终总结中明确确认
3. 运行 `bun run check:ci` 验证 lint 和格式
4. 运行 `bun run typecheck` 验证类型
5. 运行 `bun test` 验证测试通过
6. 提交更改

## 发布工作流

对于插件或 Companion 发布，请遵循 `docs/release.md`。它记录了所需的 diff 审查、companion 资源工作流、GitHub release 创建、标签、验证和 npm 发布顺序。

## Tmux 会话生命周期管理

在处理 tmux 集成时，理解会话生命周期对于防止孤立进程和幽灵面板至关重要。

### 会话生命周期流程

```
任务启动：
  session.create() → 生成 tmux 面板 → 任务运行

任务正常完成：
  session.status (idle) → 提取结果 → session.abort()
  → session.deleted 事件 → tmux 面板关闭

任务取消：
  cancel() → session.abort() → session.deleted 事件
  → tmux 面板关闭

会话被外部删除：
  session.deleted 事件 → 任务清理 → tmux 面板关闭
```

### 关键实现细节

**1. 优雅关闭（src/utils/tmux.ts）**
```typescript
// 在 kill 面板之前始终先发送 Ctrl+C
spawn([tmux, "send-keys", "-t", paneId, "C-c"])
await delay(250)
spawn([tmux, "kill-pane", "-t", paneId])
```

**2. 会话中止时机（src/council/council-manager.ts）**
- 在提取任务结果**之后**再调用 `session.abort()`
- 这确保在会话终止前内容已被保存
- 触发 `session.deleted` 事件以进行清理

**3. 事件处理器（src/index.ts）**
multiplexer 会话处理器必须保持连接：
- `multiplexerSessionManager.onSessionDeleted()` - 关闭 tmux/zellij 面板

### 测试 Tmux 集成

在修改会话管理相关代码后：

```bash
# 1. 构建插件
bun run build

# 2. 从本地分支运行（在 ~/.config/opencode/opencode.jsonc 中）：
# "plugin": ["file:///path/to/oh-my-opencode-slim"]

# 3. 启动测试任务
@explorer count files in src/
@librarian search for Bun documentation

# 4. 验证没有孤立进程
ps aux | grep "opencode attach" | grep -v grep
# 任务完成后应返回 0 个进程
```

### 常见问题

**幽灵面板未关闭：**
- 检查 `session.abort()` 是否在提取结果之后调用
- 验证 `session.deleted` 处理器是否在 src/index.ts 中正确连接

**孤立的 opencode attach 进程：**
- 确保优雅关闭在 kill-pane 之前发送 Ctrl+C
- 检查 tmux 面板是否在进程终止前关闭

## 推送前代码审查

在将更改推送到仓库之前，始终运行代码审查以发现以下问题：
- 重复代码
- 冗余函数调用
- 竞态条件
- 逻辑错误

### 使用 `/review` 命令（推荐）

OpenCode 内置了 `/review` 命令，可自动执行全面的代码审查：

```bash
# 审查未提交的更改（默认）
/review

# 审查特定提交
/review <commit-hash>

# 审查分支对比
/review <branch-name>

# 审查 PR
/review <pr-url-or-number>
```

**为什么使用 `/review` 而不是手动向 @oracle 提问？**
- 标准化的审查流程，关注点一致（bug、结构、性能）
- 自动处理 git 操作（diff、status 等）
- 上下文感知：读取完整文件和约定文件（AGENTS.md 等）
- 委托给专门的 @build 子 Agent，具有适当的权限
- 提供可操作的、实事求是的反馈

### 推送前工作流

1. **进行修改**
   ```bash
   # ... 编辑文件 ...
   ```

2. **暂存更改**
   ```bash
   git add .
   ```

3. **运行代码审查**
   ```
   /review
   ```

4. **处理发现的问题**

5. **运行检查**
   ```bash
   bun run check:ci
   bun test
   ```

6. **提交并推送**
   ```bash
   git commit -m "..."
   git push origin <branch>
   ```

**注意：** `/review` 命令在我们的 PR #127 中发现了 linter 和测试都无法捕获的问题（重复代码、冗余的 abort 调用）。推送前始终使用它！

## 常见模式

- 这是一个 OpenCode 插件 - 大部分功能位于 `src/`
- CLI 入口是 `src/cli/index.ts`
- 主插件导出是 `src/index.ts`
- Agent 工厂位于 `src/agents/` —— 每个 Agent 有自己的文件 + 可选的 `.test.ts`
- 技能位于 `src/skills/`（包含在包发布中）
- Multiplexer 会话管理位于 `src/multiplexer/`
- Council 管理器（多 LLM 编排）位于 `src/council/`
- Tmux 工具位于 `src/utils/tmux.ts`
- 35 个文件中共有 468 个测试 —— 运行 `bun test` 进行验证

## 仓库地图

完整的代码地图可在项目根目录的 `codemap.md` 中找到。

在开始任何任务之前，请先阅读 `codemap.md` 以了解：
- 项目架构和入口点
- 各目录职责和设计模式
- 模块之间的数据流和集成点

如需深入某个特定文件夹，请同时阅读该文件夹的 `codemap.md`。

## 调试问题
### OpenCode
日志文件写入到：
macOS/Linux：~/.local/share/opencode/log/
Windows：按 WIN+R，粘贴 %USERPROFILE%\.local\share\opencode\log
日志文件以时间戳命名（例如 2025-01-09T123456.log），保留最近 10 个日志文件。
你可以使用 --log-level 命令行选项设置日志级别，以获取更详细的调试信息。例如 opencode --log-level DEBUG。
### 插件
~/.local/share/opencode/log/oh-my-opencode-slim.<timestamp>.log

## 克隆的依赖源码

只读的依赖源码仓库位于 `.slim/clonedeps/repos/` 下，仅供查阅。请勿编辑这些克隆。

- `.slim/clonedeps/repos/opencode-ai__opencode/` — `https://github.com/opencode-ai/opencode.git`，位于 `main@73ee493265acf15fcd8caab2bc8cd3bd375b63cb`；查阅 `packages/plugin` 和 `packages/sdk/js` 以了解 OpenCode 插件和 SDK 内部实现。
- `.slim/clonedeps/repos/opencode/` — `https://github.com/anomalyco/opencode.git`，位于 `dev@356f6841865d68adf6d0123c37357ad50814497a`；查阅 `packages/opencode` 以了解最新的 TypeScript 运行时内部实现和实验性后台子 Agent 支持。
- `.slim/clonedeps/repos/modelcontextprotocol__typescript-sdk/` — `https://github.com/modelcontextprotocol/typescript-sdk.git`，位于 `v1.29.0@e12cbd7078db388152f6e839abdbe09ba01f3f32`；查阅以了解 MCP 协议和服务器集成内部实现。
- `.slim/clonedeps/repos/agentclientprotocol__agent-client-protocol/` — `https://github.com/agentclientprotocol/agent-client-protocol.git`，位于 `main@8110fde4e8283b4bef1329d1ef7b074fd14cee1e`；查阅以了解 ACP 协议规范和 schema 详情。
