> 本文由 Claude Code 自动翻译生成

# 桌面伴侣应用

桌面伴侣应用提供一个浮动状态覆盖层，显示正在运行和活动的代理。

## 如何在配置中启用

你可以通过在设置配置文件（`~/.config/opencode/oh-my-opencode-slim.json` 或 `.opencode/oh-my-opencode-slim.json`）中添加 `companion` 部分来启用伴侣：

```jsonc
{
  "companion": {
    "enabled": true,
    "binaryPath": "/path/to/oh-my-opencode-slim-companion",
    "position": "bottom-right",
    "size": "medium",
    "gifPack": "default",
    "loopStyle": "classic",
    "speed": 1,
    "debug": false
  }
}
```

### 支持的值

- **`companion.position`**：
  - `bottom-right`（默认）
  - `bottom-left`
  - `top-right`
  - `top-left`

- **`companion.size`**：
  - `small`（80px）
  - `medium`（120px）（默认）
  - `large`（160px）

- **`companion.gifPack`**：
  - `default`（默认）— 从 `companion/VIDEOS/` 中的 MP4 源生成的捆绑伴侣动画集。

- **`companion.loopStyle`**：
  - `classic`（默认）— 正向播放，循环回到第一帧。
  - `smooth` — 乒乓式播放，在末尾反向播放以获得更平滑的过渡。

- **`companion.speed`**：可选的动画播放速度倍数，范围从 `0.25` 到 `4`。默认值为 `1`。大于 `1` 的值播放更快；小于 `1` 的值播放更慢。

- **`companion.debug`**：设置为 `true` 可在排查窗口/会话行为时启用详细的本地伴侣调试日志。日志写入 `$XDG_DATA_HOME/opencode/log/` 或 `~/.local/share/opencode/log/`。

- **`companion.binaryPath`**：可选的自定义伴侣二进制文件路径。设置后，运行时会启动此二进制文件而不是默认安装路径。自定义二进制文件由用户管理，不会被自动伴侣更新替换。

### 记住的窗口位置

你可以将伴侣窗口拖到自定义位置。伴侣会记住每个项目最后拖动的位置，并在下次打开该项目时恢复。如果项目未保存自定义位置，则使用配置的 `companion.position` 角落。

保存的位置会被限制在当前屏幕内，以便在显示器或分辨率更改后伴侣仍保持可见。

---

## 安装程序标志

在交互式安装过程中，安装程序会询问是否下载并启用本地伴侣二进制文件。提示默认值为 `yes`，因此按 Enter 即可安装。

在 niri 上，提示现在正常安装（因为本地伴侣已修复）。

伴侣安装是尽力而为的。如果无法下载或安装二进制文件，安装程序会打印警告并继续安装核心插件，而不启用伴侣。

对于自动化安装，传递 `--companion=yes` 以跳过提示直接安装：

```bash
bunx oh-my-opencode-slim install --companion=yes
```

传递 `--companion=no` 以跳过本地二进制文件并省略配置块。

## niri 支持状态

本地 `companion-v0.1.3` 二进制文件可在 niri 上工作，并暴露稳定的 Wayland app-id/title：`oh-my-opencode-slim-companion`。

希望 Companion 像覆盖层一样行为的 niri 用户应在其 niri 配置中添加窗口规则，例如：

```kdl
window-rule {
    match app-id=r"^oh-my-opencode-slim-companion$"
    match title=r"^oh-my-opencode-slim-companion$"
    open-floating true
    open-focused false
    default-floating-position x=16 y=16 relative-to="bottom-right"
}
```

该规则是可选的，但如果没有 `open-floating true`，niri 可能会像其他常规的 xdg-toplevel 窗口一样平铺 Companion。如果你偏好不同的位置，调整 `x`/`y` 间距或 `relative-to` 角落。

运行诊断：

```bash
oh-my-opencode-slim doctor
```

---

## 预期的二进制文件安装路径

运行时会在此路径查找伴侣二进制文件：

```text
$XDG_DATA_HOME/opencode/storage/oh-my-opencode-slim/bin/oh-my-opencode-slim-companion
```

如果 `XDG_DATA_HOME` 未设置，则解析为：

```text
~/.local/share/opencode/storage/oh-my-opencode-slim/bin/oh-my-opencode-slim-companion
```

如果二进制文件不在此目录中，设置 `companion.binaryPath` 为你希望插件运行时启动的二进制文件路径。

当 Companion 启用并使用默认安装路径时，插件会保持本地二进制文件与已安装插件包捆绑的伴侣版本对齐。更新程序会在二进制文件旁写入安装元数据，以便将来的启动可以跳过不必要的下载。现有的早于元数据的 `companion-v0.1.2` 安装会在原地迁移，无需重新下载。

启动检查在 Companion 生成之前运行，但使用较短的超时时间，以便 OpenCode 启动不会被慢速网络阻塞。插件自动更新也会在新包安装后尝试更新 Companion 二进制文件。如果下载失败，插件更新仍然成功，Companion 更新会在下次 OpenCode 重启时重试。更新程序使用锁来防止并发的 OpenCode 进程替换同一二进制文件，并且来自崩溃更新的过期锁会被自动清理。

自动本地更新仅使用打包的伴侣清单中列出的发布存档，并且每个存档必须有匹配的 SHA256 校验和。使用 `companion.binaryPath` 配置的自定义二进制文件永远不会被覆盖。

---

## V2 发布策略

对于桌面伴侣应用，发布工作流遵循 V2 分发计划：

1. **GitHub Release 资产**：伴侣二进制文件上传到 `companion-v0.1.3` GitHub release。
2. **独立的伴侣版本控制**：伴侣使用自己的版本，以便插件可以在不每次重新构建本地二进制文件的情况下发布测试版更新。
3. **OS/架构检测**：`--companion=yes` 为当前目标选择合适的存档。
4. **清单 + 校验和**：插件附带 `src/companion/companion-manifest.json`，其中列出了伴侣版本和每个支持的存档的 SHA256 校验和。
5. **无需 R2**：GitHub Releases 是事实来源。如果下载量成为问题，可以稍后添加 R2 作为镜像。

当前发布资产命名如下：

```text
oh-my-opencode-slim-companion-v0.1.3-aarch64-apple-darwin.tar.gz
oh-my-opencode-slim-companion-v0.1.3-x86_64-apple-darwin.tar.gz
oh-my-opencode-slim-companion-v0.1.3-x86_64-unknown-linux-gnu.tar.gz
oh-my-opencode-slim-companion-v0.1.3-aarch64-unknown-linux-gnu.tar.gz
oh-my-opencode-slim-companion-v0.1.3-x86_64-pc-windows-msvc.zip
```

支持的安装目标：

- macOS arm64：`aarch64-apple-darwin`
- macOS x64：`x86_64-apple-darwin`
- Linux x64：`x86_64-unknown-linux-gnu`
- Linux arm64：`aarch64-unknown-linux-gnu`
- Windows x64：`x86_64-pc-windows-msvc`

## 维护者发布流程

Companion 二进制文件**并非**在每个插件测试版上都构建。该工作流仅支持手动触发，以便 GitHub Runner 使用量保持在维护者控制之下。

仅在 Rust companion 发生更改或插件期望的状态协议发生更改时运行 companion 发布。

### 1. 选择 companion 版本

第一个 companion 发布版本：

```text
0.1.2
```

对应的 GitHub release 标签：

```text
companion-v0.1.3
```

安装程序当前从该标签下载。

### 2. 手动触发选定的目标构建

仅构建你想要付费的目标。如果你正在测试发布路径，从当前平台开始：

```bash
gh workflow run companion-release.yml \
  -f version=0.1.3 \
  -f targets=macos-arm64
```

通过传递逗号分隔列表构建多个目标：

```bash
gh workflow run companion-release.yml \
  -f version=0.1.3 \
  -f targets=macos-arm64,macos-x64,linux-x64,linux-arm64,windows-x64
```

支持的工作流目标名称：

```text
macos-arm64
macos-x64
linux-x64
linux-arm64
windows-x64
```

工作流创建或更新 `companion-v<version>` release 并上传选定的存档。

### 3. 验证发布资产

工作流完成后：

```bash
gh release view companion-v0.1.3
```

确认发布包含你构建的目标安装程序所期望的存档名称。然后使用新版本、标签和每个资产的 SHA256 摘要更新 `src/companion/companion-manifest.json`。GitHub release 资产元数据包含 `digest: sha256:<哈希>`，可以在复制到清单时省略 `sha256:` 前缀。

运行时更新程序在 `src/companion/updater.ts` 中有匹配的清单常量；测试会断言 JSON 清单和运行时常量保持同步。

### 4. 使用插件安装程序安装

一旦发布资产存在，用户可以运行：

```bash
bunx oh-my-opencode-slim@beta install --companion=yes
```

安装程序检测用户的 OS/架构，从 `companion-v0.1.3` 下载匹配的存档，安装到运行时二进制路径，并写入 companion 配置块。如果 companion 安装失败，核心插件安装会继续而不启用 Companion。

### 成本控制

- 工作流仅使用 `workflow_dispatch`。它永远不会在 push、PR 或 tag 上运行。
- 测试时仅构建单个目标。
- 在多个插件测试版之间复用同一个 companion release。
- 仅当你准备好支持这些用户时，再添加更多目标。
