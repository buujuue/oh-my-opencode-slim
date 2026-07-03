> 本文由 Claude Code 自动翻译生成

# Clonedeps

![Clonedeps 依赖源工作空间](../img/clonedeps.jpg)

`clonedeps` 是一个捆绑的编排器技能，用于将少量重要的依赖源代码仓库克隆到本地的忽略工作空间中，以便代理在处理项目时可以检查库的内部实现。

当文档不够用，且代理需要了解运行时、SDK、框架、插件 API 或其他核心依赖的实际行为时，此功能非常有用。

---

## 功能说明

当你要求克隆依赖源代码时，编排器会：

1. 首先检查 `.slim/clonedeps.json`，尽可能复用现有的克隆。
2. 仅在需要更多上下文时，询问 `@librarian` 获取源代码仓库推荐。
3. 展示一个小的克隆计划以供批准。
4. 将每个批准的源代码仓库克隆到 `.slim/clonedeps/repos/<安全仓库名>/`。
5. 写入 `.slim/clonedeps.json` 作为可跟踪的项目元数据。
6. 更新忽略文件，使 git 忽略克隆内容，同时 OpenCode 可以读取它们。
7. 更新根目录的 `AGENTS.md`，添加克隆仓库的简洁列表及其存在的原因。

有意不提供辅助脚本。该工作流使用代理判断进行源代码选择，并使用常规 git/文件系统操作进行克隆。

---

## 使用方法

直接向编排器提出请求：

```text
使用 clonedeps 克隆此项目的关键依赖源代码仓库。
```

或者针对特定的依赖/调试任务：

```text
使用 clonedeps 克隆 OpenCode SDK，以便检查其插件 API 内部实现。
```

编排器应在运行网络 git 操作之前向你展示它想要克隆的内容，除非你明确要求它立即克隆。

---

## 创建的文件

### `.slim/clonedeps/repos/`

被忽略的本地克隆存放在这里，每个源代码仓库一个文件夹：

```text
.slim/clonedeps/repos/<安全仓库名>/
```

安全文件夹名称源自仓库所有者/名称，而不是包名称。例如，`https://github.com/opencode-ai/opencode.git` 变为 `.slim/clonedeps/repos/opencode-ai__opencode/`。

如果多个包来自同一个单体仓库，它们共享一个克隆仓库路径，并在清单中使用不同的 `packagePath` 值。

这些仓库是只读参考源代码。请勿编辑它们。

### `.slim/clonedeps.json`

这是结构化的清单文件。它故意保持小巧且可提交：

```json
{
  "version": "1.0.0",
  "updatedAt": "2026-05-12T00:00:00.000Z",
  "dependencies": [
    {
      "name": "@opencode-ai/plugin",
      "resolvedVersion": "1.3.17",
      "repoUrl": "https://github.com/opencode-ai/opencode.git",
      "ref": "v1.3.17",
      "path": ".slim/clonedeps/repos/opencode-ai__opencode",
      "packagePath": "packages/plugin",
      "reason": "项目使用的插件 API 源代码"
    },
    {
      "name": "@opencode-ai/sdk",
      "resolvedVersion": "1.3.17",
      "repoUrl": "https://github.com/opencode-ai/opencode.git",
      "ref": "v1.3.17",
      "path": ".slim/clonedeps/repos/opencode-ai__opencode",
      "packagePath": "packages/sdk/js",
      "reason": "用于检查运行时行为的核心 SDK 源代码"
    }
  ]
}
```

后续的 clonedeps 运行会先读取此文件，而不是从头开始扫描。

### `AGENTS.md`

该技能还在仓库根目录的 `AGENTS.md` 中维护一个简短的 `## 克隆的依赖源` 部分，直接列出克隆仓库路径，以便未来的代理无需读取清单就能知道存在什么。

示例：

```markdown
## 克隆的依赖源

只读的依赖源代码仓库可在 `.slim/clonedeps/repos/` 下查看。请勿编辑这些克隆。

- `.slim/clonedeps/repos/opencode-ai__opencode/` — `opencode-ai/opencode` at `v1.3.17`；查看 `packages/sdk/js` 了解 OpenCode SDK 内部实现。
```

---

## 安全默认值

- 偏好 **0-3 个强推荐**，而不是大量依赖转储。
- 默认最多克隆 **3-5 个核心依赖**。
- 默认使用 HTTPS 仓库 URL。
- 优先使用固定的标签或提交 SHA。
- 不要运行克隆仓库中的安装、构建、测试或生命周期脚本。
- Git 忽略 `.slim/clonedeps/repos/`，但不忽略 `.slim/clonedeps.json`。
- 忽略文件的编辑仅限于管理的 clonedeps 标记块。

---

## 使用时机

当源代码可能比文档更好地回答问题时，使用 clonedeps：

- 调试 SDK 或框架行为；
- 针对插件/运行时 API 进行实现；
- 检查特定版本的内部实现；
- 理解生成的类型、适配器或协议代码；
- 处理文档不完整或过时的依赖。

不要将其用于常规文档查找、小型工具、传递性依赖或公共文档已足够的包。
