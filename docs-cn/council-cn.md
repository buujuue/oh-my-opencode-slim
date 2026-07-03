> 本文由 Claude Code 自动翻译生成

# Council 代理指南

当你需要不止一个模型判断时的多模型共识。

## 目录

- [概述](#概述)
- [重要的心智模型](#重要的心智模型)
- [快速设置](#快速设置)
- [配置](#配置)
- [选择 Council 模型与议员模型](#选择-council-模型与议员模型)
- [预设示例](#预设示例)
- [角色提示](#角色提示)
- [使用方法](#使用方法)
- [超时、重试和失败](#超时重试和失败)
- [兼容性说明](#兼容性说明)
- [故障排除](#故障排除)

---

## 概述

**Council 代理**并行运行多个**议员**，然后 **Council 代理本身**将它们的输出综合为一个答案。

### 你得到什么

- **更高的信心** — 来自多个模型的交叉验证
- **多样化的视角** — 跨越不同提供商或模型系列
- **优雅降级** — 当只有部分议员返回时仍能工作
- **可配置的预设** — 用于不同的成本/速度权衡

### 工作原理

```text
用户 / 编排器
        |
        v
Council 代理（@council，你配置的综合模型）
        |
        +--> 启动议员 A（预设模型）
        +--> 启动议员 B（预设模型）
        +--> 启动议员 C（预设模型）
        |
        v
Council 代理综合议员结果
        |
        v
最终答案
```

---

## 重要的心智模型

有两个**独立的模型层**：

1. **Council 代理模型**
   - 这是 `@council` 背后的模型。
   - 它执行最终综合。
   - 像其他代理一样配置：通过活动预设的 `council` 条目或 `agents.council` 覆盖。

2. **议员模型**
   - 这些是实际并行展开的模型。
   - 在 `council.presets.<preset>.<councillor>.model` 下配置它们。

如果你只记住一件事，请记住：

> `@council` 使用普通代理配置作为综合模型，而 `council.presets` 用于展开的议员模型。

---

## 快速设置

在插件配置中添加 council 模型和至少一个 council 预设：

`~/.config/opencode/oh-my-opencode-slim.json`

```jsonc
{
  "preset": "openai",
  "presets": {
    "openai": {
      "council": { "model": "openai/gpt-5.5" }
    }
  },
  "council": {
    "presets": {
      "default": {
        "alpha": { "model": "openai/gpt-5.4-mini" },
        "beta": { "model": "google/gemini-3-pro" },
        "gamma": { "model": "openai/gpt-5.3-codex" }
      }
    }
  }
}
```

然后直接使用：

```text
@council 这个数据库架构变更最安全的迁移策略是什么？
```

---

## 配置

### 顶层 council 配置

```jsonc
{
  "council": {
    "default_preset": "default",
    "timeout": 180000,
    "councillor_execution_mode": "parallel",
    "councillor_retries": 3,
    "presets": {
      "default": {
        "alpha": { "model": "openai/gpt-5.4-mini" }
      }
    }
  }
}
```

| 设置 | 类型 | 默认值 | 描述 |
|---------|------|---------|-------------|
| `presets` | object | — | **必需。** 命名的议员预设 |
| `default_preset` | string | `"default"` | 未指定时使用的预设 |
| `timeout` | number | `180000` | 每个议员的超时时间（毫秒） |
| `councillor_execution_mode` | string | `"parallel"` | `parallel` 并发运行所有议员；`serial` 逐个运行 |
| `councillor_retries` | number | `3` | 每个议员在空提供商响应时的重试次数 |

### 议员配置

预设内的每个条目是一个议员：

| 字段 | 类型 | 必需 | 描述 |
|-------|------|----------|-------------|
| `model` | string | 是 | 模型 ID，格式为 `provider/model` |
| `variant` | string | 否 | 可选的变体/推理设置 |
| `prompt` | string | 否 | 可选的角色指导，前置到用户提示前 |

### Council 代理配置

**综合模型**不在 `council.presets` 内配置。

使用普通代理系统配置：

```jsonc
{
  "presets": {
    "openai": {
      "council": { "model": "openai/gpt-5.5", "variant": "high" }
    }
  }
}
```

或者使用全局覆盖：

```jsonc
{
  "agents": {
    "council": {
      "temperature": 0.2
    }
  }
}
```

---

## 选择 Council 模型与议员模型

### 当你想要更改时配置 Council 代理

- **最终综合模型**
- 共享的 council 代理行为，如 temperature 或 MCP

### 当你想要更改时配置议员

- 哪些模型参与投票
- 模型多样性
- 特定角色的审查员/架构师/优化器行为

### 重要规则

`agents.councillor` 可以更改共享的议员设置，如 temperature、MCP 和技能，但**它不选择议员模型**。

议员模型始终来自：

`council.presets.<preset>.<councillor>.model`

---

## 预设示例

### 最小化第二意见

```jsonc
{
  "presets": {
    "openai": {
      "council": { "model": "openai/gpt-5.5" }
    }
  },
  "council": {
    "presets": {
      "second-opinion": {
        "reviewer": { "model": "openai/gpt-5.4-mini" }
      }
    }
  }
}
```

### 平衡的多提供商 council

```jsonc
{
  "presets": {
    "openai": {
      "council": { "model": "openai/gpt-5.5" }
    }
  },
  "council": {
    "default_preset": "balanced",
    "presets": {
      "balanced": {
        "alpha": { "model": "openai/gpt-5.4-mini" },
        "beta": { "model": "google/gemini-3-pro" },
        "gamma": { "model": "anthropic/claude-opus-4-6" }
      }
    }
  }
}
```

### 单模型系统的串行模式

```jsonc
{
  "council": {
    "councillor_execution_mode": "serial",
    "presets": {
      "default": {
        "alpha": { "model": "openai/gpt-5.4-mini" },
        "beta": { "model": "openai/gpt-5.4-mini" }
      }
    }
  }
}
```

当并行启动议员会竞争同一个底层提供商/会话限制时，使用 `serial`。

---

## 角色提示

每个议员可以接收自己的引导提示：

```jsonc
{
  "council": {
    "presets": {
      "review-board": {
        "reviewer": {
          "model": "openai/gpt-5.4-mini",
          "prompt": "关注 bug、边缘情况和失败模式。"
        },
        "architect": {
          "model": "google/gemini-3-pro",
          "prompt": "关注可维护性、边界和长期设计。"
        },
        "optimizer": {
          "model": "openai/gpt-5.3-codex",
          "prompt": "关注性能、延迟和资源使用。"
        }
      }
    }
  }
}
```

议员看到的是：

```text
<角色提示>
---
<用户提示>
```

---

## 使用方法

### 直接调用

```text
@council 这里应该使用任务队列还是发件箱模式？
```

### 通过编排器委托

编排器可能会为高风险或模糊的决策委托给 `@council`，但会谨慎使用，因为 council 通常是最昂贵的路径。

### 输出格式

Council 响应包括：

1. `Council 响应` — 综合后的最终答案。
2. `议员详情` — 每个响应的议员的个人响应，使用配置预设中的议员名称。
3. `Council 总结` — 一致意见、分歧解决、剩余不确定性以及共识置信度评级：`unanimous`（一致）、`majority`（多数）或 `split`（分歧）。

### 输出页脚

Council 响应包含如下页脚：

```text
---
*Council: 2/3 位议员已响应（alpha: gpt-5.4-mini, beta: gemini-3-pro）*
```

---

## 超时、重试和失败

### 超时行为

- `timeout` 是**每个议员**的
- 超时的议员被标记为 `timed_out`
- council 仍然从成功的结果中进行综合

### 空响应重试

某些提供商静默返回零 token。Council 将此视为可重试的失败。

- `councillor_retries` 默认为 `3`
- 重试仅针对**空提供商响应**
- 正常失败和超时会立即返回

### 失败行为

| 场景 | 行为 |
|----------|----------|
| 部分议员失败 | 从成功的议员综合 |
| 所有议员失败 | 返回错误 |
| 预设中有零个议员 | 返回错误 |

---

## 兼容性说明

### 已弃用的 `master` 字段

旧版示例使用了这些字段：

- `council.master`
- `council.master_timeout`
- `council.master_fallback`

它们已被弃用。

当前行为：

- `master_timeout` 被忽略
- `master_fallback` 被忽略
- `master` 已弃用，但 `master.model` 仍在别处没有显式配置 `council` 代理模型时，作为 **Council 代理模型** 的临时回退被接受

推荐使用：

```jsonc
{
  "presets": {
    "openai": {
      "council": { "model": "openai/gpt-5.5" }
    }
  }
}
```

### 预设内的保留键

- 名为 `master` 的预设键会被忽略
- 为了向后兼容，仍然接受旧版嵌套的 `councillors` 对象

---

## 故障排除

### `@council` 缺失

Council 工具仅在 `config.council` 存在时注册。

确保你的配置包含带有至少一个预设的 `council` 块。

### 预设未找到

检查：

1. 预设名称是否正确
2. 它是否存在于 `council.presets` 下
3. 运行时未指定预设时，`default_preset` 指向一个真实的预设

### 所有议员超时

尝试：

```jsonc
{
  "council": {
    "timeout": 300000
  }
}
```

同时确认配置的模型 ID 在你的 OpenCode 环境中存在。

### 子代理深度超限

Council 旨在作为叶子代理使用。避免递归的 council 链。
