> 本文由 Claude Code 自动翻译生成

# 配置参考

oh-my-opencode-slim 中所有配置文件和选项的完整参考。关于仓库特定配置、自定义代理和提示目录查找，请参阅[项目本地定制指南](project-local-customization-cn.md)。

---

## 配置文件

| 文件 | 用途 |
|------|------|
| `~/.config/opencode/opencode.json` | OpenCode 核心设置（插件注册、提供商） |
| `~/.config/opencode/oh-my-opencode-slim.json` | 插件设置 — 代理、多路复用器、MCP、委员会 |
| `~/.config/opencode/oh-my-opencode-slim.jsonc` | 同上，但使用 JSONC（注释 + 尾随逗号）。如果两者都存在，优先于 `.json` |
| `.opencode/oh-my-opencode-slim.json` | 项目本地覆盖（可选，优先级高于用户配置） |

> **💡 推荐 JSONC：** 使用 `.jsonc` 扩展名添加注释和尾随逗号。如果 `.jsonc` 和 `.json` 同时存在，`.jsonc` 优先。

设置 `OPENCODE_CONFIG_DIR` 以使用自定义用户配置目录，而不是 `~/.config/opencode`；安装和运行时配置发现都会遵循此设置。

设置 `OH_MY_OPENCODE_SLIM_DISABLE` 为 `1`、`true`、`yes` 或 `on`，可使 oh-my-opencode-slim 在启动时返回而不注册代理、工具、MCP、钩子、Companion 或 TUI 侧边栏。这是一个临时逃生出口：

```bash
OH_MY_OPENCODE_SLIM_DISABLE=1 opencode
```

如果 OmO-slim 检测到当前项目存在无效的插件配置，TUI 侧边栏会显示警告。在项目根目录运行 `oh-my-opencode-slim doctor` 获取完整诊断信息。

---

## 提示覆盖

自定义代理提示而无需修改源代码。在 `~/.config/opencode/oh-my-opencode-slim/` 中创建 markdown 文件：

| 文件 | 效果 |
|------|------|
| `{agent}.md` | 完全替换代理的默认提示 |
| `{agent}_append.md` | 在默认提示后附加自定义指令 |

当预设激活时，插件在回退到根目录之前会先检查预设目录。全局用户提示目录和项目本地提示目录都会被搜索。有关完整的查找优先级顺序，请参阅[项目本地定制](project-local-customization-cn.md)。

**示例目录结构：**

```
~/.config/opencode/oh-my-opencode-slim/
  ├── best/
  │   ├── orchestrator.md        # 预设特定覆盖（预设=best 时使用）
  │   └── explorer_append.md
  ├── orchestrator.md            # 回退覆盖
  ├── orchestrator_append.md
  ├── explorer.md
  └── ...
```

`{agent}.md` 和 `{agent}_append.md` 可以共存 — 先应用完整替换，然后附加。如果两者都不存在，则使用内置默认提示。

---

## JSONC 格式

所有配置文件都支持 **JSONC**（带注释的 JSON）：

- 单行注释（`//`）
- 多行注释（`/* */`）
- 数组和对象中的尾随逗号

**示例：**

```jsonc
{
  // 活动预设
  "preset": "openai",

  /* 代理模型映射 */
  "presets": {
    "openai": {
      "oracle": { "model": "openai/gpt-5.5" },
      "explorer": { "model": "openai/gpt-5.4-mini" },
    },
  },

  "multiplexer": {
    "type": "tmux",
    "layout": "main-vertical",
  },
}
```

---

## 完整选项参考

| 选项 | 类型 | 默认值 | 描述 |
|--------|------|---------|-------------|
| `preset` | string | — | 活动预设名称（例如 `"openai"`、`"best"`） |

### 运行时预设切换

预设也可以在运行时无需重启即可切换，使用 `/preset` 命令。详情请参阅[预设切换](preset-switching-cn.md)。

| `presets` | object | — | 命名预设配置 |
|-----------|--------|---|-------------|
| `presets.<name>.<agent>.model` | string | — | 模型 ID，格式为 `provider/model` |
| `presets.<name>.<agent>.temperature` | number | — | 温度（0–2） |
| `presets.<name>.<agent>.variant` | string | — | 推理努力程度：`"low"`、`"medium"`、`"high"` |
| `presets.<name>.<agent>.displayName` | string | — | 自定义面向用户的代理别名（例如 `oracle` 的 `"advisor"`） |
| `presets.<name>.<agent>.skills` | string[] | — | 代理可以使用的技能（`"*"`、`"!item"`、显式列表） |
| `presets.<name>.<agent>.mcps` | string[] | — | 代理可以使用的 MCP（`"*"`、`"!item"`、显式列表） |
| `presets.<name>.<agent>.options` | object | — | 传递给 AI SDK 的提供商特定模型选项（例如 `textVerbosity`、`thinking` 预算） |
| `agents.<customAgent>.model` | string\|array | — | 从未知 `agents` 键推断的自定义代理必需 |
| `agents.<customAgent>.prompt` | string | — | 自定义代理的完整执行提示 |
| `agents.<customAgent>.orchestratorPrompt` | string | — | 注入编排器提示的确切 `@agent` 块；必须以 `@<agent-name>` 开头 |
| `agents.<agent>.displayName` | string | — | 活动配置中代理的自定义面向用户别名 |
| `acpAgents.<name>.command` | string | — | 外部 ACP 兼容代理的命令；创建一个名为 `<name>` 的包装子代理 |
| `acpAgents.<name>.args` | string[] | `[]` | ACP 代理命令的参数 |
| `acpAgents.<name>.env` | object | `{}` | ACP 子进程的额外环境变量 |
| `acpAgents.<name>.cwd` | string | 会话目录 | 此 ACP 子进程的工作目录覆盖；协议路径应为绝对路径 |
| `acpAgents.<name>.description` | string | — | 向 OpenCode 显示并注入编排器路由提示的描述 |
| `acpAgents.<name>.prompt` | string | 自动生成的包装提示 | 轻量级包装子代理的可选完整提示 |
| `acpAgents.<name>.orchestratorPrompt` | string | 自动生成的路由块 | 注入编排器提示的可选确切路由块 |
| `acpAgents.<name>.wrapperModel` | string | fixer 默认值 | 调用 `acp_run` 的包装子代理使用的廉价 OpenCode 模型 |
| `acpAgents.<name>.permissionMode` | string | `ask` | ACP 权限请求的处理方式：`ask`、`allow` 或 `reject` |
| `acpAgents.<name>.timeoutMs` | integer | `0` | 单次 ACP 运行的超时时间（毫秒）。`0` 表示禁用超时，外部代理可以无限运行。有限值最大为 `2147483647`ms（约 24.8 天） |
| `disabled_agents` | string[] | `["observer"]` | 全局禁用的代理名称。设置为 `[]` 可启用 Observer；这是全局设置，不是按预设的 |
| `autoUpdate` | boolean | `true` | 在后台自动安装插件更新；设置为 `false` 则仅为通知模式 |
| `multiplexer.type` | string | `"none"` | 多路复用器模式：`auto`、`tmux`、`zellij`、`herdr` 或 `none` |
| `multiplexer.layout` | string | `"main-vertical"` | 布局预设：`main-vertical`、`main-horizontal`、`tiled`、`even-horizontal`、`even-vertical`。Tmux 使用完整布局；Zellij 和 Herdr 将 `main-vertical` 映射为右侧，`main-horizontal` 映射为下方 |
| `multiplexer.main_pane_size` | number | `60` | tmux 主布局的主窗格大小百分比（20–80）；Zellij 和 Herdr 忽略此设置 |
| `multiplexer.zellij_pane_mode` | string | `"agent-tab"` | Zellij 窗格放置方式：`agent-tab` 创建/重用专用的 `opencode-agents` 标签页；`current-tab` 在包含父 OpenCode 窗格的标签页中打开子代理窗格，如果无法解析父窗格则回退到活动标签页 |
| `tmux.enabled` | boolean | `false` | 旧版别名，等同于 `multiplexer.type = "tmux"` |
| `tmux.layout` | string | `"main-vertical"` | 旧版别名，等同于 `multiplexer.layout` |
| `tmux.main_pane_size` | number | `60` | 旧版别名，等同于 `multiplexer.main_pane_size` |
| `backgroundJobs.maxSessionsPerAgent` | integer | `2` | 当前编排器会话中每种专家类型最多可完成的/已协调的可重用子会话数（1–10）。参见[会话管理](session-management-cn.md) |
| `backgroundJobs.readContextMinLines` | integer | `10` | 文件行数达到此最小值后，才会出现在可重用的后台作业上下文中（0–1000） |
| `backgroundJobs.readContextMaxFiles` | integer | `8` | 每个可重用的子会话中显示的最大最近读取上下文文件数（0–50） |
| `disabled_mcps` | string[] | `[]` | 全局禁用的 MCP 服务器 ID |
| `fallback.enabled` | boolean | `true` | 在超时/错误时启用模型故障转移 |
| `fallback.timeoutMs` | number | `15000` | 放弃并尝试下一个模型之前的等待时间 |
| `fallback.retryDelayMs` | number | `500` | 重试尝试之间的延迟 |
| `fallback.retry_on_empty` | boolean | `true` | 将静默的空提供商响应（0 tokens）视为失败并重试。设置为 `false` 以接受空响应 |
| `council.presets` | object | — | **使用 council 时必需。** 命名的议员预设 |
| `council.presets.<name>.<councillor>.model` | string | — | 议员模型 |
| `council.presets.<name>.<councillor>.variant` | string | — | 议员变体 |
| `council.presets.<name>.<councillor>.prompt` | string | — | 议员的可选角色指导 |
| `council.default_preset` | string | `"default"` | 未指定时的默认预设 |
| `council.timeout` | number | `180000` | 每个议员的超时时间（毫秒） |
| `council.councillor_execution_mode` | string | `"parallel"` | `parallel` 并发运行所有议员；`serial` 逐个运行 |
| `council.councillor_retries` | number | `3` | 每个议员在空提供商响应时的最大重试次数（0–5） |
| `interview.maxQuestions` | integer | `2` | 每轮面试的最大问题数（1–10） |
| `interview.outputFolder` | string | `"interview"` | 面试 markdown 文件的写入目录（相对于项目根目录） |
| `interview.autoOpenBrowser` | boolean | `true` | 在交互式运行期间自动在默认浏览器中打开面试 UI；在测试和 CI 中自动禁用 |
| `interview.port` | integer | `0` | 面试服务器端口（0–65535）。`0` = OS 分配的随机端口（每会话模式）。任何大于 0 的值启用[仪表盘模式](interview-cn.md#仪表盘模式) |
| `interview.dashboard` | boolean | `false` | 在默认端口（43211）上启用[仪表盘模式](interview-cn.md#仪表盘模式)。设置 `port` > 0 也会启用仪表盘模式。如果两者都设置，`port` 优先 |
| `companion.enabled` | boolean | `false` | 启用/禁用浮动窗口 Rust Companion |
| `companion.binaryPath` | string | — | 可选的自定义伴侣二进制文件路径，将启动此文件而不是默认安装路径 |
| `companion.position` | string | `"bottom-right"` | 伴侣窗口的初始角落位置：`bottom-right`、`bottom-left`、`top-right` 或 `top-left` |
| `companion.size` | string | `"medium"` | 伴侣窗口的默认大小预设：`small`（80px）、`medium`（120px）或 `large`（160px） |

> **niri 说明：** `companion-v0.1.3` 包含修复后的本地伴侣版本。
> 要使其作为右下角覆盖层打开，添加匹配其稳定 `app-id`/title（`oh-my-opencode-slim-companion`）的 niri 规则，例如：
>
> ```kdl
> window-rule {
>     match app-id=r"^oh-my-opencode-slim-companion$"
>     match title=r"^oh-my-opencode-slim-companion$"
>     open-floating true
>     open-focused false
>     default-floating-position x=16 y=16 relative-to="bottom-right"
> }
> ```

### ACP 连接的代理

使用 `acpAgents` 将外部 Agent Client Protocol 服务器暴露为可选的 OpenCode 子代理。插件为每个条目创建一个轻量级包装代理。包装器调用内置的 `acp_run` 工具，该工具启动 ACP 进程、创建会话、发送任务并返回流式结果。`command` 仅为可执行文件；将标志和子命令放在 `args` 中。

请参阅 **[ACP 代理](acp-agents-cn.md)** 获取专门的设置指南、身份验证说明和故障排除。

```jsonc
{
  "acpAgents": {
    "claude-research": {
      "command": "claude-code-acp",
      "args": [],
      "description": "用于深度研究的 Claude Code 订阅代理",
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

重启后，编排器可以委托给 `@claude-research` 或 `@gemini-acp`。使用匹配 `^[a-z][a-z0-9_-]*$` 的安全名称；名称不能与内置或自定义代理冲突。`permissionMode` 控制 ACP 权限请求，但插件在启动配置的子进程之前仍会询问。

### Council 配置说明

- **Council 代理模型** 像其他代理一样配置，例如在 `presets.<name>.council.model` 中。
- **议员模型** 在 `council.presets.<name>.<councillor>.model` 下单独配置。
- 已弃用的 `council.master*` 字段仅为旧版兼容性别名；不要在新配置中使用。

### 手动更新模式

如果希望只接收更新通知而不自动运行 `bun install`，请将 `autoUpdate` 设置为 `false`。

```jsonc
{
  "autoUpdate": false
}
```

将 `autoUpdate` 设置为 `false` 后，将变为仅通知模式：你会看到新版本可用，但插件不会自动安装。

自动更新不会跨越主版本。例如，1.x 安装可以自动更新到更新的 1.x 版本，但不会自动安装 2.x。当有更新的主版本可用时，插件会显示迁移命令。

> `opencode.json` 中固定的插件条目（例如 `"oh-my-opencode-slim@1.0.1"`）是真正的版本锁定。无论 `autoUpdate` 如何设置，这些条目都会保持固定。

### 后台任务管理

后台任务管理默认启用，无需出现在初始配置中。仅当你想要调整可重用的已完成/已协调的子代理会话数量或显示的读取上下文量时，才添加 `backgroundJobs`。请参阅[会话管理](session-management-cn.md)了解概念、默认值和示例。

### 代理显示名称

使用 `displayName` 为代理提供面向用户的别名，同时保持内部代理名称不变。

```jsonc
{
  "agents": {
    "oracle": {
      "displayName": "advisor"
    },
    "explorer": {
      "displayName": "researcher"
    }
  }
}
```

使用此配置，用户可以引用 `@advisor` 和 `@researcher`，而插件内部仍将它们路由到 `oracle` 和 `explorer`。

说明：

- `displayName` 在顶层 `agents` 覆盖和 `presets` 内部均可使用
- `@` 前缀和周围空白会自动规范化
- 显示名称必须唯一
- 显示名称不能与内部代理名称（如 `oracle` 或 `explorer`）冲突

### 自定义代理

`agents` 下的未知键被视为自定义子代理。自定义代理需要自己的 `model`、一个常规 `prompt`，以及可选的 `orchestratorPrompt`，用于告知编排器何时委托给它。

```jsonc
{
  "agents": {
    "janitor": {
      "model": "github-copilot/gpt-5.5",
      "prompt": "You are Janitor. Audit codebase entropy, dead code, docs drift, naming inconsistencies, and unnecessary complexity. Prefer analysis and plans over direct edits.",
      "orchestratorPrompt": "@janitor\n- Role: Maintenance specialist for codebase cleanup and entropy reduction\n- **Delegate when:** after large refactors • cleanup/technical-debt review • dead code or docs drift is suspected\n- **Don't delegate when:** feature implementation • urgent debugging • UI/UX work"
    }
  }
}
```

说明：

- 自定义代理名称必须是安全的标识符，如 `janitor` 或 `security-reviewer`
- 没有 `model` 的自定义代理会被跳过并显示警告
- 禁用的自定义代理不会被注册或注入到编排器提示中

### 桌面伴侣应用

桌面伴侣应用提供一个可视化状态覆盖层，显示正在运行和活动的代理。有关快速安装说明、二进制路径、配置默认值和发布信息，请参阅完整的**[桌面伴侣指南](companion-cn.md)**。

安装后，在你的 `oh-my-opencode-slim` 设置中配置它：

```jsonc
{
  "companion": {
    "enabled": true,
    "position": "bottom-right", // 可选：bottom-right, bottom-left, top-right, top-left
    "size": "medium"            // 可选：small, medium, large
  }
}
```
