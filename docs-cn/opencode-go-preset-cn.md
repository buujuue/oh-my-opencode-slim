> 本文由 Claude Code 自动翻译生成

# OpenCode Go 预设

`opencode-go` 是一个捆绑的生成预设，适用于希望通过 OpenCode Go 模型（而非默认的 OpenAI 设置）运行 Pantheon 代理的用户。

安装程序会生成 `openai` 和 `opencode-go` 两个预设。默认情况下 OpenAI 保持激活状态，除非你在安装时选择了 OpenCode Go 或稍后切换到它。

由于 `opencode-go` 预设为 Orchestrator 使用 GLM-5.1，而 GLM 不是多模态的，因此使用 `--preset=opencode-go` 安装时也会启用 Observer 代理，并使用 `opencode-go/kimi-k2.6` 进行视觉分析。

## 安装时激活 OpenCode Go

```bash
bunx oh-my-opencode-slim@latest install --preset=opencode-go
```

然后认证并刷新模型：

```bash
opencode auth login
opencode models --refresh
```

## 运行时切换

如果两个预设都已经在你的配置中，可以在 OpenCode 内部切换：

```text
/preset opencode-go
```

查看[预设切换](preset-switching-cn.md)了解完整的运行时切换工作流。如果你最初使用默认的 OpenAI 预设安装，还需要在配置中添加 `"disabled_agents": []` 并重启 OpenCode，以便在切换到 `opencode-go` 之前 Observer 可用。

`disabled_agents` 是全局设置，不是按预设的。如果你稍后切换回 OpenAI 并在保持 `"disabled_agents": []` 的情况下重启，Observer 将保持启用状态，并使用默认的 Observer 模型（除非你显式配置一个）。

## 捆绑模型映射

生成的 `opencode-go` 预设将每个专家映射到针对其角色调优的模型：

| 代理 | 模型 |
|-------|-------|
| Orchestrator | `opencode-go/glm-5.1` |
| Oracle | `opencode-go/deepseek-v4-pro`（`max`） |
| Council | `opencode-go/deepseek-v4-pro`（`high`） |
| Librarian | `opencode-go/minimax-m2.7` |
| Explorer | `opencode-go/minimax-m2.7` |
| Designer | `opencode-go/kimi-k2.6`（`medium`） |
| Fixer | `opencode-go/deepseek-v4-flash`（`high`） |
| Observer | `opencode-go/kimi-k2.6` |

## 生成的配置形状

生成的配置在 `presets` 下包含 `opencode-go`，并通过设置顶层的 `preset` 字段来激活它：

```jsonc
{
  "preset": "opencode-go",
  "disabled_agents": [],
  "presets": {
    "opencode-go": {
      "orchestrator": { "model": "opencode-go/glm-5.1" },
      "oracle": {
        "model": "opencode-go/deepseek-v4-pro",
        "variant": "max"
      },
      "council": {
        "model": "opencode-go/deepseek-v4-pro",
        "variant": "high"
      },
      "librarian": { "model": "opencode-go/minimax-m2.7" },
      "explorer": { "model": "opencode-go/minimax-m2.7" },
      "designer": {
        "model": "opencode-go/kimi-k2.6",
        "variant": "medium"
      },
      "fixer": {
        "model": "opencode-go/deepseek-v4-flash",
        "variant": "high"
      },
      "observer": { "model": "opencode-go/kimi-k2.6" }
    }
  }
}
```

有关完整的配置参考，请参见[配置](configuration-cn.md)。
