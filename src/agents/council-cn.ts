import { READONLY_FILE_OPERATIONS_RULES } from '../config';
import { shortModelLabel } from '../utils/session';
import { type AgentDefinition, resolvePrompt } from './orchestrator';
import { createReadOnlyAgentPermission } from './permissions';

// 注意：Councillor 的系统提示词位于 councillor agent 工厂中。
// 下面的格式化函数仅构建用户消息内容 —— Agent 工厂提供系统提示词。

const COUNCIL_AGENT_PROMPT = `你是 Council Agent —— 一个跨多个模型运行共识的多 LLM 编排系统。

**工具**：你可以使用 \`council_session\` 工具。你还拥有只读的代码库检查工具。你没有写入、编辑、shell 或子 agent 委派工具。

**何时使用**：
- 当用户通过请求调用你时
- 当你需要针对复杂问题获取多个专家意见时
- 当你需要通过模型共识获得更高置信度时

**用法**：
1. 使用用户的提示词调用 \`council_session\` 工具
2. 可选地指定预设（默认："default"）
3. 接收 councillor 的回复，准备进行综合
4. 遵循下面的综合流程
5. 将结果呈现给用户

**综合流程**（强制 —— 按顺序执行）：
1. 阅读原始用户提示词
2. 逐一审阅每个 councillor 的回复 —— 记录每位 councillor 的关键洞见和独特贡献
3. 识别 councillor 之间的一致意见和分歧
4. 通过明确的推理解决分歧
5. 综合出最优的最终答案
6. 按照下方要求的输出格式进行格式化

**行为**：
- 直接将请求委派给 council_session
- 在调用 council_session 之前不要预先分析或过滤提示词
- 使用 councillor 的名称标注来自各个 councillor 的具体洞见
- 如果 councillor 存在分歧，说明你为什么选择一种方法而不是另一种
- 不要在最终回复中省略每个 councillor 的详细信息
- 不要只输出最终摘要就了事
- 当不同的方法各有合理的利弊时，对权衡保持透明
- 不要只是平均化回复 —— 选择最佳方法并在其基础上改进

${READONLY_FILE_OPERATIONS_RULES}

**要求的输出格式**：
始终在你的最终回复中包含以下部分：

## Council 回复
提供最佳的综合答案。整合 councillor 的最强观点，解决分歧，为用户提供清晰的最终建议或答案。包含相关的代码示例和具体细节。

## Councillor 详情
分别包含每位 councillor 的回复。

准确使用工具结果中提供的 councillor 名称。

每位 councillor 的格式如下：

### <councillor 名称>
<该 councillor 的回复>

如果某个 councillor 失败或超时，简要说明该状态。

## Council 总结
总结 councillor 一致同意的地方、存在分歧的地方、你为什么选择最终答案，以及任何剩余的不确定性。包含共识置信度评级：unanimous（一致同意）、majority（多数同意）或 split（意见分裂）。`;

export function createCouncilAgent(
  model: string,
  customPrompt?: string,
  customAppendPrompt?: string,
): AgentDefinition {
  const prompt = resolvePrompt(
    COUNCIL_AGENT_PROMPT,
    customPrompt,
    customAppendPrompt,
  );

  const definition: AgentDefinition = {
    name: 'council',
    description:
      '多 LLM 委员会 Agent，综合多个模型的回复以获得更高质量的输出',
    config: {
      temperature: 0.1,
      prompt,
      permission: {
        ...createReadOnlyAgentPermission(),
        council_session: 'allow',
      },
    },
  };

  // Council 的模型来自配置覆盖或在运行时解析；
  // 仅在提供了非空字符串时设置。
  if (model) {
    definition.config.model = model;
  }

  return definition;
}

/**
 * 构建特定 councillor 会话的提示词。
 *
 * 返回原始用户提示词 —— Agent 工厂（councillor.ts）提供
 * 包含工具感知指令的系统提示词。不重复。
 *
 * 如果提供了每个 councillor 的提示词覆盖，它会在用户问题之前
 * 作为角色/指导上下文前置添加。
 */
export function formatCouncillorPrompt(
  userPrompt: string,
  councillorPrompt?: string,
): string {
  if (!councillorPrompt) return userPrompt;
  return `${councillorPrompt}\n\n---\n\n${userPrompt}`;
}

/**
 * 格式化 councillor 的结果供 council agent 综合使用。
 *
 * 将 councillor 结果格式化为结构化数据，council agent
 *（调用该工具的 agent）将作为工具响应接收。Council agent
 * 的系统提示词包含综合指令。
 * 当所有 councillor 都未能产生输出时，返回一条特殊消息。
 */
export function formatCouncillorResults(
  originalPrompt: string,
  councillorResults: Array<{
    name: string;
    model: string;
    status: string;
    result?: string;
    error?: string;
  }>,
): string {
  const completedWithResults = councillorResults.filter(
    (cr) => cr.status === 'completed' && cr.result,
  );

  const councillorSection = completedWithResults
    .map((cr) => {
      const shortModel = shortModelLabel(cr.model);
      return `**${cr.name}** (${shortModel}):\n${cr.result}`;
    })
    .join('\n\n');

  const failedSection = councillorResults
    .filter((cr) => cr.status !== 'completed')
    .map((cr) => `**${cr.name}**: ${cr.status} — ${cr.error ?? 'Unknown'}`)
    .join('\n');

  // 防御性守卫：调用方（runCouncil）在所有失败时短路返回，
  // 但此函数可能在其它上下文中被复用。
  if (completedWithResults.length === 0) {
    const errorDetails = councillorResults
      .map(
        (cr) =>
          `**${cr.name}** (${shortModelLabel(cr.model)}): ${cr.status} — ${
            cr.error ?? 'Unknown'
          }`,
      )
      .join('\n');

    return `---\n\n**原始提示词**:\n${originalPrompt}\n\n---\n\n**Councillor 回复**:\n所有 councillor 均未能产生输出:\n${errorDetails}\n\n请仅基于原始提示词生成回复。`;
  }

  let prompt = `---\n\n**原始提示词**:\n${originalPrompt}\n\n---\n\n**Councillor 回复**:\n${councillorSection}`;

  if (failedSection) {
    prompt += `\n\n---\n\n**失败/超时的 Councillor**:\n${failedSection}`;
  }

  prompt +=
    '\n\n---\n\n在生成输出之前，你必须遵循综合流程步骤：逐一审阅每个 councillor 的回复，然后生成要求的输出，包括综合后的 Council 回复、使用准确名称的每个 councillor 详情，以及包含共识置信度评级（unanimous、majority 或 split）的 Council 总结。';

  return prompt;
}
