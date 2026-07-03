> 本文由 Claude Code 自动翻译生成

# 预设切换

使用 `/preset` 斜杠命令在运行时无需重启 OpenCode 即可切换代理模型预设。

## 操作

| 命令 | 描述 |
|---------|-------------|
| `/preset` | 列出可用预设（高亮显示当前激活的） |
| `/preset <name>` | 立即切换到指定预设 |

## 工作原理

1. 在 `oh-my-opencode-slim.jsonc` 的 `presets` 字段下定义命名预设
2. 运行 `/preset <name>` 进行切换。插件调用 OpenCode SDK 的 `config.update()` 方法，触发服务器端缓存失效
3. 新预设覆盖的代理会获得预设的值
4. 在*前一个*预设中但在新预设中*没有*的代理，会重置为配置文件的基线值
5. 下一次 LLM 调用将使用新的模型和设置

## 示例配置

```jsonc
{
  "presets": {
    "cheap": {
      "orchestrator": { "model": "anthropic/claude-3.5-haiku" },
      "explorer": { "model": "openai/gpt-5.4-mini" },
      "oracle": { "model": "anthropic/claude-sonnet-4-6" }
    },
    "powerful": {
      "orchestrator": { "model": "openai/gpt-5.5" },
      "oracle": { "model": "anthropic/claude-opus-4-6" },
      "librarian": { "model": "anthropic/claude-sonnet-4-6" }
    },
    "thinking": {
      "oracle": {
        "model": "anthropic/claude-sonnet-4-6",
        "variant": "thinking",
        "options": { "thinking": { "type": "enabled", "budgetTokens": 10000 } }
      }
    }
  }
}
```

## 支持的字段

以下字段在运行时转发到 OpenCode SDK：

| 字段 | 描述 |
|-------|-------------|
| `model` | 模型 ID，格式为 `provider/model`。数组形式（回退链）会解析为第一个条目 |
| `temperature` | 推理温度（0-2） |
| `variant` | 模型变体（例如 `"thinking"`） |
| `options` | 提供商特定选项（例如思考预算） |

不转发的字段（需要重启）：`prompt`、`skills`、`mcps`、`displayName`。

## 启动预设与运行时切换

激活预设有两种方式：

| 方法 | 方式 | 是否持久化？ |
|--------|-----|-----------|
| 配置文件 | 在 `oh-my-opencode-slim.jsonc` 中设置 `"preset": "cheap"` | 是，跨重启 |
| `/preset` 命令 | 在会话中运行 `/preset cheap` | 跨重新初始化，不跨重启 |

运行时预设切换在同一进程内跨插件重新初始化（由配置更改等触发）时保持，但在进程重启时恢复。重启时，插件会应用配置文件中的预设。要使运行时切换永久生效，请更新配置文件中的 `"preset"` 字段。

## 示例输出

```
/preset
```

```
可用预设：
  cheap ← 当前
    orchestrator → anthropic/claude-3.5-haiku
    explorer → openai/gpt-5.4-mini
    oracle → anthropic/claude-sonnet-4-6
  powerful
    orchestrator → openai/gpt-5.5
    oracle → anthropic/claude-opus-4-6

用法：/preset <name> 进行切换。
```

```
/preset powerful
```

```
已切换到预设 "powerful"：
orchestrator → model: openai/gpt-5.5
oracle → model: anthropic/claude-opus-4-6
重置为基线：explorer
```

当来自前一个预设的代理不在新预设中时，会出现"重置为基线"行。这些代理会恢复为其配置文件默认值。

> 请参阅[配置](configuration-cn.md)获取完整的预设选项参考。
