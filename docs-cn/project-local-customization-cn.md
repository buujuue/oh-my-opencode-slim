> 本文由 Claude Code 自动翻译生成

# 项目本地定制

本文档描述了如何在每个项目（仓库特定）基础上配置和定制 oh-my-opencode-slim。项目本地定制允许团队和仓库定义自定义代理、覆盖系统提示、限制技能以及编排 MCP 配置，而不会污染全局用户配置。

## 安全与信任边界警告

> ⚠️ **重要安全提示**
> 因为项目本地配置文件（`.opencode/oh-my-opencode-slim.jsonc`）和提示模板（`.opencode/oh-my-opencode-slim/`）在你打开并在项目目录中工作时会自动加载，它们可以修改代理行为、启用/禁用工具以及授予额外的模型访问权限。
> **仅在你明确信任的仓库中工作和运行 OpenCode。**

---

## 功能比较

| 功能 | 范围 / 位置 | 描述 |
|---|---|---|
| **配置文件** | `.opencode/oh-my-opencode-slim.json[c]` | 项目级配置文件，覆盖全局用户设置，合并预设、代理配置和多路复用器集成。 |
| **自定义代理** | `agents` 配置块 | 通过在 `agents.<custom-name>` 下指定键名，配合必需的 `model`、自定义系统 `prompt` 和可选的路由指导，定义新的专门代理。 |
| **内置提示覆盖** | `.opencode/oh-my-opencode-slim/<agent>.md` | 完全覆盖任何代理的内置系统提示（例如 `oracle.md`、`explorer.md`、`orchestrator.md` 或自定义代理）。 |
| **附加提示** | `.opencode/oh-my-opencode-slim/<agent>_append.md` | 在现有基础（内联或默认内置）提示后附加额外的规则或指导，而不完全覆盖它。 |
| **按代理技能** | `agents.<agent>.skills` | 显式限制或授权该代理可以执行的特定本地代码库技能/脚本。 |
| **按代理 MCP** | `agents.<agent>.mcps` | 分配、限制或授权特定的模型上下文协议（MCP）服务器（如 `websearch` 或 `context7`）给特定代理。 |
| **预设** | `presets` 配置块 | 打包命名的代理环境。用户和项目预设定义深度合并；活动预设随后合并到 `agents` 中。 |
| **优先级** | 用户配置、项目配置、预设、提示文件 | 项目本地设置优先于用户全局设置，而根 `agents.*` 条目优先于活动预设条目。 |

---

## 配置优先级

当 oh-my-opencode-slim 加载时，它会在多个层之间解析配置属性和提示模板。继承优先级严格按以下方式运作：

```
[内置默认值]
       ↓（被覆盖）
[用户配置]（全局）
       ↓（被覆盖）
[项目配置]（本地仓库）
       ↓（被覆盖）
[环境预设覆盖]（通过 OH_MY_OPENCODE_SLIM_PRESET 环境变量）
       ↓（合并到 agents）
[活动预设]（合并预设特定的代理选项）
       ↓（被覆盖）
[根配置 agents.*]（单个代理配置覆盖预设配置）
```

### 关于根覆盖与预设的说明
根 `agents.*` 配置（在用户或项目配置的顶层定义）始终优先于活动预设配置。要全局覆盖根代理选择，你必须在项目级根 `agents.*` 中指定覆盖，而不是仅在本地预设配置中。

---

## 提示查找优先级

当查找 markdown 提示模板文件（例如 `<agent>.md` 或 `<agent>_append.md`）时，oh-my-opencode-slim 按严格的层级顺序搜索目录。替换提示文件和附加提示文件的优先级**独立**按以下顺序评估：

1. **项目预设目录**
   `<project>/.opencode/oh-my-opencode-slim/<preset>/<agent>.md`（如果预设活动且安全）
2. **项目根目录**
   `<project>/.opencode/oh-my-opencode-slim/<agent>.md`
3. **用户预设目录（全局）**
   `<user-config-dir>/oh-my-opencode-slim/<preset>/<agent>.md`
4. **用户根目录（全局）**
   `<user-config-dir>/oh-my-opencode-slim/<agent>.md`

---

## 提示组合规则

对于任何代理，最终系统提示使用以下公式动态计算：

1. **计算基础提示：**
   ```
   base = inlinePrompt ?? defaultBuiltInPrompt
   ```
   - 对于内置代理，`defaultBuiltInPrompt` 是其工厂模板。
   - 对于自定义代理，`defaultBuiltInPrompt` 默认为 `"You are the <name> specialist."`。
   - `inlinePrompt` 是直接配置在 `agents.<agent>.prompt` 对象中的内联 `prompt` 字符串。

2. **计算有效基础：**
   ```
   effectiveBase = filePrompt ?? base
   ```
   - `filePrompt` 是解析后的 `<agent>.md` 替换文件的内容（根据提示查找优先级定位）。

3. **附加追加提示：**
   - 如果解析到附加文件 `<agent>_append.md`，则将其附加到 `effectiveBase` 后，用两个换行分隔：
     ```
     finalPrompt = effectiveBase + "\n\n" + appendPrompt
     ```
   - 否则：
     ```
     finalPrompt = effectiveBase
     ```

---

## 自定义路由指导（`orchestratorPrompt`）

每个非编排器代理（包括内置和自定义）都可以定义 `orchestratorPrompt`。该片段自动注入到中央**编排器**提示中，以指示它何时以及如何将任务委托给该代理。

- **附加路由指导：** 本地配置片段在编排器提示末尾以清晰的 markdown 标题（`# 项目特定路由指导`）分组。它不会替换默认路由块。
- **显示名称重写：** `orchestratorPrompt` 中任何对 `@<internalName>` 的提及，如果定义了自定义 `displayName`，都会自动映射到该代理的自定义显示名称。
- **禁用的代理：** 如果通过 `disabled_agents` 配置选项禁用了某个代理，其 `orchestratorPrompt` **不会**被注入。
- **编排器代理约束：** 编排器代理本身不能定义 `orchestratorPrompt`。设置 `agents.orchestrator.orchestratorPrompt` 将被架构拒绝。

---

## 示例

### 在活动预设中覆盖 Oracle 提示

你的项目有配置文件 `.opencode/oh-my-opencode-slim.jsonc`：

```json
{
  "preset": "backend-preset",
  "presets": {
    "backend-preset": {
      "oracle": {
        "model": "anthropic/claude-3-5-sonnet",
        "prompt": "你是项目高级后端 oracle。严格专注于 NestJS。"
      }
    }
  }
}
```

如果你还在 `.opencode/oh-my-opencode-slim/backend-preset/oracle.md` 中放置了一个文件，内容为：
```
你的主要重点是审计后端安全性和性能。
```
根据提示组合规则，markdown 文件提示会覆盖内联预设提示，因此有效基础提示变为 `"你的主要重点是审计后端安全性和性能。"`。
