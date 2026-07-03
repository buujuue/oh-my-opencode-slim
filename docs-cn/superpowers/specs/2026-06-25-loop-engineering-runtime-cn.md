> 本文由 Claude Code 自动翻译生成

# 循环工程——运行时优先设计

## 核心洞察

循环引擎是**编排层面的接线**，而非提示工程。

**指导原则：**
> **运行时拥有控制流。LLM 拥有策略。**

运行时决定：下一个状态是什么、何时进行验证、成功标准是否通过、是否允许再次迭代、何时应用升级策略。LLM 决定：如何解决问题、如何在反馈后调整、下一步要尝试什么实现策略。

**核心设计原则：**
> **验证是循环工程的中心——而非执行。**

重试、失败、警告、错误计数、超时都是**升级信号**，而非循环本身。循环是 `目标 → 执行 → 验证 → 目标是否满足？` 其他一切都依附于此。

**机制与策略分离：**
引擎实现 `verify()`。策略（maxAttempts、升级目标、人工关卡）被外部化。这使运行时保持通用且可跨领域（代码、文档、研究、规划）扩展。

```
Layer 0（编排器）：触发器、Grill、升级处理
Layer 1（LoopEngine）：执行分派、验证解析、状态转换、断路器
Layer 2（代理/技能）：执行工作、验证输出、技能指令
```

编排器委托给引擎。引擎分派代理。技能指导编排器——它从不直接行动。

## 架构

### 三层设计

```
Layer 0：编排器——运行一切的运行时
  - 加载并遵循技能指令
  - 委托给 LoopEngine
  - 通过 Grill 访谈收集 LoopDefinition
  - 监听引擎回调（onLoopComplete、onEscalated）
  - 处理面向人类的部分（Grill、升级 UI）
  - 仅在 Layer 0 升级时分派 @council（绝不在循环内部）
  - 在循环期间从**不分派**专家代理——引擎通过 BackgroundJobBoard 分派
  - 向引擎提供 `dispatch(agent, prompt, contextFiles)` 回调用于代理生成

Layer 1：LoopEngine——编排逻辑，框架拥有
  - 位置：`src/loop/loop-engine.ts`（而非 src/council/）
  - 事件驱动状态机
  - 通过编排器提供的回调分派代理（非直接 SDK 访问）
  - 拥有阶段转换和验证解析
  - 通过 .loop-history-{loopID}.md 管理上下文压缩
  - 管理会话构件目录以传递可视化构件
  - 强制执行硬断路器（escalated 状态）
  - 使用 try/catch → escalated 处理分派失败
  - 包装 Oracle 验证，在 JSON 解析失败时重试

Layer 2：专家代理——执行实际工作
  - @fixer、@designer——执行实现任务
  - @explorer、@librarian——执行研究/收集循环
  - @oracle——严格验证（返回 JSON，而非策略）
  - @observer——视觉验证（从会话目录读取构件）
  - test——自动验证（退出码解析）
  - @council——仅 Layer 0 升级（不在循环内部）
  - 技能——指导编排器，从不"亲自"做任何事情
```

---

## 运行时循环引擎

### LoopSession 状态机

**二进制振荡**——没有规划或改进阶段：

```
状态：executing | verifying | done | escalated | cancelled

转换：
  executing  → verifying    （作业完成时）
  executing  → escalated    （分派/执行错误时——API 宕机、token 限制超出等）
  verifying  → done         （验证通过时）
  verifying  → executing    （验证失败，尝试次数 < maxAttempts 时）
  verifying  → escalated    （验证失败，尝试次数 >= maxAttempts 时）
  *          → cancelled    （手动取消或作业取消状态时）
  done       → （终结）
  escalated  → （终结）
  cancelled  → （终结）
```

**`oracleRetryCount` 生命周期：** 每次 `executing` 转换时重置为 `0`。Oracle 重试时递增。最多 1 次重试（如果 count == 0，即首次失败时重试）。如果第二次解析失败→关闭失败。

**设计决策：**
- `planning` 已移除——`LoopDefinition` 在 Grill 阶段已完全形成。循环从 `executing` 开始，立即分派 executeAgent。
- `improving` 已移除——`@oracle` 严格验证。`@fixer` 使用 `.loop-history.md` + 失败原因自我修正。
- `executing` 和 `verifying` 之间的二进制振荡是完整的状态机。
- `cancelled` 是一个独立的终结状态，不是错误——无 `onEscalated` 回调，安静清理。
- **相同代理约束：** `executeAgent` 和 `verifyAgent`**必须**不同。在 `startLoop()` 时验证，如果相等则抛出。这防止了所有循环类型（不限于代码循环）的"学生批改自己试卷"问题。

**上帝对象风险：** `LoopEngine` 中的每项责任都必须可表达为**状态转换**、**事件**或**策略**。如果某项责任无法以这种方式表达，它属于别处（编排器、外部策略存储、专用服务）。这保持引擎的可测试性和可维护性。

### 关键原语

**1. LoopDefinition**（Grill 输入）
```typescript
// 成功标准——运行时一等类型
// 运行时尽可能直接评估。仅主观标准交由 Oracle。
type SuccessCriterion =
  | { type: 'test'; command: string }                         // 退出码 0 = 通过
  | { type: 'build'; command: string }                        // 退出码 0 = 通过
  | { type: 'lint'; command: string }                         // 退出码 0 = 通过
  | { type: 'fileExists'; path: string }                      // 文件存在 = 通过
  | { type: 'command'; command: string; expectExitCode?: number }  // 可定制
  | { type: 'oracle' }                                        // Oracle 返回结构化 JSON（主观）
  | { type: 'observer' };                                     // Observer 读取可视化构件（主观）
  | { type: 'manual' };                                       // 人类审查并决定

// MVP 实现：'test', 'oracle', 'observer', 'manual'。其他延迟。

interface LoopDefinition {
  goal: string;
  successCriteria: string;         // 人类可读描述（由 oracle/observer 使用）
  success: SuccessCriterion;       // 机器可评估的成功标准
  maxAttempts: number;              // 默认 3
  // executeAgent 根据任务领域动态选择
  executeAgent: 'fixer' | 'designer' | 'explorer' | 'librarian';
  // verifyAgent 根据任务领域动态选择
  // 注意：'council' 不是循环内的 verifyAgent——Layer 0 升级专用
  verifyAgent: 'oracle' | 'observer' | 'test';
  // 约束：executeAgent 和 verifyAgent 必须是不同的代理
  // 验证：startLoop() 在 executeAgent === verifyAgent 时抛出
  // 路由：当 success.type 为 test/build/lint/command/fileExists 时，引擎直接运行命令（无需代理分派）。
  //        仅当 success.type 为 oracle 或 observer 时才使用 verifyAgent。
  contextFiles?: string[];
  // trigger, worktree, memory：延迟至未来扩展（见下文）
}
```

**2. AttemptRecord**（每次尝试）
```typescript
interface AttemptRecord {
  attemptNumber: number;
  executionResult: string;
  verificationResult: VerificationResult;
  artifactPaths?: string[];  // 执行阶段的可视化构件（用于 UI 循环）
}
```

**3. VerificationResult**（框架拥有，非 LLM 观点）
```typescript
type VerificationResult =
  | { passed: true; reason: string }
  | { passed: false; reason: string; suggestedFix?: string };
```

### 收敛信号（来自 #611）

循环内的升级原语，而非循环工程的基础：

- `totalErrors`——所有尝试中累积的错误数（`cancelled` 时不递增）
- `timeoutCount`——连续超时次数，`completed` 时重置为 0
- `lastErrorAt`——最后一次错误的时间戳

**在架构中的位置：**
```
LoopEngine
├── 目标
├── 执行
├── 验证  ← 验证是中心
├── 状态
└── 升级
      └── 收敛信号（#611）
```

错误跟踪是**升级的实现细节**，而非基础。验证是循环工程的中心。

**收敛信号范围：** 信号适用于 `error` 和 `timeout` 状态。`cancelled` 状态是安静的终结状态——它不递增错误计数器。这防止了用户有意取消时产生噪音升级。

**信号计算：** 收敛信号根据 `BackgroundJobRecord` 状态转换计算，而非显式标志：
- `totalErrors`——当作业状态转换到 `error` 时递增
- `timeoutCount`——当状态更新中 `timedOut === true` 时递增；`completed` 时重置为 0
- `lastErrorAt`——最后一次 `error` 状态转换的时间戳

这避免了在状态输入上添加冗余的 `isError`/`isTimeout` 字段——状态机已传达此信息。

当收敛信号超过阈值时：
→ 转换到 `escalated` 状态
→ 电路闭合，需人工介入

**信号与约束的区别：**
- `BackgroundJobRecord` 收敛信号 →"信号非约束"——通过 `formatForPrompt()` 警告 LLM，由 LLM 决定
- `LoopEngine` 断路器（`escalated` 状态）→ 硬约束——强制执行，非信号化

### 会话清理

为防止多个循环间出现 `/tmp/` 内存泄漏：

- **终结状态触发清理：** 当状态转换到 `done`、`escalated` 或 `cancelled` 时，引擎同步删除：
  - `.loop-history-{loopID}.md`（包含 loopID 以防止并发循环冲突）

- **构件清理由编排器拥有：** 引擎不管理构件目录。编排器通过 `onArtifactWrite` 回调跟踪构件路径并独立处理清理。

- **取消也触发清理：** 如果用户触发 `cancel(loopID)`，引擎转换到 `cancelled`，清理，触发 `onLoopComplete(false)`（非 `onEscalated`）。安静关闭——无错误升级。

- **"修改定义并重试"在 `escalated` 期间：** 人类决定修改并重试→引擎**不**重用该会话。而是：
  1. 调用 `cancel(loopID)` → 触发 `cancelled` 清理
  2. 调用 `startLoop(newDefinition)` → 全新 `loopID`
  这样可以确保失败循环中的陈旧状态不会泄漏到重试中。

### 通过 .loop-history.md 和会话构件目录进行上下文压缩

文本历史和可视化构件分开处理：

**`.loop-history-{loopID}.md`**——所有循环类型的文本压缩：

写入项目根目录，在每次重试前。附加到 `contextFiles`，使代理将其作为文件上下文读取，而非作业描述噪音。文件名包含 loopID 以防止并发循环冲突。

```typescript
function compactHistory(history: AttemptRecord[]): string {
  const lines = history.map((a, i) => {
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

**会话构件目录**——用于 Observer 可视化构件传递（Designer → Observer）：

```
/tmp/loop-{loopID}/
  history.md           # compactHistory 输出
  artifact-1.png       # Designer 的截图
  artifact-2.png       # 另一张截图
```

Designer 在 `executing` 期间将可视化构件写入 `session.artifactDir`。构件路径包含在 `resultSummary` 或 `BackgroundJobRecord` 的专用 `artifacts` 字段中。

引擎从已完成的作业读取构件路径，将其包含在 Observer 的 `contextFiles` 中用于 `verifying`。Observer 从会话目录读取构件作为文件上下文——与文本文件相同的机制，对多模态模型可靠工作。

**为什么用文件上下文而非作业描述：**
- 模型针对读取文件上下文进行了优化
- `.loop-history.md` 跨作业持久化，可靠可用
- 会话构件目录按循环隔离，无冲突风险
- 预置到作业描述中可能被当作噪音忽略

### 触发器架构

**MVP 范围：** 仅实现 `manual`（`/loop` 命令）。触发器类型（`schedule`、`webhook`、`event`）将在阶段 4 实现自动化时定义。

**工作树隔离和跨循环内存**延迟至未来扩展。参见下方"未来扩展"部分获取接口定义和实现说明。

### 分派失败处理

如果 `dispatchPhase()` 抛出异常（代理 API 宕机、token 限制超出等）：

```typescript
try {
  // registerLaunch() + dispatch
} catch (error) {
  session.currentPhase = 'escalated';
  callbacks.onEscalated?.(loopID, `Dispatch failed: ${error}`);
  return;
}
```

无孤立会话。分派失败 → `escalated` + 附带系统错误的 `onEscalated`。

### 编排流程（事件驱动）

```
用户调用 /loop
  ↓
编排器加载循环工程技能
  ↓
编排器遵循技能的 Grill 指令 → 通过对话收集 LoopDefinition
  ↓
编排器调用 loopEngine.startLoop(definition)
  → 引擎验证：executeAgent !== verifyAgent（相等时抛出）
  → 引擎创建 LoopSession（阶段：executing，尝试次数：1）
  → 引擎写入空 .loop-history.md
  → 引擎分派 executeAgent（执行作业）
  → 立即向编排器返回 loopID（非阻塞）
  ↓
BackgroundJobBoard.runJob(executing)
  ↓
作业完成 → LoopEngine.handleTerminalJob()
  → 路由：findSessionForJob(taskID)
  → currentPhase = 'verifying' → 根据 definition.success.type 分派：
      → 'test'/'build'/'lint'/'command'/'fileExists'：直接运行命令，评估退出码
      → 'oracle'：分派给 Oracle，解析 JSON 验证
      → 'observer'：分派给 Observer，解析 JSON 验证
  ↓
作业完成 → LoopEngine.handleTerminalJob()
  → 引擎评估结果（JSON 解析 + 对 oracle/observer 解析失败时重试）
  → 通过？→ phase = 'done'
  → 未通过 && 可重试：
      → attempts++
      → writeHistoryFile() → .loop-history.md 含 compactHistory()
      → phase = 'executing' → 分派 executeAgent（带历史上下文重试）
  → 未通过 && 不可重试 → phase = 'escalated'（电路闭合）
      → 引擎触发 onEscalated
  ↓
... 继续事件驱动直至 done/escalated/cancelled ...
  ↓
升级时 → 编排器分派 @council（Layer 0 升级）→ 人类审查 → 决定下一步行动
取消时 → 清理 → onLoopComplete(false)
```

---

## 技能层

### 循环工程技能

位置：`src/skills/loop-engineering/SKILL.md`

技能指导编排器——它从不"亲自"做任何事情。

**编排器遵循技能的 Grill 指令：**
- 进行对话以定义 `LoopDefinition` 字段
- 问题：目标、成功标准、约束、首选代理、最大尝试次数
- 输出结构化 JSON 传递给 `loopEngine.startLoop()`

**编排器遵循技能的循环监视器指令：**
- 监听引擎回调（`onLoopComplete`、`onEscalated`）
- 向人类显示当前状态、尝试次数、验证结果
- 在 `onEscalated` 时——向人类展示解决方案选项，等待指示
- 在人类干预时（取消、强制通过、修改定义）——调用相应的引擎方法

**技能不执行以下操作：**
- 不直接调用 `loopEngine`——编排器执行此操作
- 不分派代理——引擎执行此操作
- 不评估验证——引擎执行此操作（通过 JSON 解析）
- 不管理状态——引擎执行此操作

---

## 与 BackgroundJobBoard 的交互

- 每次尝试的阶段（`executing`、`verifying`）作为独立的 `BackgroundJob` 记录运行
- `BackgroundJobRecord` 扩展了收敛信号：
  - `totalErrors`——仅在 `error` 状态时递增（不在 `cancelled` 时）
  - `timeoutCount`——在 `timeout` 时递增，`completed` 时重置为 0
  - `lastErrorAt`——最后一次错误的时间戳

- **注意：** `cancelled` 是安静的终结状态——它不递增 `totalErrors` 或触发 `onEscalated`。这防止了用户有意取消时产生噪音升级。

- `BackgroundJobBoard` 事件管道更新为支持多个终结状态监听器（回调数组替代单一监听器）

- `LoopSession` 拥有阶段转换。作业只知道 `running`、`completed`、`error`、`cancelled`。没有循环状态污染作业原语。

- `.loop-history.md` 由引擎写入，包含在 `executing` 分派的 `contextFiles` 中

---

## 验证实现

验证由 `SuccessCriterion.type` 驱动。引擎路由到相应的评估器：

### 自动验证（运行时评估，无需 LLM）

**`{ type: 'test' | 'build' | 'lint' | 'command' | 'fileExists' }`：**
1. 引擎通过 BackgroundJobBoard 分派给测试运行器代理（或带专注提示的 `@fixer`）
2. 代理运行命令，评估退出码或文件是否存在
3. 代理返回结构化结果：`{ passed: boolean, reason: string }`
4. 引擎评估结果——无需 LLM 参与。确定性。快速。

这与 oracle/observer 使用相同的分派机制。引擎不直接执行命令——它委托给有 shell 访问权限的代理。

### 主观验证（基于 LLM）

**`{ type: 'oracle' }`：**
1. 引擎使用 `verifyTool`（结构化 JSON 输出）分派给 Oracle
2. Oracle 返回 `{ passed: boolean, reason: string, suggestedFix?: string }`
3. 引擎解析 JSON——如果解析失败且 `oracleRetryCount < 1`，重新分派一次
4. 如果第二次解析失败→关闭失败（验证 = 失败）

**`oracleRetryCount` 生命周期：** 持久化在 `LoopSession` 中。每次 `executing` 转换时重置为 `0`。最多 1 次重试，防止 Oracle 持续返回格式错误的 JSON 时发生无限循环。

**Oracle 严格是验证者，而非策略师。** Oracle 返回 `passed: false, reason: "X"`。引擎获取失败原因 + `compactHistory()` 并分派 `@fixer` 自我修正。验证失败和重试之间没有中间代理。

**`{ type: 'observer' }`：**
1. 引擎触发 `onArtifactWrite(loopID, path)`，以便编排器跟踪构件位置
2. 引擎将构件路径包含在 Observer 的 `contextFiles` 中用于 `verifying`
3. Observer 通过 `verifyTool` 返回结构化 JSON（与 oracle 相同）
4. 引擎解析结果，应用与 oracle 相同的重试逻辑

**Observer 构件传递：** 编排器拥有文件系统构件生命周期。引擎仅在写入构件时发信号（`onArtifactWrite`）。这防止构件管理膨胀引擎的职责。

**`{ type: 'manual' }`：**
1. 引擎转换到 `verifying` 阶段
2. 引擎触发 `onManualReview(loopID, reason)` 回调
3. 引擎停止分派——会话进入等待状态（阶段保持 `verifying`，无活跃作业，**不创建 BackgroundJob**）
4. 编排器向人类展示审查请求
5. 人类通过编排器响应通过/失败 → 编排器调用 `engine.resolveManualReview(loopID, passed, reason)`
6. 引擎恢复：`passed` → `done`，`!passed` → 根据尝试次数重试或升级

**手动验证是最简单的入门方式。** 无需 LLM 参与。人类决定。经 autoresearch 验证——Karpathy 的整个循环就是手动检查。在自动验证不值得设置成本时使用，或者在提交验证标准前想亲自检查结果时使用。

**手动验证不创建 BackgroundJob。** BackgroundJobBoard 仅跟踪正在运行的作业。手动审查是引擎级别的等待状态，而非作业。

### Council——仅 Layer 0 升级

**Council 不是循环内部的 verifyAgent。** Council 的 360 秒以上延迟会阻塞快速的 `executing ↔ verifying` 振荡。

Council 保留用于 Layer 0 升级：当 `escalated` 触发时，编排器分派 Council 综合所有先前的失败并制定宏观策略。人类审查 Council 的输出并决定下一步行动（使用修改后的定义启动新循环、放弃或手动干预）。

**在 `escalated` 时：**
1. 引擎触发 `onEscalated(loopID, reason)`
2. 编排器向人类展示选项：
   - "修改定义并重试"→ 启动新循环（取消当前，调用 `startLoop(newDefinition)`）
   - "升级至 Council"→ 编排器分派 @council 进行宏观策略制定
   - "放弃"→ 编排器调用 `cancel(loopID)`，清理触发，循环结束

---

## 已存在的 vs 需要构建的

### 已存在（Layer 0）
- 编排器——已运行技能，委托给组件
- `/loop` 命令槽——可供注册
- @council——可用于 Layer 0 升级

### 已存在（Layer 1）
- `BackgroundJobBoard`——状态跟踪，事件监听器钩子
- `setTerminalStateListener`——单一监听器接口（可能需要升级为回调数组）

### 已存在（Layer 2）
- `@fixer`、`@oracle`、`@council`、`@explorer` 代理
- `@designer`、`@observer`——可用于 UI 循环
- `@librarian`——可用于研究循环
- 技能基础设施

### 需要构建（PR 1——收敛信号）
1. `BackgroundJobRecord` 扩展了 `totalErrors`、`timeoutCount`、`lastErrorAt`
2. `BackgroundJobBoard` 上的收敛辅助方法
3. BackgroundJobBoard 回调数组（如果需要多监听器）

### 需要构建（PR 2——循环引擎）
4. `LoopSession` 状态机类（二进制振荡、oracleRetryCount、清理）
5. `LoopEngine` 事件驱动编排（取消生命周期、清理例程）
6. `writeHistoryFile()` 和 `compactHistory()` 用于 `.loop-history.md`
7. `SuccessCriterion` 路由——test/build/lint/command/fileExists 直接评估；oracle/observer 分派
8. Oracle 的结构化验证工具（带重试包装器）
9. `onArtifactWrite` 回调用于编排器拥有的构件生命周期
10. `src/skills/loop-engineering/SKILL.md`（Grill 访谈 + 循环监视器）
11. `/loop` 命令注册
12. 测试：状态转换、重试逻辑、取消生命周期、清理、SuccessCriterion 路由

---

## 不在此范围（MVP）

- **工作树隔离**——延迟至未来扩展。MVP 使用进程内执行。
- **跨循环内存**——延迟至未来扩展。MVP 仅使用会话内历史。
- **触发器自动化**——延迟至未来扩展。MVP 仅 'manual'（`/loop` 命令）。
- **模糊验证**——SuccessCriterion 仅支持二元结果。无参与度指标或内容质量评分。
- **Token 预算/成本控制**——`maxAttempts` 限制迭代次数但不限制每次迭代的 token 消耗。延迟至 MVP 后。
- **MCP 连接器**——无 GitHub Issues、Slack、Sentry 集成
- 持久化层（会话仅内存；`.loop-history.md` 文件存储）
- 超出编排接线范围的新钩子或基础设施
- 超出技能提示范围的可视化/监控
- Layer 1 始终强制执行约束——引擎层中没有"信号非约束"理念

**完全理论合规**需要所有 6 个构建块：
1. 触发器（cron、webhooks、events）——延迟
2. 工作树隔离——延迟
3. 执行（已覆盖）——完成
4. 验证（模糊路径）——延迟
5. 内存（跨循环）——延迟
6. 连接器（MCP）——延迟

MVP = 项目 3 + 4（二元验证）+ 技能框架 + 编排接线。

---

## 实际验证

### autoresearch（Karpathy，2026 年 3 月）

一个最小的自主研究循环，验证了我们的架构：

| autoresearch | 我们的规范 |
|---|---|
| `program.md`（技能/指令） | `src/skills/loop-engineering/SKILL.md` |
| `train.py`（while True 循环） | `LoopEngine`（事件驱动状态机） |
| `prepare.py`（固定，从不编辑） | 基础设施（BackgroundJobBoard、代理） |
| git 历史 | `.loop-history.md` 上下文压缩 |
| 手动检查 | `@oracle` / `@observer` 验证 |
| 5 分钟实验 | 带断路器功能的 `maxAttempts` |

**关键要点：** Karpathy 的循环是最简形式：技能 + 执行器 + git 历史 + 手动验证。无跨循环内存、无触发器、无 MCP 连接器。我们的 MVP（执行 + 二元验证 + 技能框架 + 编排接线）与此已验证的模式相匹配。

**差异：** autoresearch 没有验证代理——Karpathy 手动检查结果。我们的规范增加了 `@oracle`/`@observer` 作为自动验证器，这是在手动检查基础上下一步的正确举措，但仍在"二进制振荡"模式内。

### 与 Claude Code 和 Codex 的比较

| 特性 | Claude Code | Codex（OpenAI） | OpenCode（我们的目标） |
|---|---|---|---|
| 循环机制 | CLAUDE.md 中的 `while True` | 代理循环（后台任务） | 后台工作板 + LoopEngine |
| 验证 | 手动 / `claude-mem` | 任务完成信号 | `@oracle`/`@observer` 结构化 JSON |
| 上下文持久化 | `CLAUDE.md` 编辑 | 云会话状态 | `.loop-history.md` + 未来 `.loop-memory.md` |
| 工作树隔离 | 手动（`git worktrees`） | 无（云） | 已计划（using-git-worktrees 技能） |
| 触发器自动化 | 无 | 计划后台代理 | 已计划（cron/webhook/event） |

我们的架构在验证和触发器方面领先于两者，但在实际采用方面落后于 Claude Code。规范是合理的。

---

## PR 范围

**分阶段路线图：**
- **阶段 1**：运行时循环引擎（本次 PR）
- **阶段 2**：循环技能（Grill + Monitor）
- **阶段 3**：例程集成——循环引擎接入现有 oh-my-opencode-slim 工作流例程
- **阶段 4**：触发器（cron、webhooks）
- **阶段 5**：持久化内存（跨循环）

此进展反映了用户采用循环工程的方式并降低了实现风险。

### PR 1——收敛信号（BackgroundJobBoard 扩展）
- 使用 `totalErrors`、`timeoutCount`、`lastErrorAt` 扩展 `BackgroundJobRecord`
- 向 `BackgroundJobBoard` 添加收敛辅助方法
- 将事件管道升级为回调数组
- **现在即可打开**

### PR 2——循环引擎（完整运行时编排）
- `LoopSession` + `LoopEngine` 事件驱动状态机
- `SuccessCriterion` 路由（test/build/lint/command/fileExists + oracle/observer）
- 技能 + `/loop` 命令
- 测试
- **依赖 PR 1 先合并**

### 延迟（已在未来扩展中设计）
- 工作树隔离
- 跨循环内存
- 触发器自动化（schedule、webhook、event）

### 延迟（尚未设计）
- 模糊验证
- MCP 连接器

---

## 未来扩展（延迟——不在 MVP 中）

这些功能已延迟。接口将在实现开始时定义。

- **工作树隔离**——每个 LoopDefinition 可选，使用 `using-git-worktrees` 技能。防止并行循环文件冲突。
- **跨循环内存**——`.loop-memory.md` 文件存储。从先前的循环中学习：成功策略、失败模式、调优的收敛阈值。
- **触发器自动化**——cron、webhook、事件驱动调用。`LoopTrigger` 接口在阶段 4 定义。

---

## 使用示例

### 实现循环（Fixer → Oracle）

```
用户：/loop

编排器遵循技能的 Grill 指令：
  "你想要完成什么？"
用户："修复 src/auth/ 中的认证 bug"
  "成功看起来是什么样的？"
用户："所有测试通过且无回归"
  "最大尝试次数？"
用户："3"
  "执行代理？"
用户："fixer"
  "验证代理？"
用户："oracle"

编排器调用 loopEngine.startLoop(definition)

循环引擎（事件驱动）：
  尝试 1：
    executing  → @fixer 执行计划 → 作业完成
    verifying  → @oracle 返回 JSON 验证 → FAIL（原因："auth handler 中的 token 不匹配"）
      → 解析失败 → 重试一次 → 再次解析失败 → 关闭失败
  尝试 2：
    writeHistoryFile() → .loop-history.md
    executing  → @fixer 读取 .loop-history.md + 失败原因 → 自我修正 → 作业完成
    verifying  → @oracle 返回 JSON 验证 → PASS
  → done

编排器接收 onLoopComplete → 向人类报告
```

### UI 循环（Designer → Observer）

```
用户：/loop

编排器收集定义：
  goal："改进仪表盘头部"
  successCriteria："头部响应式、居中、移动端无溢出"
  executeAgent："designer"
  verifyAgent："observer"
  maxAttempts：2

循环引擎：
  尝试 1：
    executing  → @designer 实现更改 → 写入截图到 /tmp/loop-xyz/artifact-1.png
    verifying  → @observer 读取 artifact-1.png → JSON：passed: false, reason："375px 视口溢出"
  尝试 2：
    writeHistoryFile() → .loop-history.md
    executing  → @designer 读取 .loop-history.md + 原因 → 自我修正 → 写入 artifact-2.png
    verifying  → @observer 读取 artifact-2.png → JSON：passed: true
  → done
```

### 升级至 Council

```
循环引擎：
  尝试 1..3：全部 FAIL（每次验证失败）
  → attempts >= maxAttempts → phase = 'escalated' → 触发 onEscalated

编排器接收 onEscalated：
  "循环达到最大尝试次数。正在分派 @council 分析失败原因..."
  → 调用 council 进行宏观策略综合
  → 人类审查 Council 输出，决定下一步行动
```
