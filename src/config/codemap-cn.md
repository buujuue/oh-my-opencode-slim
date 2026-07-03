> 本文由 AI 自动翻译生成
>

# Config 模块代码地图

## 职责

`src/config/` 负责插件配置 schema、加载/合并流水线、prompt
解析，以及供 agents、council 和运行时子系统使用的辅助 API。

## 架构

### 核心入口

- `loadPluginConfig(directory)` 是顶层加载器，由 `src/index.ts` 调用。
- `PluginConfigSchema` 验证并规范化原始配置，包括：
  - 旧版 council 字段弃用捕获
  - 严格守卫：`prompt` / `orchestratorPrompt` 仅用于自定义 agent。
- `getAgentPrompt`/`loadAgentPrompt` 及相关辅助函数供 agent 注册表使用。

### 合并与加载流程

`loadPluginConfig(directory)`：

1. 从以下位置定位用户配置（优先 `.jsonc`，其次 `.json`）：
   - `OPENCODE_CONFIG_DIR`
   - `XDG_CONFIG_HOME/opencode`
   - `~/.config/opencode`
2. 在 `<directory>/.opencode/oh-my-opencode-slim.(jsonc|json)` 定位项目配置。
3. 使用 schema 验证。无效/损坏的文件会被警告并忽略，对该文件返回 `null`。
4. 合并用户配置与项目配置，项目配置优先：
   对 `agents`、`tmux`、`multiplexer`、`interview`、`backgroundJobs`、
   `fallback`、`council` 执行嵌套合并。
   顶层数组/值直接覆盖。
5. 如果启用了 `tmux` 且未显式配置 `multiplexer`，
   则迁移到 `multiplexer`（`tmux` 兼容路径）。
6. 应用环境变量覆盖 `OH_MY_OPENCODE_SLIM_PRESET` 优先于配置文件中的 preset。
7. 如果存在 preset，将 preset agents 合并到 `agents` 中，确保显式声明的根 agent
   仍然优先（`deepMerge(preset, config.agents)`）。
8. 返回合并后的配置对象。

### Prompt 发现

`loadAgentPrompt(agentName, preset?)`：

- 搜索配置目录中的 `oh-my-opencode-slim/` prompt 根目录。
- 当 `preset` 为字母数字/连字符/下划线安全字符串时，支持可选的 preset 子目录查找。
- 对于每个 agent：
  - `<agent>.md` 替换 prompt
  - `<agent>_append.md` 追加 prompt
- 读取错误会被警告，不会导致配置加载失败。

### Schema 表面与兼容性

- Agent 覆盖 schema 支持：
  - `model` 字符串或有序回退数组（字符串或 `{id, variant}`）
  - `temperature`、`variant`、`options`、`skills`、`mcps`、`displayName`
  - 仅限自定义 agent prompt（`prompt`、`orchestratorPrompt`）。
- Multiplexer：
  - 新的统一 `multiplexer` schema（`auto|tmux|zellij|none`）
  - 旧版 `tmux` schema 保留并在加载时迁移。
- Council：
  - `CouncilConfigSchema` 现在将已弃用的 `master*` 字段规范化为
    `_legacyMasterModel` 元数据以实现兼容
  - 支持 preset + timeout/retry/execution 模式。
- Fallback 配置支持 retry/backoff 值和开关。

## 控制流与依赖

```text
src/index.ts
  └─> loadPluginConfig(directory)
      ├─> Agent 覆盖应用，位于 src/agents/index.ts
      ├─> MCP 默认值/过滤器，位于 src/config/agent-mcps.ts
      ├─> Council 会话行为，位于 src/council/*
      ├─> Fallback/会话行为，位于运行时 hooks
      └─> Multiplexer 行为，位于 src/multiplexer/*
```

### 关键协作者

- `constants.ts`
  - 名称/别名、可编排列表、默认模型/超时/模式。
- `agent-mcps.ts`
  - `getAgentMcpList`、`parseList`、`getAvailableMcpNames`。
- `utils.ts`
  - 别名解析和自定义 agent key 发现。
- `loader.ts`
  - 配置 IO、深度合并、preset 组合、环境变量覆盖、prompt 加载。
- `schema.ts`、`council-schema.ts`
  - 类型/形状验证 + 转换。

## 文件结构

- `index.ts` — 导出的配置表面
- `loader.ts` — 加载、合并、prompt 解析、tmux 迁移
- `schema.ts` — 插件配置 + agent 覆盖 schema
- `council-schema.ts` — council 专用及旧版兼容 schema
- `constants.ts` — 默认值、名称、委托规则、超时
- `agent-mcps.ts` — MCP 默认值和允许列表解析
- `utils.ts` — 配置辅助方法
