> 本文由 Claude Code 自动翻译生成

# 安装指南

oh-my-opencode-slim 的完整安装说明。

## 目录

- [给人类用户](#给人类用户)
- [给 LLM 代理](#给-llm-代理)
- [故障排除](#故障排除)
- [卸载](#卸载)

---

## 给人类用户

### 快速安装

运行交互式安装程序：

```bash
bunx oh-my-opencode-slim@latest install
```

或者使用非交互模式：

```bash
bunx oh-my-opencode-slim@latest install --no-tui --skills=yes --background-subagents=yes
```

### 配置选项

安装程序支持以下选项：

| 选项 | 描述 |
|--------|-------------|
| `--skills=yes|no` | 安装捆绑技能（默认：yes） |
| `--preset=<name>` | 活动生成的配置预设：`openai` 或 `opencode-go`（默认：`openai`） |
| `--background-subagents=ask\|yes\|no` | 配置必需的后台子代理环境导出（默认 `ask`；提示默认为 yes） |
| `--background-subagents-target=<path>` | 将后台子代理导出写入特定的 shell/profile 文件 |
| `--no-tui` | 非交互模式 |
| `--dry-run` | 模拟安装，不写入文件 |
| `--reset` | 强制覆盖现有配置 |

### 后台子代理环境设置

后台编排是默认工作流。它依赖于 OpenCode 的原生后台子代理，通过以下环境变量启用：

```bash
OPENCODE_EXPERIMENTAL_BACKGROUND_SUBAGENTS=true
```

安装程序在将该导出添加到 shell 启动文件之前会询问。提示默认为 `yes`，因为 V2 的默认编排依赖于此。

```bash
bunx oh-my-opencode-slim@latest install
```

对于非交互式设置，显式传递选项：

```bash
bunx oh-my-opencode-slim@latest install --no-tui --background-subagents=yes
```

安装程序更新 shell 启动文件后，在启动 OpenCode 之前重启终端或 source 该文件。示例：

```bash
source ~/.zshrc
# 或
source ~/.bashrc
```

如需一次性手动启动而不重启终端：

```bash
OPENCODE_EXPERIMENTAL_BACKGROUND_SUBAGENTS=true opencode
```

### 非破坏性行为

默认情况下，安装程序是非破坏性的。如果 `oh-my-opencode-slim.json` 配置文件已存在，安装程序将**不会**覆盖它。相反，它会显示一条消息：

```
[i] 配置已存在于 ~/.config/opencode/oh-my-opencode-slim.json。使用 --reset 覆盖。
```

要强制覆盖现有配置，请使用 `--reset` 标志：

```bash
bunx oh-my-opencode-slim@latest install --reset
```

**注意：** 使用 `--reset` 时，安装程序会在覆盖前创建 `.bak` 备份文件，因此你之前的配置会被保留。

### 安装之后

安装程序会生成 OpenAI 和 OpenCode Go 两个预设，默认激活 OpenAI（使用变体感知的 `gpt-5.5` 和 `gpt-5.4-mini` 模型，包括 Orchestrator 的 `gpt-5.5 (medium)`、Oracle 的 `gpt-5.5 (high)`、Fixer 的 `gpt-5.5 (low)` 以及其他专家的 `gpt-5.4-mini` 变体）。要在安装时激活 OpenCode Go，运行 `bunx oh-my-opencode-slim@latest install --preset=opencode-go`。该预设为 Orchestrator 使用 GLM-5.1，因此安装程序还会启用 Observer 并使用 `opencode-go/kimi-k2.6` 进行视觉分析。要稍后切换提供商或构建混合设置，请使用**[配置参考](configuration-cn.md)**获取完整的选项参考和预设文档以获取可复制的示例。

当自动更新成功安装更新的包版本时，它还会将该更新包中的新捆绑技能复制到你的 OpenCode 技能目录（如果缺少的话）。这只是增量添加：现有技能文件夹会被跳过，技能永远不会被自动删除。自动更新后重启 OpenCode 以加载更新后的插件和新复制的技能。

然后：

```bash
opencode auth login
# 选择你的提供商并完成 OAuth 流程
```

```bash
opencode models --refresh
```

打开生成在 `~/.config/opencode/oh-my-opencode-slim.json` 的配置文件，并根据需要调整模型。

然后运行 OpenCode 并验证代理：

```text
ping all agents
```

> **💡 提示：模型完全可定制。** 安装程序设置了合理的默认值，但你可以将*任何*模型分配给*任何*代理。编辑 `~/.config/opencode/oh-my-opencode-slim.json`（或带注释支持的 `.jsonc`）以覆盖模型、调整推理努力程度或完全禁用代理。

### 替代方案：让任意编程代理来安装

将此粘贴到 Claude Code、AmpCode、Cursor 或任何编程代理中：

```
按照以下说明进行安装和配置：
https://raw.githubusercontent.com/alvinunreal/oh-my-opencode-slim/refs/heads/master/README.md
```

---

## 给 LLM 代理

如果你是一个帮助设置 oh-my-opencode-slim 的 LLM 代理，请按以下步骤操作。

### 步骤 1：检查 OpenCode 安装

```bash
opencode --version
```

如果未安装，先引导用户访问 https://opencode.ai/docs。

### 步骤 2：运行安装程序

安装程序会生成 OpenAI 和 OpenCode Go 预设，默认激活 OpenAI：

```bash
bunx oh-my-opencode-slim@latest install --no-tui --skills=yes
```

**示例：**
```bash
# 交互式安装
bunx oh-my-opencode-slim@latest install

# 非交互式安装，带捆绑技能
bunx oh-my-opencode-slim@latest install --no-tui --skills=yes --background-subagents=yes

# 使生成的 OpenCode Go 预设激活
bunx oh-my-opencode-slim@latest install --preset=opencode-go

# 非交互式安装，不带技能
bunx oh-my-opencode-slim@latest install --no-tui --skills=no

# 强制覆盖现有配置
bunx oh-my-opencode-slim@latest install --reset
```

安装程序会自动：
- 将插件添加到 `$OPENCODE_CONFIG_DIR`（如果设置了）下的 `opencode.json` 或 `opencode.jsonc` 中，否则添加到 `~/.config/opencode`
- 禁用默认的 OpenCode 代理
- 当没有显式的 `lsp` 设置时，启用 OpenCode LSP 集成
- 在获批时配置 `OPENCODE_EXPERIMENTAL_BACKGROUND_SUBAGENTS=true`
- 在 `oh-my-opencode-slim.json`（或 `.jsonc`）所在的 OpenCode 配置目录中生成代理模型映射

### 步骤 3：认证提供商

让用户运行以下命令。不要自己运行，它需要用户交互。

```bash
opencode auth login
# 选择你的提供商并完成 OAuth 流程
```

### 步骤 4：验证安装

请用户：

1. 认证：`opencode auth login`
2. 刷新模型：`opencode models --refresh`
3. 重启终端或 source 安装程序更新的 shell 文件（`source ~/.zshrc` 或 `source ~/.bashrc`），然后启动 OpenCode：`opencode`
   - 一次性替代方案：`OPENCODE_EXPERIMENTAL_BACKGROUND_SUBAGENTS=true opencode`
4. 运行：`ping all agents`

确认所有代理都成功响应。

**给用户的关键建议：**
- 他们可以通过编辑 `~/.config/opencode/oh-my-opencode-slim.json`（或 `.jsonc`）轻松地为**不同的代理分配不同的模型**。
- 如果他们想稍后添加不同的提供商（OpenCode Go、Kimi、GitHub Copilot、ZAI），可以手动更新此文件。参见**[配置参考](configuration-cn.md)**和预设文档中的示例。
- 阅读生成的 `~/.config/opencode/oh-my-opencode-slim.json`（或 `.jsonc`）文件以了解当前配置。

---

## 故障排除

### 安装程序失败

检查预期的配置格式：
```bash
bunx oh-my-opencode-slim@latest install --help
```

然后手动创建配置文件：
- `~/.config/opencode/oh-my-opencode-slim.json`（或 `.jsonc`）

### 配置已存在

如果安装程序报告配置已存在，你有两个选项：

1. **保留现有配置**：安装程序将跳过配置步骤并继续其他操作（如添加插件或安装技能）。

2. **重置配置**：使用 `--reset` 覆盖：
   ```bash
   bunx oh-my-opencode-slim@latest install --reset
   ```
   将自动创建 `.bak` 备份文件。

### 代理无响应

1. 检查你的认证状态：
   ```bash
   opencode auth status
   ```

2. 从项目根目录验证你的配置文件存在且有效：
   ```bash
   bunx oh-my-opencode-slim@latest doctor
   ```

3. 检查你的提供商是否在 `~/.config/opencode/opencode.json` 中配置

### 缺少后台任务工具

如果后台任务从不返回任务 ID，或者委托行为像阻塞的前端调用：

1. 确认 OpenCode 是使用环境变量启动的：
   ```bash
   env | grep OPENCODE_EXPERIMENTAL_BACKGROUND_SUBAGENTS
   ```
   应显示 `OPENCODE_EXPERIMENTAL_BACKGROUND_SUBAGENTS=true`。

   同时使用包含原生后台子代理的 OpenCode 版本；如果缺少后台任务，运行 `opencode --version` 并更新 OpenCode。

2. 重启终端或 source 安装程序更新的 shell 文件，然后重新启动 OpenCode。只有在该环境激活后，普通的 `opencode` 才足够。

3. 对于快速手动测试，使用一次性导出启动 OpenCode：
   ```bash
   OPENCODE_EXPERIMENTAL_BACKGROUND_SUBAGENTS=true opencode
   ```

4. 如果 shell 设置缺失，重新运行安装程序：
   ```bash
   bunx oh-my-opencode-slim@latest install
   ```

### 认证问题

如果提供商无法工作：

1. 检查你的认证状态：
   ```bash
   opencode auth status
   ```

2. 如果需要，重新认证：
   ```bash
   opencode auth login
   ```

3. 验证你的配置文件中有正确的提供商配置：
   ```bash
   cat ~/.config/opencode/oh-my-opencode-slim.json
   ```

### 编辑器验证

为你的配置添加 `$schema` 引用，以获得自动补全和内联验证：

```jsonc
{
  "$schema": "https://unpkg.com/oh-my-opencode-slim@latest/oh-my-opencode-slim.schema.json",
  // 你的配置...
}
```

适用于 VS Code、Neovim（使用 `jsonls`）以及任何支持 JSON Schema 的编辑器。立即捕获拼写错误和错误的嵌套。

### Tmux 集成无法工作

确保你使用 `--port` 标志运行 OpenCode，并且端口与你的 `OPENCODE_PORT` 环境变量匹配：

```bash
tmux
export OPENCODE_PORT=4096
opencode --port 4096
```

更多详情请参阅[多路复用器集成指南](multiplexer-integration-cn.md)。

---

## 卸载

1. **从 OpenCode 配置中移除插件**：

   编辑 `~/.config/opencode/opencode.json` 并从 `plugin` 数组中删除 `"oh-my-opencode-slim"`。

2. **删除配置文件（可选）**：
   ```bash
   rm -f ~/.config/opencode/oh-my-opencode-slim.json
   rm -f ~/.config/opencode/oh-my-opencode-slim.json.bak
   ```

3. **删除技能（可选）**：
   ```bash
   rm -rf ~/.config/opencode/skills/simplify
   rm -rf ~/.config/opencode/skills/codemap
   rm -rf ~/.config/opencode/skills/clonedeps
   rm -rf ~/.config/opencode/skills/deepwork
   rm -rf ~/.config/opencode/skills/reflect
   rm -rf ~/.config/opencode/skills/worktrees
   rm -rf ~/.config/opencode/skills/oh-my-opencode-slim
   ```
