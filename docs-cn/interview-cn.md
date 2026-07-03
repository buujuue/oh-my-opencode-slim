> 本文由 Claude Code 自动翻译生成

# Interview

`/interview` 打开一个本地浏览器 UI，用于在同一个 OpenCode 会话中完善功能构思。

当聊天感觉过于随意，而你想要更清晰的问答流程并将 markdown 规范保存到仓库中时使用。

> 提示：`/interview` 通常搭配快速模型效果更好。如果流程感觉比预期慢，在 OpenCode 中使用 `Ctrl+X` 然后 `m` 切换模型，选择一个更快的。

## 快速开始

开始一个新的面试：

```text
/interview 为设计团队构建一个看板应用
```

执行流程：

1. OpenCode 在当前会话中启动面试
2. 默认在浏览器中打开一个 localhost 页面
3. UI 显示当前问题和建议答案
4. 答案被提交回同一个会话
5. 在你的仓库中更新 markdown 规范

OpenCode 会发布一个类似这样的 localhost URL：

![面试 URL](../img/interview-url.png)

浏览器 UI 看起来像这样：

![面试网站](../img/interview-website.png)

恢复现有面试：

```text
/interview interview/kanban-design-tool.md
```

你也可以通过基本名称恢复（如果它存在于配置的输出文件夹中）：

```text
/interview kanban-design-tool
```

## 浏览器 UI 提供的功能

- 聚焦的问答流程，而非开放式聊天
- 建议答案，明确标记为推荐
- 当前问题的键盘驱动选择
- 需要时可自定义自由输入答案
- 可见的 markdown 面试文件路径
- 更大、更易读的面试 UI

## Markdown 输出

默认情况下，面试文件写入：

```text
interview/
```

示例：

```text
interview/kanban-design-tool.md
```

文件包含三个部分：

- `Frontmatter` — 用于恢复的会话元数据
- `Current spec` — 11 节结构化规范文档（介绍、目的、需求、数据合约、验收标准等）
- `Q&A history` — 仅追加的问题/答案记录

示例：

```md
# 设计团队看板应用

## 当前规范

# 介绍
...

## 1. 目的与范围
...

## 问答记录

问：这是为谁设计的？
答：设计团队

问：这只是网页版还是也包括移动端？
答：优先网页版
```

### 文件名如何选择

对于新的面试，助手可以为 markdown 文件名建议一个简洁的标题。

示例：

- 用户输入：`为设计团队构建一个带轻量审查功能的看板应用`
- 文件：`interview/kanban-design-tool.md`

如果助手没有提供标题，则使用原始输入的 slug 化版本作为后备。

### Frontmatter

面试文件包含 YAML frontmatter，用于崩溃或重启后的恢复：

```yaml
---
sessionID: ses_abc123
baseMessageCount: 42
updatedAt: 2026-04-14T10:30:00.000Z
---
```

这使得仪表盘可以在没有活动会话的情况下从磁盘重建状态。

## 键盘快捷键

在面试页面内：

- `1`、`2`、`3`、... 为当前问题选择选项
- 最后一个数字选择 `Custom`
- `↑` / `↓` 移动当前问题
- `Cmd+Enter` 或 `Ctrl+Enter` 提交
- `Cmd+S` 或 `Ctrl+S` 也提交

## 模式

面试模块有两种模式：**每会话**（默认）和**仪表盘**（选择加入）。

### 每会话模式（默认）

当 `port` 为 `0`（或未设置）且 `dashboard` 为 `false`（或未设置）时，每个 OpenCode 进程在随机端口上运行自己的面试服务器。这是原始行为 — 无需配置。

```jsonc
{
  "oh-my-opencode-slim": {
    "interview": {}
    // 或显式设置：
    // "interview": { "port": 0 }
  }
}
```

- 每个 OpenCode 进程一个面试服务器
- 服务器在第一个 `/interview` 命令时延迟启动
- 随机端口由 OS 分配
- 所有状态都局限于该会话

### 仪表盘模式

当 `dashboard` 为 `true` 或 `port` 设置为大于 `0` 的值时，面试切换到仪表盘模式。单个仪表盘服务器聚合同一台机器上**所有** OpenCode 会话的面试。

```jsonc
// 选项 A：默认端口（43211）上的仪表盘
"interview": { "dashboard": true }

// 选项 B：自定义端口上的仪表盘
"interview": { "dashboard": true, "port": 8888 }

// 选项 C：port > 0 表示仪表盘模式
"interview": { "port": 43211 }
```

#### 仪表盘提供的功能

- **单一 URL。** 一个仪表盘页面列出所有会话的活动和过去的面试。
- **多会话协调。** 每个 OpenCode 进程将面试状态推送到仪表盘。仪表盘提供 Web UI 并将答案中继回正确的会话。
- **故障转移恢复。** 如果仪表盘进程死亡，下一个启动的 OpenCode 进程接管该端口并从磁盘上的 `.md` 文件重建状态。
- **文件浏览器。** 在所有已知的项目目录（包括你的主目录）中扫描 `interview/`（或你配置的输出文件夹）。

#### 工作原理

```
┌──────────────────────────────────────────────┐
│  仪表盘（哑聚合器）                           │
│                                               │
│  • 接收来自会话的状态推送                       │
│  • 提供仪表盘 UI + 面试页面                    │
│  • 存储待处理的答案供会话取回                   │
│  • 绑定到 127.0.0.1，通过 token 认证           │
└───────────▲───────────────────▲───────────────┘
            │ POST 状态         │ GET 待处理答案
┌───────────┴────────┐ ┌───────┴──────────────┐
│  会话进程 A         │ │  会话进程 B           │
│  (智能 — 本地驱动   │ │  (智能 — 本地驱动     │
│   LLM)              │ │   LLM)               │
└─────────────────────┘ └───────────────────────┘
```

会话是智能的 — 它们在本地驱动 LLM 交互（解析状态、注入提示、写入 `.md` 文件）。仪表盘是一个带有 Web UI 的哑聚合器。这意味着零跨进程 SDK 依赖。

#### 自动故障转移

任何 OpenCode 进程都可以成为仪表盘。第一个绑定配置端口的进程获胜。如果它死亡：

1. 其他会话检测到仪表盘死亡（状态推送失败或健康检查失败）
2. 下一个启动的进程声称该端口
3. 新的仪表盘使用 frontmatter 从磁盘上的 `.md` 文件重建状态

#### 会话注册

会话向仪表盘注册其项目目录，以便它知道在哪里扫描面试文件。这在第一个 `/interview` 命令或会话事件时自动发生 — 无需手动设置。

仪表盘还会默认扫描你主目录的输出文件夹，因此从主目录 OpenCode 会话创建的面试始终可见。

#### 仪表盘设置

仪表盘页面包含一个设置面板，用于：

- **扫描天数** — 往回查找会话的天数（默认：30）
- **添加/删除文件夹** — 手动添加要扫描的项目目录
- **发现会话** — 重新扫描 OpenCode 会话列表以查找新目录

## 配置

```jsonc
{
  "oh-my-opencode-slim": {
    "interview": {
      "maxQuestions": 2,
      "outputFolder": "interview",
      "autoOpenBrowser": true,
      "port": 0,
      "dashboard": false
    }
  }
}
```

### 选项

- `maxQuestions` — 每轮最大问题数，`1-10`，默认 `2`
- `outputFolder` — markdown 文件的写入目录，默认 `interview`
- `autoOpenBrowser` — 在交互式运行期间在默认浏览器中打开 localhost UI，默认 `true`（在测试和 CI 中自动禁用）
- `port` — 面试服务器的端口，`0-65535`，默认 `0`（每会话模式下由 OS 分配）。设置固定端口以启用仪表盘模式。注意：在大多数系统上，端口 1-1023 需要提升的权限。
- `dashboard` — 在默认端口（`43211`）上启用仪表盘模式，默认 `false`。将 `port` 设置为大于 `0` 的值也会启用仪表盘模式。如果两者都设置，`port` 优先。

### 模式选择

| `port` | `dashboard` | 模式 |
|--------|-------------|------|
| `0`（默认） | `false`（默认） | 每会话 — 每个进程运行自己的服务器 |
| `0` | `true` | 仪表盘在默认端口 43211 上 |
| `> 0` | 任意 | 仪表盘在指定端口上 |

## 远程访问

面试 UI 绑定到 `127.0.0.1`。要从远程机器访问：

### Tailscale Serve

```text
tailscale serve --bg --https=443 http://127.0.0.1:<port>
```

### Cloudflare Tunnel

```text
cloudflared tunnel --url http://127.0.0.1:<port>
```

### SSH 隧道

```text
ssh -L <port>:127.0.0.1:<port> your-server
```

## 好的用例

- 功能规划
- 实现前的需求澄清
- 将粗略想法转化为代理可以构建的规范
- 在迭代过程中在仓库中保留轻量级产品简报

## 当前限制

- 仅 localhost UI
- 浏览器更新使用轮询，而非实时推送
- 运行时面试状态在内存中；markdown 文件是持久化产物
- 流程依赖于助手返回有效的 `<interview_state>` 块
- 仪表盘模式的答案交付有数秒延迟（会话轮询仪表盘）

## 相关

- [README.md](../README.md)
- [tools.md](tools-cn.md)
- [configuration.md](configuration-cn.md)
