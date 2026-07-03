> 本文由 Claude Code 自动翻译生成

# ACP 代理

将外部 [Agent Client Protocol](https://agentclientprotocol.com/) 代理
作为可选的 OpenCode 子代理暴露出来。

当你希望编排器将任务委托给软件连接的工具时使用此功能，
例如 Claude Code ACP、Gemini ACP 或其他兼容 ACP 的编程代理。

## 工作原理

每个 `acpAgents` 条目创建一个轻量级的包装子代理。该包装器
只能调用 `acp_run`，它会：

1. 通过 stdio 启动配置好的 ACP 子进程。
2. 发送 `initialize`。
3. 使用 `session/new` 创建一个会话。
4. 使用 `session/prompt` 发送任务。
5. 收集 `session/update` 的 `agent_message_chunk` 文本。
6. 将外部代理的最终输出返回给 OpenCode。

该包装器与常规本地工具（如 `bash`、`edit`、
`task`、`webfetch`、`grep` 和 `glob`）隔离。

## 配置

将 `acpAgents` 添加到 `~/.config/opencode/oh-my-opencode-slim.jsonc` 或
项目本地的 `.opencode/oh-my-opencode-slim.jsonc` 文件中：

```jsonc
{
  "acpAgents": {
    "claude-research": {
      "command": "claude-code-acp",
      "args": [],
      "description": "Claude Code 订阅代理，用于深度研究",
      "wrapperModel": "openai/gpt-5.4-mini",
      "permissionMode": "ask",
      "timeoutMs": 300000
    },
    "gemini-acp": {
      "command": "gemini",
      "args": ["--experimental-acp"],
      "description": "通过 ACP 使用的 Gemini CLI"
    }
  }
}
```

更改配置后重启 OpenCode。然后直接调用生成的代理：

```text
@claude-research 调查这个 bug 并总结可能的原因
```

或者当编排器的路由提示匹配该任务时，让它委托给该代理。

## 选项

| 选项 | 类型 | 默认值 | 描述 |
|--------|------|---------|-------------|
| `command` | string | — | ACP 可执行文件。将标志放在 `args` 中，不要放在这里。 |
| `args` | string[] | `[]` | ACP 命令的参数。 |
| `env` | object | `{}` | 子进程的额外环境变量。 |
| `cwd` | string | 当前会话目录 | 工作目录覆盖。ACP 路径应为绝对路径。 |
| `description` | string | 自动生成 | 向 OpenCode 和编排器显示的角色描述。 |
| `prompt` | string | 自动生成 | 包装子代理的完整提示。通常不需要。 |
| `orchestratorPrompt` | string | 自动生成 | 注入到编排器提示中的精确路由块。 |
| `wrapperModel` | string | fixer 默认值 | 包装器使用的廉价 OpenCode 模型。 |
| `permissionMode` | `ask` \| `allow` \| `reject` | `ask` | ACP 权限请求的响应方式。 |
| `timeoutMs` | integer | `300000` | 一次 ACP 运行的超时时间。 |

> **`permission` 与 `permissionMode`：** 这两个是不同的概念。
> - **`permission`**（适用于常规自定义、内置和预设代理）提供 SDK 强制执行的、带模式支持的细粒度逐工具规则，接受 `ask`/`allow`/`deny`。请参阅[代理权限](configuration-cn.md#代理权限)。
> - **`permissionMode`**（仅 ACP 代理）控制插件如何响应外部 ACP 子进程的权限请求，提供更简单的 `ask`/`allow`/`reject` 选项。

## 身份验证

ACP 代理可能在初始化期间公布 `authMethods`，并可能在 `session/new` 之前
要求身份验证。如果代理报告需要身份验证的错误，桥接器会尝试第一种
公布的认证方法。

某些代理仍然需要先进行手动设置。例如，在使用包装器之前，
在你的终端中运行外部代理的登录命令：

```bash
claude /login
```

使用你的 ACP 服务器所需的命令。

## 安全说明

- 插件在启动配置的子进程之前会询问确认。
- 包装器代理只能调用 `acp_run`。
- `acp_run` 只能由匹配的包装器代理调用。
- 外部 ACP 代理可能仍然会根据其自身的实现和权限流程运行自己的工具。
- 将机密信息保存在环境变量中，仅通过 `env` 传递最低限度所需的内容。

## 故障排除

- **代理不可用：** 编辑配置后重启 OpenCode。
- **未知的 ACP 代理：** 检查 `acpAgents` 键名是否与你的 `@agent` 名称匹配。
- **需要身份验证：** 直接运行 ACP 代理的登录/认证设置命令。
- **无输出：** 在终端或 ACP 客户端中验证该命令是否可作为 ACP 服务器正常工作。
