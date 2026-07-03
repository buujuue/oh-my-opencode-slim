# 代理目录 Codemap

## 职责

`src/agents/` 定义了内置专家代理以及自定义代理，并将配置转换为 OpenCode SDK 的注册数据。

职责：

- 通过工厂函数构建编排器和专家代理定义。
- 解析模型、变体、温度、选项、提示和显示名称的覆盖配置。
- 规范化/验证自定义代理名称以及面向自定义编排器的别名。
- 为 OpenCode 组合权限、MCP 允许列表和可见性元数据。

## 核心架构

### 构建流程（`createAgents`）

1. 通过 `getDisabledAgents()` 计算禁用集合：
   - 来自 `config.disabled_agents`
   - 受保护代理守卫（`orchestrator`、`councillor` 永不被禁用）
2. 从 `SUBAGENT_FACTORIES`（`SUBAGENT_NAMES`）构建内置子代理。
3. 从 `config.agents` 的键中发现非内置或别名的自定义代理名称。
4. 验证自定义名称（`/^[a-z][a-z0-9_-]*$/i`）和模型存在性：若缺少 `model`，则跳过并给出警告。
5. 为每个代理加载提示文件：
   - `<agent>.md` 替换提示
   - `<agent>_append.md` 追加提示
6. 应用覆盖处理：
   - 字符串模型 → `config.model`
   - 数组模型 → `agent._modelArray` 并清空 `config.model`
   - 合并 `temperature`、`variant`、`options`、`displayName`。
7. 为每个代理应用默认权限（`applyDefaultPermissions`）。
8. 应用兼容性回退：
   - `fixer` 在未明确配置时可继承 `librarian` 模型。
   - `council` 在未明确指定 `council` 覆盖且默认值未解析时，可继承已弃用的 `council.master.model`。
9. 使用提示文件 + 禁用代理过滤构建编排器。
10. 规范化/收集显示名称，并将 `@displayName` 引用注入到编排器提示和所有自定义 `orchestratorPrompt` 代码片段中。
11. 验证显示名称冲突/代理名称冲突。
12. 返回 `[orchestrator, ...subagents]`。

### 运行时模型行为

- `_modelArray` 在提供时用作有序运行时故障转移链。
- `orchestrator` 可以以未解析状态启动（`model` 未定义），以允许下游运行时解析。
- `subagent` 覆盖在 `_modelArray` 中保留每个模型的变体，同时可选地保留顶级 `variant` 作为默认回退。

## 委派和注册语义

- `getAgentConfigs(config)` 将定义转换为 SDK 配置并设置：
  - `orchestrator` → `mode: primary`
  - 内置专家代理 → `mode: subagent`
  - `council` → `mode: all`
  - `councillor` → `mode: subagent`，`hidden: true`
- 如果设置了 `displayName`：
  - 内部键仍注册但隐藏
  - 面向宿主的键变为规范化的显示名称

权限默认值：

- `question` 默认设为 `allow`，除非已有显式拒绝。
- `council_session` 仅对 `council` 默认设为 `allow`。
- 嵌套的 `skill` 权限来自 `getSkillPermissionsForAgent`，并与现有权限映射合并。

## 能力和策略输入

- MCP 允许列表：
  - `getAgentMcpList(name, config)` 来自 `src/config/agent-mcps.ts`
  - `agent-mcps` 默认值在 `src/config/agent-mcps.ts` 中
- 代理元数据/别名：
  - `AGENT_ALIASES`、`SUBAGENT_NAMES`、`PROTECTED_AGENTS`
  - `getAgentOverride`、`getCustomAgentNames` 来自 `src/config/utils.ts`
- 技能：
  - `cli/skills.ts`

## 流程和集成

```text
src/index.ts
  └─> loadPluginConfig()
      └─> createAgents(config) / getAgentConfigs(config)
          └─> 注册 + 运行时聊天钩子

  loadPluginConfig()
    └─> 提示覆盖 + 预设
        └─> createAgents/创建自定义/编排器提示
```

## 工具和辅助函数

- `isSubagent(name)` — 子代理名称的类型守卫。
- `getDisabledAgents(config)` 和 `getEnabledAgentNames(config)`。
- `orchestrator.ts` 中的 `resolvePrompt()` 集中处理替换与追加行为。

## 文件结构

- `index.ts`（代理注册、覆盖、分类、自定义代理）
- `orchestrator.ts`（基础提示、提示解析、模型数组类型）
- `council.ts`、`councillor.ts`（council 工具编排 + 格式化）
- `explorer.ts`、`librarian.ts`、`oracle.ts`、`designer.ts`、`fixer.ts`、
  `observer.ts`（专家代理工厂提示/配置）
