> 本文由 Claude Code 自动翻译生成

# 循环工程——实现计划（修订版）

## 概述

运行时优先设计：循环引擎是编排层面的「接线」，用于组合现有代理（fixer、oracle、council、explorer）。技能层是薄薄的前端（Grill 访谈），为运行时提供输入。

**指导原则：**
> **运行时拥有控制流。LLM 拥有策略。**

运行时决定：下一个状态是什么、何时进行验证、成功标准是否通过、是否允许再次迭代、何时应用升级策略。LLM 决定：如何解决问题、如何在反馈后调整、下一步要尝试什么实现策略。

**核心设计原则：**
> **验证是循环工程的中心——而非执行。**

重试、失败、警告、错误计数、超时都是**升级信号**，而非循环本身。循环是 `目标 → 执行 → 验证 → 目标是否满足？` 其他一切都依附于此。

**机制与策略分离：**
引擎实现 `verify()`。策略（maxAttempts、升级目标、人工关卡）则外部化。这使运行时保持通用且可扩展。

**架构修正：**
- 任务 2 已移除——`BackgroundJobState` 保持干净（没有循环阶段污染作业原语）
- 事件驱动模型，而非过程式 `for` 循环
- 运行时是约束方——Layer 1 中没有"信号非约束"
- 上下文压缩——引擎在分派前合成历史
- 验证解析修复——使用 JSON schema，而非正则
- BackgroundJobBoard 事件管道——回调数组支持多个监听器（multiplexer + LoopEngine）
- 二进制振荡 `executing` ↔ `verifying`——没有 planning/improving 阶段
- 分派失败处理——`try/catch` → `escalated` + 系统错误
- 通过 `.loop-history-{loopID}.md` 文件注入上下文，而非 job description
- Fleet 映射——executeAgent/verifyAgent 扩展至所有专家角色
- Oracle 重试包装器——`oracleRetryCount` 持久化在 session 中
- Council 仅限 Layer 0 升级
- 取消生命周期——`cancelled` 是安静终结状态，无 `onEscalated`
- 会话清理——引擎仅管理 `.loop-history-{loopID}.md`，编排器拥有构件生命周期
- 收敛信号范围——信号仅适用于 `error` 和 `timeout`，不适用于 `cancelled`
- 统一使用 `totalErrors`（而非 `errorCount`）
- `SuccessCriterion` 作为一等类型——引擎按 `success.type` 路由
- 工作树/内存/触发器从核心接口中延迟——归入"未来扩展"部分
- 构件生命周期——引擎触发 `onArtifactWrite`，编排器拥有文件系统
- **分派回调**——引擎从编排器接收 `dispatch(agent, prompt, contextFiles)`，不直接访问 SDK
- **手动验证**——不创建 BackgroundJob，引擎在 LoopSession 中管理等待状态
- **自动验证**——test/build/lint/command/fileExists 分派给测试运行器代理，而非 spawnSync
- **LoopEngine 位置**——`src/loop/loop-engine.ts`（而非 src/council/）

**分阶段路线图：**
- 阶段 1：运行时循环引擎（本次 PR）
- 阶段 2：循环技能（Grill + Monitor）
- 阶段 3：例程集成
- 阶段 4：触发器（cron、webhooks）
- 阶段 5：持久化内存（跨循环）

---

## 任务

### 任务 1：扩展 BackgroundJobRecord 添加收敛信号

**文件：** `src/utils/background-job-board.ts`

向 `BackgroundJobRecord` 添加三个字段：
- `totalErrors: number`——所有尝试中累积的错误数（`cancelled` 时不增加）
- `timeoutCount: number`——连续超时次数，`completed` 时重置为 0
- `lastErrorAt?: number`——最后一次错误的时间戳

**收敛信号范围：** 信号（`totalErrors`、`timeoutCount`）仅适用于 `error` 和 `timeout` 状态。`cancelled` 状态是安静终结状态——不增加错误计数器。这防止了用户有意取消时产生噪音升级。

**信号计算：** 收敛信号在 `updateStatus()` 中根据 `BackgroundJobRecord` 状态转换计算，而非显式标志：
- 当 `input.state === 'error'` 时→递增 `totalErrors`，设置 `lastErrorAt = Date.now()`
- 当 `input.timedOut === true` 时→递增 `timeoutCount`
- 当 `input.state === 'completed'` 时→重置 `timeoutCount = 0`
- `cancelled` 状态→不增加

这避免了在 `BackgroundJobStatusInput` 上添加冗余的 `isError`/`isTimeout` 字段——状态机已传达此信息。

更新：
- `registerLaunch()`——初始化 `totalErrors = 0`、`timeoutCount = 0`
- `updateStatus()`——按上述规则从状态转换中计算信号

### 任务 2：为 BackgroundJobBoard 添加收敛辅助方法

**文件：** `src/utils/background-job-board.ts`

向 `BackgroundJobBoard` 添加：
```typescript
hasConvergenceSignals(taskID: string, threshold?: number): boolean
```

这使得循环引擎能够检测到卡住的模式并进行升级。引擎直接读取 `totalErrors` 和 `timeoutCount` 字段进行详细检查。

### 任务 3：BackgroundJobBoard 事件管道

**文件：** `src/utils/background-job-board.ts`

当前的 `setTerminalStateListener()` 仅支持单个监听器。multiplexer 会话管理器已在 `src/index.ts:264` 使用它：
```typescript
backgroundJobBoard.setTerminalStateListener((taskID) => {
  void multiplexerSessionManager.retryDeferredIdleClose(taskID);
});
```

LoopEngine 需要成为第二个监听器。替换为回调数组：

```typescript
addTerminalStateListener(listener: (taskID: string) => void): void;
removeTerminalStateListener(listener: (taskID: string) => void): void;
private notifyTerminalStateListeners(taskID: string): void;
```

更新现有调用者使用 `addTerminalStateListener()`。`src/index.ts` 中的 multiplexer 注册必须更新。

**如果已被其他组件使用：**
将 `setTerminalStateListener()` 替换为 `addTerminalStateListener()`，维护一个数组：
```typescript
private terminalStateListeners: Array<(taskID: string) => void> = [];

addTerminalStateListener(listener: (taskID: string) => void): void;
removeTerminalStateListener(listener: (taskID: string) => void): void;
private notifyTerminalStateListeners(taskID: string): void;
```

更新现有调用者使用 `addTerminalStateListener()`。

**如果尚未使用：**
保持 `setTerminalStateListener()` 不变。LoopEngine 成为唯一的订阅者。

### 任务 4：创建 LoopSession 状态机

**文件：** `src/loop/loop-session.ts`（新文件）

```typescript
export type LoopPhase =
  | 'executing'
  | 'verifying'
  | 'done'
  | 'escalated'
  | 'cancelled';

// Fleet 映射：executeAgent 根据任务领域动态选择
export type ExecuteAgent = 'fixer' | 'designer' | 'explorer' | 'librarian';
// Fleet 映射：verifyAgent 根据任务领域动态选择
// 注意：'council' 不是循环内的 verifyAgent——它仅用于 Layer 0 升级
export type VerifyAgent = 'oracle' | 'observer' | 'test';

// 成功标准——运行时一等类型
// 运行时尽可能直接评估。仅主观标准交由 Oracle。
export type SuccessCriterion =
  | { type: 'test'; command: string }                         // 退出码 0 = 通过
  | { type: 'build'; command: string }                        // 退出码 0 = 通过
  | { type: 'lint'; command: string }                         // 退出码 0 = 通过
  | { type: 'fileExists'; path: string }                      // 文件存在 = 通过
  | { type: 'command'; command: string; expectExitCode?: number }  // 可定制
  | { type: 'oracle' }                                        // Oracle 返回结构化 JSON（主观）
  | { type: 'observer' };                                     // Observer 读取可视化构件（主观）
  | { type: 'manual' };                                       // 人类审查并决定

// MVP 仅实现：'test', 'oracle', 'observer', 'manual'
// 其他类型延迟。

export interface LoopDefinition {
  goal: string;
  successCriteria: string;         // 人类可读描述（由 oracle/observer 使用）
  success: SuccessCriterion;       // 机器可评估的成功标准
  maxAttempts: number;
  executeAgent: ExecuteAgent;
  verifyAgent: VerifyAgent;
  contextFiles?: string[];
}

// 延迟的接口（不在 LoopDefinition 中——后续通过扩展添加）
// 参见下方"未来扩展"部分：LoopTrigger, LoopWorktreeConfig, LoopMemoryConfig

export interface AttemptRecord {
  attemptNumber: number;
  executionResult: string;
  verificationResult: VerificationResult;
  artifactPaths?: string[];  // 执行阶段的可视化构件（用于 UI 循环）
}

export type VerificationResult =
  | { passed: true; reason: string }
  | { passed: false; reason: string; suggestedFix?: string };

export interface LoopSession {
  loopID: string;
  definition: LoopDefinition;
  currentPhase: LoopPhase;
  attempts: number;
  activeJobID?: string;
  history: AttemptRecord[];
  historyFilePath: string;         // 项目根目录中 .loop-history-{loopID}.md 的路径
  oracleRetryCount: number;        // 每次 executing 转换时重置为 0
  // worktreeName：工作树集成实现时添加（延迟）
  // memoryLoaded：跨循环内存实现时添加（延迟）
}
```

**阶段转换规则（强制执行）：**
```
executing  → verifying    （作业完成时）
verifying  → done         （验证通过时）
verifying  → executing    （验证失败，尝试次数 < maxAttempts 时）
verifying  → escalated    （验证失败，尝试次数 >= maxAttempts 时）
*          → cancelled    （手动取消、作业取消状态或用户中止时）
done       → （终结）
escalated  → （终结）
cancelled  → （终结）
```

**没有 `planning` 或 `improving` 阶段**——`executing` 和 `verifying` 之间的二进制振荡。`@oracle` 仅验证，`@fixer` 使用 `.loop-history-{loopID}.md` 自我修正。循环从 `executing` 开始。

**`oracleRetryCount` 生命周期：** 每次 `executing` 转换时重置为 `0`。每次 Oracle 重试时递增。如果 `oracleRetryCount >= 2` 且解析仍然失败→关闭失败（验证 = 失败）。

**历史文件：** 每个会话将 `compactHistory()` 写入项目根目录中的虚拟文件（`.loop-history-{loopID}.md`）。此文件被附加到每次 `executing` 分派的 `contextFiles` 中。模型可靠地读取文件上下文。

**工作树集成：** 如果 `definition.worktree?.enabled = true`，编排器在分派前创建专用工作树。引擎跟踪 `session.worktreeName`。`done` 时→编排器将工作树合并到主分支。`escalated`/`cancelled` 时→编排器放弃工作树。防止并行循环在相同文件上冲突。通过编排器使用现有的 `using-git-worktrees` 技能。

### 任务 5：工作树集成（延迟——MVP 使用进程内执行）

**文件：** `src/loop/loop-engine.ts`（更新）、`src/loop/worktree-manager.ts`（新）

**目的：** 每个循环的隔离执行环境。防止并行循环修改相同文件。

**接口：**
```typescript
export interface LoopWorktreeConfig {
  enabled: boolean;
  branchName?: string;  // 默认为 "loop-{loopID}"
  mergeOnSuccess: boolean;  // 成功时合并到主分支，失败/取消时放弃
}
```

**握手时机（对隔离至关重要）：**

```
startLoop(definition) 且 worktree.enabled = true
  → 引擎创建会话，设置 session.worktreeName = "loop-{loopID}"
  → 引擎设置 session.worktreeReady = false
  → 引擎触发 onWorktreeCreate(loopID, "loop-{loopID}") 回调
  → 引擎立即返回 loopID（非阻塞）
  ↓
编排器接收回调→通过 using-git-worktrees 技能创建工作树
  ↓
编排器调用 engine.setWorktreeReady(loopID)
  → session.worktreeReady = true
  ↓
引擎分派第一个作业（分派前检查 session.worktreeReady）
```

**如果工作树创建失败：** 编排器带原因调用 `engine.cancel(loopID)`。引擎转换到 `escalated` 状态并报告系统错误，不尝试合并/放弃。

**在终结状态时：**
- `done` → 引擎触发 `onWorktreeMerge(loopID, branchName)`。编排器通过技能合并到主分支。
- `escalated`/`cancelled` → 引擎触发 `onWorktreeAbandon(loopID, branchName)`。编排器通过技能放弃。

**引擎不直接调用 git**——它通过回调（`onWorktreeCreate`、`onWorktreeMerge`、`onWorktreeAbandon`）委托给编排器。

**验证：** `startLoop()` 验证 `executeAgent !== verifyAgent`。如果相等，抛出 `Error('executeAgent and verifyAgent must be different')`。

**注意：** 在 MVP 中，`worktree.enabled = false` 为默认值。工作树隔离是每个 `LoopDefinition` 的可选功能。

### 任务 6：跨循环内存（延迟——MVP 仅使用会话内历史）

**文件：** `src/loop/loop-memory.ts`（新文件）

**目的：** 从先前的循环中学习。跨会话存储成功策略、失败模式和收敛阈值。MVP 采用文件存储（`.loop-memory.md`）。未来：GitHub Issues、数据库。支持学习到的策略和调优的收敛阈值。

**读取时机（首次分派前）：**

```
startLoop(definition) 且 memory.enabled = true
  → 引擎创建会话，设置 session.memoryLoaded = false
  → 引擎读取 storePath（默认为 .loop-memory.md）
  → 如果文件存在且有效：解析 LoopMemoryStore
  → 引擎触发 onMemoryRead(loopID, memory) 回调
  → 编排器调用 engine.setMemoryLoaded(loopID, memory)
  → session.memoryLoaded = true
  ↓
引擎分派第一个作业（分派前检查 session.memoryLoaded）
```

如果内存文件不存在或损坏：引擎触发 `onMemoryRead(loopID, null)`。编排器使用空存储调用 `setMemoryLoaded`。循环在没有先前模式的情况下继续。

**写入时机（终结状态时）：**

```
在 'done' 时：
  → 引擎将新的 LoopPattern 写入存储（目标类型、策略、所需尝试次数、时间戳）
  → 引擎触发 onMemoryWrite(loopID, storePath) 回调
  → 编排器通过 fs 写入文件

在 'escalated' 时：
  → 引擎将新的 FailureRecord 写入存储（目标类型、失败原因、已尝试的内容、occurrences++）
  → 引擎触发 onMemoryWrite(loopID, storePath) 回调
  → 编排器通过 fs 写入文件
```

**编排器执行实际的文件 I/O**——引擎通过回调委托，模式与工作树相同。这使引擎保持为纯编排逻辑。

**未来：** 内存存储可以是 GitHub Issues（基于标签）、数据库或专用文件。MVP 采用文件存储（`.loop-memory.md`）。

**注意：** 在 MVP 中，`memory.enabled = false` 为默认值。跨循环内存在每个 `LoopDefinition` 中可选使用。

### 任务 7：创建 LoopEngine（事件驱动）

**文件：** `src/loop/loop-engine.ts`（新文件）

引擎**不是**过程式 `for` 循环。它是一个事件驱动的状态机，响应 `BackgroundJobBoard` 的终结状态事件。

```typescript
import { LoopSession, type LoopPhase, type LoopDefinition, type AttemptRecord } from './loop-session';
import { BackgroundJobBoard, type BackgroundJobRecord } from '../utils/background-job-board';

export interface LoopEngineCallbacks {
  onLoopComplete?: (loopID: string, success: boolean) => void;
  onEscalated?: (loopID: string, reason: string) => void;
  // 手动验证——编排器向人类展示审查，调用 resolveManualReview
  onManualReview?: (loopID: string, reason: string) => void;
  // 构件管理——编排器拥有文件系统，引擎仅发信号
  onArtifactWrite?: (loopID: string, artifactPath: string) => void;
  // 延迟：onWorktreeCreate, onWorktreeMerge, onWorktreeAbandon
  // 延迟：onMemoryRead, onMemoryWrite
}

export class LoopEngine {
  private sessions: Map<string, LoopSession> = new Map();
  private jobBoard: BackgroundJobBoard;
  private callbacks: LoopEngineCallbacks;
  // 编排器提供的分派回调——引擎不直接访问 SDK
  private dispatch: (agent: string, prompt: string, contextFiles: string[]) => string;

  constructor(jobBoard: BackgroundJobBoard, callbacks: LoopEngineCallbacks, dispatch: (agent: string, prompt: string, contextFiles: string[]) => string);

  startLoop(definition: LoopDefinition): string;
  cancel(loopID: string): void;
  resolveManualReview(loopID: string, passed: boolean, reason?: string): void;
  getSession(loopID: string): LoopSession | undefined;
  listSessions(): LoopSession[];

  private handleTerminalJob(job: BackgroundJobRecord): void;
  private findSessionForJob(taskID: string): LoopSession | undefined;
  private dispatchPhase(session: LoopSession): void;
  private evaluateVerification(session: LoopSession, job: BackgroundJobRecord): void;

  // 上下文压缩
  private writeHistoryFile(session: LoopSession): void;
  private compactHistory(session: LoopSession): string;
}
```

**分层架构：**

```
Layer 0：编排器——加载技能，委托给 LoopEngine，监听回调，处理 Grill 和升级
Layer 1：LoopEngine——事件驱动状态机，分派代理，管理构件，强制执行断路器
Layer 2：专家代理——执行实际工作
  - @fixer、@designer、@explorer、@librarian——根据任务领域执行
  - @oracle、@observer、test——根据任务领域验证
  - @council——仅 Layer 0 升级，绝不在循环内部
技能——指导编排器，从不"亲自"做任何事情
```

**关键设计：**

1. `startLoop(definition)` 是**非阻塞的**——创建会话、验证输入、写入历史文件、分派第一个作业、立即返回 `loopID`。编排器永不挂起。

   **验证：**
   ```typescript
   if (definition.executeAgent === definition.verifyAgent) {
     throw new Error('executeAgent and verifyAgent must be different agents');
   }
   ```
   防止单个代理验证自己的输出（例如 fixer 检查 fixer）。"学生批改自己试卷"的问题通过设计解决了代码循环，但必须对所有循环类型强制执行。

**SuccessCriterion 路由：** 引擎根据 `definition.success.type` 进行路由：
    - `'test'`、`'build'`、`'lint'`、`'command'`、`'fileExists'` → 通过 BackgroundJobBoard 分派给测试运行器代理（或带有专注提示的 `@fixer`）。代理运行命令，评估退出码或文件是否存在。引擎评估结果——无需 LLM 参与。
    - `'oracle'` → 分派给 Oracle，解析 JSON 验证结果
    - `'observer'` → 分派给 Observer，解析 JSON 验证结果
    - `'manual'` → 引擎触发 `onManualReview`，等待 `resolveManualReview`
    这使得引擎可扩展——可以添加新的成功标准类型而无需更改引擎的核心逻辑。

2. 引擎注册为 `BackgroundJobBoard` 上唯一的终结状态监听器。所有作业完成都通过 `handleTerminalJob()` 路由。

3. 会话查找：`findSessionForJob(taskID)`——会话跟踪 `activeJobID`，将作业事件路由到正确的会话。

4. 阶段转换由作业终结状态驱动，而非显式循环控制：

```
作业完成（executing）→ currentPhase = 'verifying' → 分派 verifyAgent
作业完成（verifying）→ evaluateVerification()
                              → 通过？→ 'done' → 清理 → onLoopComplete
                              → 未通过且可重试 → 'executing'
                                → oracleRetryCount = 0
                                → writeHistoryFile() → 分派 executeAgent（重试）
                              → 未通过且不可重试 → 'escalated' → 清理 → onEscalated
作业完成（cancelled）→ 'cancelled' → 清理 → onLoopComplete(false)
作业完成（error）    → handleFailure() → 可能升级
```

5. **没有 `improving` 阶段**——`@oracle` 严格验证（返回 `passed: false, reason: "X"`）。`@fixer` 使用 `compactHistory()` 从 `.loop-history-{loopID}.md` + 失败原因作为输入进行自我修正。没有中间策略师。

6. **上下文注入**——文本历史和可视化构件分开处理：

   **`.loop-history-{loopID}.md`**——所有循环类型的文本压缩：
   ```typescript
   private writeHistoryFile(session: LoopSession): void {
     const content = this.compactHistory(session);
      // 写入 session.historyFilePath（项目根目录中的 .loop-history-{loopID}.md）
   }

    private compactHistory(session: LoopSession): string {
      if (session.history.length === 0) return '';
      const lines = session.history.map((a, i) => {
        const outcome = a.verificationResult.passed
          ? 'PASS'
          : `FAIL: ${a.verificationResult.reason}`;
        const artifacts = a.artifactPaths?.length
          ? ` → artifacts: ${a.artifactPaths.join(', ')}`
          : '';
        return `[Attempt ${i + 1}] ${outcome}${artifacts}`;
      });
      return `# Loop Attempt History\n\n${lines.join('\n')}\n`;
    }
   ```

**Observer 构件传递：** 对于 UI 循环，`verifyAgent = 'observer'`，执行代理将可视化构件写入路径。引擎触发 `onArtifactWrite(loopID, artifactPath)`，以便编排器管理构件生命周期。引擎不拥有文件系统构件——仅在写入时发信号。

**手动验证：** 当 `success.type = 'manual'` 时，引擎转换到 `verifying` 但**不**分派 verifyAgent。而是触发 `onManualReview(loopID, reason)` 并停止。会话等待。编排器向人类展示审查。人类响应→编排器调用 `engine.resolveManualReview(loopID, passed, reason)`。引擎恢复：`passed` → `done`，`!passed` → 重试或升级。

    **循环内部没有 Council**——Council 的 360 秒以上延迟会阻塞快速的 `executing ↔ verifying` 振荡。Council 仅保留用于 Layer 0 升级。

7. 硬断路器：当 `attempts >= maxAttempts` 且验证失败时→`escalated`。循环停止分派。`onEscalated` 回调触发。

8. 收敛信号：在分派重试前，引擎检查 `jobBoard.hasConvergenceSignals()`。如果超过阈值→立即 `escalated`，无论尝试次数如何。

9. **分派失败处理**——在 `dispatchPhase()` 周围使用 `try/catch`：
   ```typescript
   private dispatchPhase(session: LoopSession): void {
     try {
       // registerLaunch() 和作业分派
     } catch (error) {
       session.currentPhase = 'escalated';
       this.callbacks.onEscalated?.(session.loopID, `Dispatch failed: ${error}`);
       return;
     }
   }
   ```
   如果分派抛出异常（代理 API 宕机、token 限制超出等）→ 立即 `escalated` + 附带系统错误的 `onEscalated`。无孤立会话。

10. **取消生命周期**——`cancelled` 是一个独立的终结状态，不是错误：
    ```typescript
    private handleTerminalJob(job: BackgroundJobRecord): void {
      const session = this.findSessionForJob(job.taskID);
      if (!session) return;

      if (job.state === 'cancelled') {
        // 安静关闭——无升级，无错误递增
        session.currentPhase = 'cancelled';
        session.activeJobID = undefined;
        this.cleanupSession(session);  // 删除 artifactDir 和 historyFile
        this.callbacks.onLoopComplete?.(session.loopID, false);
        return;
      }

      if (job.state === 'error') {
        // 视作验证失败——递增错误，可能升级
        this.handleFailure(session, job);
        return;
      }

      // job.state === 'completed' → 正常阶段转换
      this.handleTerminalJobCompleted(session, job);
    }
    ```
    `cancel(loopID)` 在作业上设置 `cancellationRequested`，触发 `cancelled` 状态。引擎捕获它，转换到 `cancelled` 终结状态，清理，触发 `onLoopComplete(false)`（不是 `onEscalated`）。

11. **Oracle JSON 解析失败的重试包装器**——`oracleRetryCount` 持久化在 session 中：
    ```typescript
    private evaluateVerification(session: LoopSession, job: BackgroundJobRecord): void {
      const result = this.tryParseVerification(job.resultSummary);
      if (result !== null) {
        this.transitionToNextPhase(session, result);
        return;
      }

      // 解析失败
      if (session.oracleRetryCount < 1) {
        session.oracleRetryCount++;
        this.dispatchPhase(session);  // 重新发送给 Oracle
        return;
      }

      // 重试次数用尽 → 关闭失败
      session.oracleRetryCount = 0;
      this.transitionToNextPhase(session, { passed: false, reason: 'Verification output unparseable after retry' });
    }
    ```
    `oracleRetryCount` 在每次 `executing` 转换时重置为 `0`（而非在解析成功时）。最多 1 次重试（如果 count == 0，即首次失败时重试）。处理 12.5% 的 Oracle 错误率而不会无限循环。

12. **会话清理**——防止内存泄漏：
    ```typescript
    private cleanupSession(session: LoopSession): void {
       // 删除 .loop-history-{loopID}.md
      fs.unlinkSync(session.historyFilePath);
      // 编排器通过 onArtifactWrite 跟踪处理构件清理
    }
    ```
    在终结状态时调用：`done`、`escalated`、`cancelled`。在 `cancel(loopID)` 时也调用。引擎仅管理 `.loop-history-{loopID}.md`——编排器拥有构件文件系统生命周期。

    **"修改定义并重试"** 在 `escalated` 期间：人类决定修改并重试→引擎**不**重用该会话。而是：
    1. 调用 `cancel(loopID)` → 触发 `cancelled` 清理
    2. 调用 `startLoop(newDefinition)` → 全新 `loopID`
    这样可以确保失败循环中的陈旧状态不会泄漏到重试中。

**结构化验证解析**（替换脆弱的正则表达式）：

Oracle 必须使用返回 JSON 的工具。工具 schema：
```typescript
const verifyTool = {
  name: 'verify',
  description: 'Structured verification result',
  inputSchema: {
    type: 'object',
    properties: {
      passed: { type: 'boolean' },
      reason: { type: 'string' },
      suggestedFix: { type: 'string' }
    },
    required: ['passed', 'reason']
  }
};
```

引擎读取 `job.resultSummary` 作为 JSON：
```typescript
private tryParseVerification(raw: string | undefined): VerificationResult | null {
  try {
    const parsed = JSON.parse(raw ?? '{}');
    return {
      passed: Boolean(parsed.passed),
      reason: String(parsed.reason ?? ''),
      suggestedFix: parsed.suggestedFix ? String(parsed.suggestedFix) : undefined
    };
  } catch {
    return null;  // 解析失败，重试包装器处理
  }
}
```

**没有正则匹配**——如果 Oracle 返回有效 JSON，解析成功。如果否，重试一次。如果仍然失败，关闭失败（非开放）。

### 任务 8：创建循环工程技能

**文件：** `src/skills/loop-engineering/SKILL.md`（新文件）

技能指导编排器——它从不"亲自"做任何事情。编排器遵循技能的指导。

两部分：

**Grill（人类访谈）——编排器遵循以下指令：**
- 进行对话以定义 `LoopDefinition` 字段
- 问题：目标、成功标准、最大尝试次数、首选代理、上下文文件
- 输出结构化 JSON 传递给 `loopEngine.startLoop()`

**循环监视器——编排器遵循以下指令：**
- 监听引擎回调（`onLoopComplete`、`onEscalated`）
- 向人类显示当前状态、尝试次数、验证结果
- 在 `onEscalated` 时——向人类展示解决方案选项，等待指示
- 在人类干预时（取消、强制通过、修改定义）——调用相应的引擎方法

**技能不执行以下操作：**
- 不直接调用 `loopEngine`——编排器执行此操作
- 不分派代理——引擎执行此操作
- 不评估验证——引擎执行此操作（通过 JSON 解析）
- 不管理状态——引擎执行此操作

### 任务 9：注册 /loop 命令

**步骤 A：** 研究 `/deepwork` 注册模式：
```bash
grep -r "deepwork" src/ --include="*.ts"
```

**步骤 B：** 按照相同模式创建 `src/tools/loop-command.ts`。

**步骤 C：** 在 `src/index.ts` 中其他命令注册的位置注册。

### 任务 10：添加测试

**文件：**（在实现旁创建新的测试文件）

- `src/loop/loop-session.test.ts`——状态机转换、转换强制、尝试记录
- `src/loop/loop-engine.test.ts`——事件驱动流程、作业完成处理、收敛升级、上下文压缩、分派失败处理

---

## PR 策略

**双 PR 方法：**

**PR 1——收敛信号（BackgroundJobBoard 扩展）**
- 仅任务 1、2、3
- 使用 `totalErrors`、`timeoutCount`、`lastErrorAt` 扩展 `BackgroundJobRecord`
- 向 `BackgroundJobBoard` 添加收敛辅助方法
- 将事件管道升级为回调数组
- **命名：** 使用 `totalErrors`（而非 `errorCount`）——与 LoopEngine 规范对齐
- **范围规则：** `cancelled` 不递增 `totalErrors`——安静的终结状态，而非错误
- 现在即可打开

**PR 2——循环引擎（完整运行时编排）**
- 任务 4、7、8、9、10
- `LoopSession` + `LoopEngine` 事件驱动状态机
- `SuccessCriterion` 路由（test/build/lint 直接评估，oracle/observer 分派，manual 等待人类）
- 技能 + `/loop` 命令
- 测试
- 依赖 PR 1 先合并

**不在 MVP PR 中（已设计但延迟）：**
- **工作树隔离**——在任务 5 中设计，延迟到 MVP 后。编排器使用 `using-git-worktrees` 技能。引擎通过回调委托工作树生命周期。防止并行循环文件冲突。
- **跨循环内存**——在任务 6 中设计，延迟到 MVP 后。`.loop-memory.md` 文件存储（MVP）。未来：GitHub Issues、数据库。支持学习到的策略和调优的收敛阈值。

**尚未设计（延迟）：**
- 触发器自动化（cron、webhooks）——`LoopTrigger` 接口已定义但 MVP 中仅实现 'manual'
- 模糊验证——Oracle 仅返回布尔值；无参与度指标或内容质量评分
- MCP 连接器（GitHub Issues、Slack、Sentry）——无外部集成

这些是 MVP 循环工程与完全理论合规之间的剩余差量（6 个构建块）。

---

## 未来扩展（延迟——不在 MVP 中）

这些功能已延迟。接口将在实现开始时定义。

- **工作树隔离**——每个 LoopDefinition 可选，使用 `using-git-worktrees` 技能。防止并行循环文件冲突。
- **跨循环内存**——`.loop-memory.md` 文件存储。从先前的循环中学习：成功策略、失败模式、调优的收敛阈值。
- **触发器自动化**——cron、webhook、事件驱动调用。`LoopTrigger` 接口在阶段 4 定义。

### LoopMemoryConfig
```typescript
// 跨循环内存存储
export interface LoopMemoryConfig {
  enabled: boolean;
  storePath: string;  // 默认为项目根目录中的 .loop-memory.md
}
```
实现时：将 `memory: LoopMemoryConfig` 添加到 `LoopDefinition`，将 `memoryLoaded` 添加到 `LoopSession`，将 `onMemoryRead/Write` 回调添加到 `LoopEngineCallbacks`。

---

## 文件摘要

| 文件 | 操作 |
|------|--------|
| `src/utils/background-job-board.ts` | 修改——收敛信号、辅助方法、事件管道 |
| `src/loop/loop-session.ts` | 创建——状态机类（二进制振荡、worktreeName、oracleRetryCount） |
| `src/loop/loop-engine.ts` | 创建——事件驱动编排 |
| `src/loop/worktree-manager.ts` | 创建——工作树生命周期（创建/合并/放弃，延迟） |
| `src/loop/loop-memory.ts` | 创建——跨循环内存存储（读/写模式，延迟） |
| `src/skills/loop-engineering/SKILL.md` | 创建——Grill + Monitor 提示 |
| `src/tools/loop-command.ts` | 创建——命令定义 |
| `src/index.ts` | 修改——注册 /loop 命令 |
| `src/loop/loop-session.test.ts` | 创建——测试 |
| `src/loop/loop-engine.test.ts` | 创建——测试 |

---

## 验证命令

实现后：
```bash
bun run typecheck
bun run check:ci
bun test
```

---

## 依赖

- `BackgroundJobBoard`——已存在，通过收敛信号和事件管道扩展
- 代理分派——council/ 中的现有模式
- 技能基础设施——src/skills/ 中的现有模式
- Oracle 结构化输出工具——`src/tools/` 中的新工具定义（或复用现有）

---

## 不在此范围

- **工作树隔离**——延迟（可防止并行循环文件冲突）
- **跨循环持久化内存**——延迟（历史随会话消亡）
- **触发器自动化**——MVP 中仅手动 `/loop` 调用（无 cron/webhooks）
- **模糊验证**——Oracle 仅返回布尔值（无参与度指标）
- **MCP 连接器**——无 GitHub Issues、Slack、Sentry 集成
- **持久化**——MVP 仅内存
- **新钩子或基础设施**——超出编排接线范围
- **可视化**——超出技能提示范围
- Layer 1（运行时）始终强制执行约束——引擎层中没有"信号非约束"

**信号与约束的区别：**
- `BackgroundJobRecord` 收敛信号（`totalErrors`、`timeoutCount`）→"信号非约束"——通过 `formatForPrompt()` 警告 LLM，由 LLM 决定
- `LoopEngine` 断路器→硬约束——`escalated` 状态被强制执行，而非信号化

---

## 研究验证（2026 年 6 月）

循环工程规范和计划已针对实际实现进行了验证：

- **autoresearch**（Karpathy）：确认 MVP 范围——技能 + 执行器 + git 历史是经过验证的最小方案。我们的 LoopEngine + 技能 + `.loop-history-{loopID}.md` 直接镜像此模式。
- **Claude Code 社区**：`while true` 循环在 CLAUDE.md 中是最常见的采用模式。我们的 `/loop` 命令形式化了用户已经在手动执行的操作。
- **Ralph**（Simon Willison）：最简单的入门方式——markdown 文件中的代理循环。验证了技能优先方法（非基础设施优先）是正确的切入点。

**对计划的影响：** 无需更改。5 阶段路线图（运行时引擎→循环技能→例程集成→触发器→持久化内存）与已验证的采用曲线相匹配。阶段 1-2（MVP）是价值所在。

**已识别的风险：** autoresearch 显示，手动验证（人类参与循环）对自主循环来说通常"足够好"。我们规范中的自动验证（@oracle/@observer）是一个差异化优势，但不应该是阻塞因素——MVP 可以以手动验证作为备选的 SuccessCriterion 类型发布。
