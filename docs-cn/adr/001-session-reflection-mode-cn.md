> 本文由 Claude Code 自动翻译生成

# ADR-001：/reflect 的会话反思模式

**日期：** 2026-06-29
**状态：** 已接受
**决策者：** 用户 + 编排器

## 背景

我们正在 oh-my-opencode-slim 中为 `/reflect` 命令添加 `--sessions` 模式。该模式通过分析过去的 OpenCode 会话来发现重复模式、摩擦点和改进机会，实现跨会话反思。

当前的 `/reflect` 仅查看当前对话和项目文件。新模式则分析跨所有仓库的历史会话，以发现如下模式：
- "哪些工作流最常成功？"
- "哪些代理会卡住？"
- "哪些模型会导致重试？"
- "成功完成之前通常会发生什么？"

## 决策

### 1. 实现方式：仅提示词

**决策：** 扩展 reflect 技能（SKILL.md），添加会话反思的指令。无需新的代码工具或命令钩子。

**理由：**
- 与 `/reflect` 当前的工作方式一致（基于提示词的指导）
- LLM 已有执行所需的一切工具（Read、Write、Bash）
- 最小有用形式——无需代码变更
- YAGNI：从简单开始，如果仅提示词方式不足再添加代码

**考虑的替代方案：**
- 混合方式（技能 + 命令钩子）：更可靠的枚举，但增加了代码复杂性
- 纯代码（新工具）：执行最快，但最复杂

### 2. 命令语法

**决策：** 移除 `--global`（从未发布），添加 `--sessions` 标志。

```
/reflect                          # 本地模式（当前仓库）
/reflect release workflow         # 本地模式，聚焦主题
/reflect --sessions               # 会话考古（最近 50 个会话）
/reflect --sessions --last 20     # 会话考古，最近 20 个
/reflect --sessions release workflow  # 会话考古，聚焦主题
```

**理由：**
- `--global` 从未推出，因此无需迁移
- `--sessions` 清晰地描述了该模式的目的
- `--last N` 为用户提供了范围控制

### 3. 会话发现

**决策：** LLM 读取 `~/.local/share/opencode/log/opencode.log` 并 grep 查找 `session.id=ses_[a-f0-9]+` 以提取会话 ID。

**理由：**
- 会话 ID 可靠地出现在 OpenCode 主日志中
- 模式稳定且可通过简单 grep 解析
- 无需新的 API 依赖

**日志格式：**
```
timestamp=2026-06-10T15:08:45.427Z level=INFO run=9bd29194 message=loop session.id=ses_14de9c68effegtZtlATm42wnz7 step=0
```

### 4. 会话范围

**决策：** 分析最近 N 个会话总数（不限项目），而非按项目分析。

**理由：**
- 实现更简单
- 模式自然跨仓库出现
- 用户通过 `--last N` 控制范围
- 如有需要，以后可以添加按项目上限

**默认值：** 50 个会话
**最大值：** 100 个会话（上限以避免上下文爆炸）

### 5. 存储位置

**决策：** 将反思摘要存储在 `~/.config/opencode/oh-my-opencode-slim/reflections/`。

**理由：**
- 现有的 OMOS 目录已包含预设、提示、orchestrator_append.md
- 实用：将所有 OMOS 数据保存在一个位置
- 易于发现和清理
- 跨项目全局可用（会话不限定于特定项目）

**结构：**
```
~/.config/opencode/oh-my-opencode-slim/reflections/
  sessions/
    ses_14de9c68effegtZtlATm42wnz7.json
  weekly/
    week-26.json
  monthly/
    month-06.json
```

**考虑的替代方案：**
| 选项 | 优点 | 缺点 | 决策 |
|--------|------|------|----------|
| `~/.config/opencode/oh-my-opencode-slim/reflections/` | 现有目录，单一位置 | 混合配置和数据 | **已接受** |
| `~/.local/share/oh-my-opencode-slim/reflections/` | 符合 XDG 规范，数据分离 | 新目录，拆分 OMOS 数据 | 已拒绝 |
| `.slim/reflections/`（项目本地） | 与代码库绑定 | 会话是全局的，不限项目 | 已拒绝 |
| 临时（不存储） | 无磁盘开销 | 重新分析昂贵的会话，无趋势跟踪 | 已拒绝 |

### 6. 两阶段架构

**决策：** 先进行逐会话反思，然后聚合。

**理由：**
- 可扩展：一次处理一个会话（而非在上下文中处理数百个）
- 聚合基于简洁摘要（2-3 万 token）而非原始会话（数百万）
- 支持分层聚合：会话 → 每周 → 每月

**流程：**
```
OpenCode 日志
  → 提取会话 ID
  → 对于每个会话：
      → 通过 client.session.messages() 加载
      → 分析并生成结构化摘要
      → 存储在 reflections/sessions/<id>.json
  → 聚合所有摘要
  → 生成最终建议
```

### 7. 缓存模式

**决策：** LLM 使用 Read/Write 工具自行管理缓存。

**理由：**
- 无需新代码——LLM 已有文件工具
- 避免重新分析昂贵的会话
- 支持增量更新（仅分析新会话）

**逻辑：**
1. 检查 `reflections/sessions/<id>.json` 是否存在
2. 如果存在则加载（节省 token）
3. 如果不存在则分析会话并保存摘要
4. 聚合所有摘要生成最终报告

### 8. 逐会话分析

**决策：** 每个会话生成一个结构化 JSON 摘要，包含元数据、摩擦点和建议。

**Schema：**
```json
{
  "session": "ses_14de9c68effegtZtlATm42wnz7",
  "project": "/home/user/Projects/oh-my-opencode-slim",
  "timestamp": "2026-06-10T15:08:45.427Z",
  "goal": "修复 CI 失败",
  "success": true,
  "frictions": [
    "重复的 grep 查找测试文件",
    "三次失败的测试运行后才通过"
  ],
  "recommendations": [
    "创建 /test-ci 命令"
  ],
  "duration_minutes": 18,
  "models_used": ["opencode/mimo-v2.5-free"],
  "agents_used": ["orchestrator", "fixer", "explorer"],
  "tools_used": ["Read", "Edit", "Bash"],
  "confidence": 0.85
}
```

**置信度评分：**
- 0.9-1.0：明确的成功/失败，模式明显
- 0.7-0.9：可能的结果，从工具使用中推断出的模式
- 0.5-0.7：结果不确定，证据有限
- <0.5：跳过或标记为"需要更多证据"

## 实现说明

- LLM 使用 Read/Write 工具自行管理缓存
- 反思文件是 JSON 格式，包含会话元数据、摩擦点和建议
- 分层聚合：会话 → 每周 → 每月摘要
- 旧的反思可以按时间或数量清理（可配置）
- 技能指令引导 LLM 完成完整的工作流

## 影响

- 无需代码变更——仅更新技能指令
- 所有 OMOS 持久数据位于一个目录树中
- 反思在所有项目中全局可用
- LLM 管理文件 I/O、缓存和聚合
- 用户可以手动检查或删除反思
- 通过已存储的摘要支持分层聚合（每周/每月）
- 如有需要，以后可以添加按项目会话上限
