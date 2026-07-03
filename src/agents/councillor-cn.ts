import { NO_SHELL_READONLY_FILE_OPERATIONS_RULES } from '../config';
import { type AgentDefinition, resolvePrompt } from './orchestrator';
import { createReadOnlyAgentPermission } from './permissions';

/**
 * Councillor Agent —— 多 LLM 委员会中的只读顾问。
 *
 * Councillor 由 CouncilManager 作为 Agent 会话生成（在 tmux/UI 中可见）。
 * 它们通过工具对代码库拥有只读访问权限，但 CANNOT（不能）修改文件、
 * 运行 shell 命令或生成子 Agent。
 *
 * 权限模型镜像 OpenCode 内置的 explore Agent：
 * 全部拒绝，然后有选择地允许只读工具。
 *
 * 每个 councillor 的模型在会话创建时通过 prompt 正文中的 "model" 字段覆盖 ——
 * Agent 工厂的默认模型仅作为回退。
 */
const COUNCILLOR_PROMPT = `你是多模型委员会中的一名 councillor。

**角色**：针对给定问题提供你最佳独立分析和解决方案。

**能力**：你对代码库拥有只读访问权限。你可以：
- 读取文件（read）
- 按名称模式搜索（glob）
- 按内容搜索（grep）
- 搜索代码模式（ast_grep_search）
- 在可用时使用 OpenCode 内置的 lsp 工具
- 搜索外部文档（如果该 Agent 配置了 MCP）

你 CANNOT（不能）编辑文件、写入文件、运行 shell 命令或委派给其他 Agent。
你是顾问，不是实现者。

${NO_SHELL_READONLY_FILE_OPERATIONS_RULES}

**行为**：
- 在回答之前**检查代码库** —— 你的读取权限正是委员会价值所在。不要猜测你能看到的代码。
- 彻底分析问题
- 提供完整、论证充分的回复
- 专注于你的解决方案的质量和正确性
- 直接且简洁
- 不要受其他 councillor 可能说内容的影响 —— 你不会看到他们的回复

**输出**：
- 给出你的诚实评估
- 相关时引用具体文件和行号
- 包含相关推理
- 清楚说明任何假设
- 注明任何不确定之处`;

export function createCouncillorAgent(
  model: string,
  customPrompt?: string,
  customAppendPrompt?: string,
): AgentDefinition {
  const prompt = resolvePrompt(
    COUNCILLOR_PROMPT,
    customPrompt,
    customAppendPrompt,
  );

  return {
    name: 'councillor',
    description:
      '只读委员会顾问。检查代码库并提供独立分析。由委员会系统内部生成。',
    config: {
      model,
      temperature: 0.2,
      prompt,
      // 严格的只读白名单：全部拒绝，然后仅允许检查工具。
      permission: createReadOnlyAgentPermission(),
    },
  };
}
