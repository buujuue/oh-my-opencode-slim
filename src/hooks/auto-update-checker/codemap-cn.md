> 本文由 AI 自动翻译生成
>

# src/hooks/auto-update-checker/

## 职责

- 提供一个启动 hook，检测 `oh-my-opencode-slim` 插件是否有可用更新，通过 TUI 通知报告状态，并可选择性地执行缓存安全的 `bun install` 刷新。
- 区分本地开发模式和固定版本插件的处理方式（`file://` 路径、固定标签和 `latest` 通道语义）。

## 设计

- `index.ts` 中的 `createAutoUpdateCheckerHook(ctx, options)` 注册了一个 `event` 处理器，监听 `session.created` 事件，并通过 `hasChecked` 确保启动检查仅执行一次。
- `runBackgroundUpdateCheck` 执行版本解析，并分支进入以下路径：
  - 本地开发无操作路径，
  - 固定插件通知，
  - `autoUpdate=false` 时的手动通知，
  - 或自动更新执行路径。
- `checker.ts` 是核心发现层，导出：
  - `findPluginEntry`、`extractChannel`、`getCachedVersion`、`getLocalDevVersion`、`getLatestVersion`、`updatePinnedVersion`。
- `cache.ts` 通过 `resolveInstallContext` 和 `preparePackageUpdate` 负责缓存准备工作。
- `constants.ts` 集中管理安装和配置路径常量（`CACHE_DIR`、`PACKAGE_NAME`、`NPM_REGISTRY_URL`、`NPM_FETCH_TIMEOUT`、配置路径别名）。
- `types.ts` 声明了 `AutoUpdateCheckerOptions`、`PluginEntryInfo` 以及配置/包相关的类型封装。

## 流程

1. 在首次符合条件的 `session.created`（根会话/无父会话）时，调度异步更新检查。
2. 如果检测到本地开发插件（`getLocalDevVersion`），发出信息通知并返回。
3. 通过 `getCachedVersion` + 配置中的插件条目（`findPluginEntry`）解析当前版本。
4. 获取通道元数据（`extractChannel` + `getLatestVersion`）。
5. 如果需要更新：
   - 固定版本条目 ⇒ 仅通知，
   - 非固定且 `autoUpdate=false` ⇒ 仅通知，
   - 非固定且自动更新已启用 ⇒ 调用 `preparePackageUpdate`，然后执行 `runBunInstallSafe`。
6. 通过 `ctx.client.tui.showToast` 和 `utils/logger` 展示成功/失败结果。

## 集成

- 通过 `src/hooks/index.ts` 和插件初始化（`src/index.ts`）以 `event` hook 的形式接入。
- 消费 `PluginInput.client.tui.showToast`、`PluginInput.directory`、`ctx.client` 上下文，并通过 `cli/config-manager`（`stripJsonComments`、`getOpenCodeConfigPaths`）读取配置路径。
- 运行时交互使用 `crossSpawn` 执行 `bun install`、Node 的 `fs/path` 以及针对 `NPM_REGISTRY_URL` 的 `fetch`。
- 导出面包含 `getAutoUpdateInstallDir` 和 `AutoUpdateCheckerOptions`，以便测试和宿主侧覆盖。
