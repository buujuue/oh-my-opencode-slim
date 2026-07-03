> 本文由 Claude Code 自动翻译生成

# 多路复用器集成指南

使用 tmux、Zellij 或 Herdr 在实时窗格中观看子代理工作，同时 OpenCode 在你的主会话中继续运行。

## 目录

- [概述](#概述)
- [快速开始](#快速开始)
- [配置](#配置)
- [布局](#布局)
- [故障排除](#故障排除)
- [高级用法](#高级用法)

---

## 概述

当 OpenCode 启动子代理会话时，oh-my-opencode-slim 可以自动为这些会话打开窗格。

- **实时可见性**，了解代理活动
- **自动窗格管理**，在任务运行时
- **轻松调试**，通过跳转到实时会话
- **支持多个项目**，在不同的会话或端口上

![Tmux 多路复用器视图](../img/tmux.png)

*OpenCode 在 tmux 中运行，带有实时的子代理窗格。*

> ⚠️ **当前的临时方案：** 使用 `--port` 启动 OpenCode 以启用多路复用器集成。端口必须与 `OPENCODE_PORT` 环境变量匹配。在 [opencode#9099](https://github.com/anomalyco/opencode/issues/9099) 解决之前这是必需的。

如果你打开多个 OpenCode 会话，每次启动时使用随机的高位端口而不是硬编码 `4096`。

**Bash 辅助函数：**

```bash
omos() {
  local port
  port=$(jot -r 1 49152 65535)
  OPENCODE_PORT="$port" \
  opencode --port "$port" "$@"
}
```

---

## 快速开始

### 1. 启用多路复用器

编辑 `~/.config/opencode/oh-my-opencode-slim.json`（或 `.jsonc`）：

**自动检测（推荐）：**

```jsonc
{
  "multiplexer": {
    "type": "auto",
    "layout": "main-vertical",
    "main_pane_size": 60
  }
}
```

**仅 Tmux：**

```jsonc
{
  "multiplexer": {
    "type": "tmux",
    "layout": "main-vertical",
    "main_pane_size": 60
  }
}
```

**仅 Zellij：**

```jsonc
{
  "multiplexer": {
    "type": "zellij"
  }
}
```

**仅 Herdr：**

```jsonc
{
  "multiplexer": {
    "type": "herdr"
  }
}
```

### 2. 在 tmux、Zellij 或 Herdr 中启动 OpenCode

**Tmux：**

```bash
tmux
opencode --port 4096
```

**Zellij：**

```bash
zellij
opencode --port 4096
```

**Herdr：**

```bash
herdr
opencode --port 4096
```

### 3. 触发委托工作

让 OpenCode 执行会启动子代理的操作。新的窗格应自动出现。

示例：

```text
请分析此代码库并创建文档结构。
```

---

## 配置

### 多路复用器设置

```jsonc
{
  "multiplexer": {
    "type": "auto",
    "layout": "main-vertical",
    "main_pane_size": 60
  }
}
```

| 设置 | 类型 | 默认值 | 描述 |
|---------|------|---------|-------------|
| `type` | string | `"none"` | `"auto"`、`"tmux"`、`"zellij"`、`"herdr"` 或 `"none"` |
| `layout` | string | `"main-vertical"` | tmux 的布局预设；尽可能映射到 Zellij/Herdr 窗格方向 |
| `main_pane_size` | number | `60` | 仅 tmux 的主窗格大小百分比（`20`-`80`）；Zellij 和 Herdr 忽略此设置 |
| `zellij_pane_mode` | string | `"agent-tab"` | Zellij 窗格放置方式：`"agent-tab"` 创建/重用专用标签页；`"current-tab"` 在包含父 OpenCode 窗格的标签页中打开窗格 |

### 支持的多路复用器

| 多路复用器 | 状态 | 说明 |
|-------------|--------|-------|
| **Tmux** | ✅ 支持 | 完整布局控制，支持 `main-vertical`、`main-horizontal`、`tiled` 等 |
| **Zellij** | ✅ 支持 | 默认创建专用 `opencode-agents` 标签页；可通过 `zellij_pane_mode: "current-tab"` 在父 OpenCode 标签页中打开窗格；将 `main-*` 布局映射到窗格方向 |
| **Herdr** | ✅ 支持 | 在当前 Herdr 工作区中分割窗格；将 `main-vertical`/`even-horizontal`/`tiled` 布局映射到右侧分割，`main-horizontal`/`even-vertical` 映射到下方分割；无布局重新平衡（类似 Zellij） |

**示例：在父 OpenCode 标签页中打开 Zellij 子代理**

```jsonc
{
  "multiplexer": {
    "type": "zellij",
    "zellij_pane_mode": "current-tab"
  }
}
```

在 `current-tab` 模式下，窗格会定位到包含父 OpenCode 窗格的标签页，即使子代理启动时另一个 Zellij 标签页处于焦点状态。如果无法解析父窗格，则回退到当前焦点所在的标签页。

### 旧版 tmux 配置

旧版配置仍然有效：

```jsonc
{
  "tmux": {
    "enabled": true,
    "layout": "main-vertical",
    "main_pane_size": 60
  }
}
```

这会被自动转换为 `multiplexer.type: "tmux"`。

---

## 布局

Tmux 支持完整的布局控制和主窗格大小调整。Zellij 和 Herdr 仅将 `main-*` 布局设置映射到窗格创建方向；精确的 `main_pane_size` 重新平衡是 tmux 独有的。

| 布局 | 描述 |
|--------|-------------|
| `main-vertical` | 你的会话在左侧，代理堆叠在右侧 |
| `main-horizontal` | 你的会话在顶部，代理堆叠在下方 |
| `tiled` | 所有窗格形成等大小网格 |
| `even-horizontal` | 所有窗格并排排列 |
| `even-vertical` | 所有窗格垂直堆叠 |

对于 Zellij：

| 布局 | Zellij 行为 |
|--------|-----------------|
| `main-vertical` | 在右侧打开新的子代理窗格 |
| `main-horizontal` | 在下方打开新的子代理窗格 |
| `even-horizontal` | 使用 Zellij 的原生窗格放置 |
| `even-vertical` | 使用 Zellij 的原生窗格放置 |
| `tiled` | 使用 Zellij 的原生窗格放置 |

对于 Herdr：

| 布局 | Herdr 行为 |
|--------|-----------------|
| `main-vertical` | 在右侧打开新的子代理窗格 |
| `main-horizontal` | 在下方打开新的子代理窗格 |
| `even-horizontal` | 在右侧打开新的子代理窗格 |
| `even-vertical` | 在下方打开新的子代理窗格 |
| `tiled` | 在右侧打开新的子代理窗格 |

**示例：宽屏布局**

```jsonc
{
  "multiplexer": {
    "type": "tmux",
    "layout": "main-horizontal",
    "main_pane_size": 50
  }
}
```

**示例：最大并行可见性**

```jsonc
{
  "multiplexer": {
    "type": "tmux",
    "layout": "tiled",
    "main_pane_size": 50
  }
}
```
