> 本文由 Claude Code 自动翻译生成

# 发布流程

本项目有两个相关的发布轨道：

- **插件发布**：来自 `package.json` 的 npm 包版本，标记为 `v<version>` 并发布到 npm。
- **Companion 发布**：本地桌面二进制文件，标记为 `companion-v<version>` 并作为 GitHub Release 资产上传。

Companion 使用独立的版本控制，以便插件可以在不每次重新构建本地二进制文件的情况下发布补丁。

## 1. 检查发布差异

在编写发布说明之前，检查上一个插件标签和新插件标签或发布分支状态之间的实际变更。

```bash
git log --oneline --decorate v2.0.0..HEAD
git diff --stat v2.0.0..HEAD
git diff --name-only v2.0.0..HEAD
```

使用该差异来编写 GitHub release 正文。不要依赖记忆。

推荐的发布说明部分：

- 新增
- 变更
- 修复
- 文档
- CI
- 兼容性 / 迁移说明
- 发布说明

## 2. 选择版本

独立选择版本：

```text
plugin: 2.0.3
plugin tag: v2.0.3

companion: 0.1.3
companion tag: companion-v0.1.3
```

对于普通的 bug 修复和发布流程修复，使用插件补丁版本。仅在 Rust companion 发生更改或插件需要新的 companion 状态协议或资产集时，才升级 companion。

## 3. 更新 Companion 引用

发布新的 companion 二进制文件时，更新打包的 companion 清单：

```json
// src/companion/companion-manifest.json
{
  "version": "0.1.3",
  "tag": "companion-v0.1.3",
  "repo": "alvinunreal/oh-my-opencode-slim",
  "checksums": {
    "oh-my-opencode-slim-companion-v0.1.3-aarch64-apple-darwin.tar.gz": "..."
  }
}
```

安装程序和更新程序在运行时读取打包的 JSON 清单。保持 `src/companion/updater.ts` 中的回退常量与 JSON 清单同步；测试覆盖了此同步。

同时更新 Rust crate 版本：

```toml
# companion/Cargo.toml
version = "0.1.3"
```

重新生成或更新 `companion/Cargo.lock`，使包条目匹配。

更新以下文件中的 companion 文档：

- `docs/companion-cn.md`
- `docs/configuration-cn.md`

支持的 companion 工作流目标名称：

```text
macos-arm64
macos-x64
linux-x64
linux-arm64
windows-x64
```

companion `0.1.3` 预期的发布资产名称：

```text
oh-my-opencode-slim-companion-v0.1.3-aarch64-apple-darwin.tar.gz
oh-my-opencode-slim-companion-v0.1.3-x86_64-apple-darwin.tar.gz
oh-my-opencode-slim-companion-v0.1.3-x86_64-unknown-linux-gnu.tar.gz
oh-my-opencode-slim-companion-v0.1.3-aarch64-unknown-linux-gnu.tar.gz
oh-my-opencode-slim-companion-v0.1.3-x86_64-pc-windows-msvc.zip
```

## 4. 构建和发布 Companion 资产

触发手动工作流：

```bash
gh workflow run companion-release.yml \
  -f version=0.1.3 \
  -f targets=macos-arm64,macos-x64,linux-x64,linux-arm64,windows-x64
```

监控运行：

```bash
gh run list --workflow companion-release.yml --limit 5
gh run watch <run-id>
```

验证 companion release：

```bash
gh release view companion-v0.1.3
```

下载资产进行本地合理性检查：

```bash
mkdir -p /tmp/companion-v0.1.3-assets
gh release download companion-v0.1.3 \
  --dir /tmp/companion-v0.1.3-assets
```

在发布指向此 companion 标签的插件包之前，确认资产列表与安装程序目标匹配。

将每个资产的 SHA256 摘要复制到 `src/companion/companion-manifest.json`。GitHub release 资产元数据将这些报告为 `digest: sha256:<hash>`；在清单中仅存储哈希值。然后将相同的值镜像到 `src/companion/updater.ts` 中的回退 `COMPANION_MANIFEST` 常量。

### 手动 companion 上传回退

如果工作流成功构建了工件但发布上传步骤失败，请下载工作流工件并手动上传：

```bash
gh run download <run-id> \
  --dir /tmp/companion-v0.1.3-assets

gh release create companion-v0.1.3 \
  --title "Companion v0.1.3" \
  --notes "oh-my-opencode-slim 的手动 companion 二进制发布。" \
  /tmp/companion-v0.1.3-assets/*
```

如果发布已存在，使用覆盖上传：

```bash
gh release upload companion-v0.1.3 \
  /tmp/companion-v0.1.3-assets/* \
  --clobber
```

然后验证：

```bash
gh release view companion-v0.1.3
```

## 5. 升级插件包

对于稳定补丁，更新 `package.json`：

```json
{
  "version": "2.0.3"
}
```

如果你手动编辑了版本，**不要**之后再运行 `bun run release:patch` 或 `npm version patch`，因为那会再次升级包。

如果你没有手动编辑版本，请改用 npm 的 version 命令：

```bash
npm version patch
```

这会自动创建版本提交和 `v<version>` 标签。

## 6. 在打标签或发布前验证

运行标准检查：

```bash
bun run check:ci
bun run typecheck
bun test
bun run build
```

在提交或打标签之前，检查：

```bash
git status --short
git diff
git log --oneline -10
```

## 7. 提交并推送发布准备

只暂存预期文件。典型的 companion 支持插件补丁文件：

```text
.github/workflows/companion-release.yml
companion/Cargo.toml
companion/Cargo.lock
docs/companion.md
docs/configuration.md
package.json
src/companion/companion-manifest.json
src/companion/updater.ts
```

提交并推送：

```bash
git add <intended-files>
git commit -m "chore: prepare companion 0.1.3 release"
git push
```

## 8. 创建并推送插件标签

如果 `npm version` 创建了标签，推送它：

```bash
git push --follow-tags
```

如果包版本是手动编辑的，请自行创建并推送标签：

```bash
git tag -a v2.0.3 -m "v2.0.3"
git push origin v2.0.3
```

验证标签是否存在于远程：

```bash
git ls-remote --tags origin v2.0.3
```

## 9. 创建 GitHub 插件发布

使用基于实际 git 差异的发布说明。

```bash
gh release create v2.0.3 \
  --title "v2.0.3" \
  --notes-file /tmp/oh-my-opencode-slim-v2.0.3-notes.md
```

如果发布已存在，更新它：

```bash
gh release edit v2.0.3 \
  --title "v2.0.3" \
  --notes-file /tmp/oh-my-opencode-slim-v2.0.3-notes.md
```

验证：

```bash
gh release view v2.0.3
```

## 10. 发布 npm

发布是最后一步，需要 npm 认证：

```bash
npm login
npm publish
```

发布后，验证包版本：

```bash
npm view oh-my-opencode-slim version
```

## 11. 当前 v2.0.3 发布清单

对于 `2.0.3` / `companion-v0.1.3` 发布，完成状态应为：

- `package.json` 版本为 `2.0.3`。
- `src/companion/companion-manifest.json` 指向 `companion-v0.1.3`。
- Git 标签 `v2.0.3` 存在于远程。
- GitHub release `v2.0.3` 存在。
- GitHub release `companion-v0.1.3` 存在且包含预期的资产。
- 工作树是干净的。
- `bun run check:ci`、`bun run typecheck`、`bun test` 和 `bun run build` 通过。
- npm publish 仅在 GitHub release 和 companion 资产就绪后运行。
