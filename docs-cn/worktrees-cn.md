> 本文由 Claude Code 自动翻译生成

# 工作树

`worktrees` 是一个捆绑的编排器技能，用于将 Git 工作树作为安全、隔离的编码通道进行管理，路径为 `.slim/worktrees/<slug>/`。它允许代理在单独的检出目录中处理并行、复杂或高风险的任务，而不会污染当前工作空间。

该技能的存在不是为了解释 Git 工作树。它为 OMO 提供了一个有明确安全协议的框架，用于规划通道、分配代理、验证差异、集成更改和清理工作，而不会丢失用户的工作成果。

---

## 功能

当管理工作树编码通道时，编排器会：

1. **检查工作空间状态：** 确认仓库、分支、脏状态和现有的 `git worktree list` 输出。
2. **注册元数据：** 维护 `.slim/worktrees.json` 以跟踪活跃通道、分支、基础引用、目的、所有者、区域和状态。
3. **应用确认关口：** 在创建/移除工作树、创建/删除分支、合并、变基、精选提交、清理或运行破坏性命令之前请求确认。
4. **验证和集成：** 在通道内运行相关检查，展示与基础分支的差异，并在集成前请求确认。
5. **把关清理：** 拒绝在没有明确批准的情况下移除脏工作树或删除未合并的分支。

---

## 使用方法

直接要求编排器隔离复杂或并行的任务：

```text
创建一个工作树通道来重构认证逻辑。
```

或者对于高风险操作：

```text
让我们使用隔离的工作树来测试升级数据库包。
```

编排器会分析工作，展示通道计划（包含标识、路径、基础分支和目的），并在初始化工作树前征求你的许可。

---

## 创建的文件

### `.slim/worktrees/<slug>/`

本地 Git 工作树放置在此处，与主检出目录分离，同时共享相同的底层 Git 数据库。`@fixer` 或 `@designer` 等专家代理会被指示严格在此路径内写入和运行测试。

例如，`.slim/worktrees/refactor-auth/` 包含仓库文件在 `omo/refactor-auth` 分支上的副本。

### `.slim/worktrees.json`

一个本地元数据注册表，用于映射活跃的工作树通道。

```json
{
  "version": "1.0.0",
  "updatedAt": "2026-06-14T00:00:00.000Z",
  "lanes": [
    {
      "slug": "refactor-auth",
      "branch": "omo/refactor-auth",
      "path": ".slim/worktrees/refactor-auth",
      "base": "main",
      "purpose": "重构令牌解析模块",
      "owner": "orchestrator",
      "status": "active",
      "areas": ["src/auth"],
      "createdAt": "2026-06-14T12:00:00.000Z"
    }
  ]
}
```

---

## 安全指南

- **编排器控制：** 编排器拥有工作树协调的控制权。专家代理可以在通道内工作，但除非明确指示，不应运行通道管理 Git 命令。
- **严格确认：** 没有 Git 修改命令（例如 `worktree add`、`worktree remove`、`branch`、`merge`、`rebase`、`cherry-pick`、`prune`）会在未经手动确认的情况下运行。
- **无强制操作：** 破坏性 Git 操作，如 `reset --hard`、`clean`、强制推送或分支删除，不得自动执行。
- **Git 排除：** `.slim/worktrees/` 被 git 忽略。`.ignore` 会被更新，以便 OpenCode 仍能读取通道内容。`.slim/worktrees.json` 默认被 git 忽略，因为它是本地工作流元数据。

管理的 `.gitignore` 块：

```gitignore
# BEGIN oh-my-opencode-slim worktrees
.slim/worktrees/
.slim/worktrees.json
# END oh-my-opencode-slim worktrees
```

管理的 `.ignore` 块：

```ignore
# BEGIN oh-my-opencode-slim worktrees
!.slim/
!.slim/worktrees.json
!.slim/worktrees/
!.slim/worktrees/**
# END oh-my-opencode-slim worktrees
```

---

## 使用时机

- **风险性实现任务：** 主要包升级、核心架构迁移或数据库 schema 变更。
- **并行任务协调：** 为独立的后台代理或紧急热修复设置单独的通道，同时另一个功能尚未完成。
- **复杂代理委托：** 另一个代理可以在干净的检出目录中实现，而主工作空间保持不变。

## 不使用时机

- **琐碎修改：** 单文件调整、文档更新或小修复。
- **非 Git 仓库：** 不使用 Git 的项目。
- **磁盘/资源限制：** 在磁盘空间非常有限的环境中处理大型项目。
