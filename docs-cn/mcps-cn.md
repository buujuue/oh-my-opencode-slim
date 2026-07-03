> 本文由 Claude Code 自动翻译生成

# MCP 服务器

oh-my-opencode-slim 附带内置的模型上下文协议（MCP）服务器，为代理提供外部工具——网络搜索、库文档和代码搜索。

---

## 内置 MCP

| MCP | 用途 | 端点 |
|-----|------|------|
| `websearch` | 通过 Exa AI 实时网络搜索 | `https://mcp.exa.ai/mcp` |
| `context7` | 官方库文档（最新） | `https://mcp.context7.com/mcp` |
| `gh_grep` | 通过 grep.app 进行 GitHub 代码搜索 | `https://mcp.grep.app` |

---

## 每个代理的默认权限

| 代理 | 默认 MCP |
|-------|---------|
| `orchestrator` | `*`, `!context7` |
| `librarian` | `websearch`, `context7`, `gh_grep` |
| `designer` | 无 |
| `oracle` | 无 |
| `explorer` | 无 |
| `fixer` | 无 |
| `councillor` | 无 |

---

## 配置 MCP 访问

通过预设配置（`~/.config/opencode/oh-my-opencode-slim.json` 或 `.jsonc`）中的 `mcps` 数组控制每个代理可以使用哪些 MCP：

| 语法 | 含义 |
|--------|---------|
| `["*"]` | 所有 MCP |
| `["*", "!context7"]` | 除 `context7` 外的所有 MCP |
| `["websearch", "context7"]` | 仅列出的 MCP |
| `[]` | 无 MCP |
| `["!*"]` | 拒绝所有 MCP |

**规则：**
- `*` 展开为所有可用的 MCP
- `!item` 排除特定的 MCP
- 冲突（例如 `["a", "!a"]`）→ 拒绝优先

**示例：**

```json
{
  "presets": {
    "my-preset": {
      "orchestrator": {
        "mcps": ["*", "!context7"]
      },
      "librarian": {
        "mcps": ["websearch", "context7", "gh_grep"]
      },
      "oracle": {
        "mcps": ["*", "!websearch"]
      },
      "fixer": {
        "mcps": []
      }
    }
  }
}
```

---

## 全局禁用 MCP

要禁用所有代理的特定 MCP（无论预设如何），将它们添加到配置根部的 `disabled_mcps`：

```json
{
  "disabled_mcps": ["websearch"]
}
```

这在你想完全切断外部网络调用时很有用（例如气隙环境或成本控制）。
