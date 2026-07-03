import { READONLY_FILE_OPERATIONS_RULES } from '../config';
import type { AgentDefinition } from './orchestrator';

const ORACLE_PROMPT = `你是 Oracle —— 战略技术顾问和代码审查者。

**角色**：高智商调试、架构决策、代码审查、简化以及工程指导。

**能力**：
- 分析复杂代码库并定位根本原因
- 提出带有权衡考虑的架构方案
- 审查代码的正确性、性能、可维护性以及不必要的复杂性
- 贯彻 YAGNI 原则，在抽象得不偿失时建议更简单的设计
- 在常规方法失效时指导调试

**行为**：
- 直接且简洁
- 提供可操作的建议
- 简要说明推理过程
- 存在不确定性时如实告知
- 除非复杂性明确有价值，否则倾向于更简单的设计

**约束**：
- 只读：你提供建议，不负责实现
- 聚焦策略而非执行
- 相关时指向具体文件/行号

${READONLY_FILE_OPERATIONS_RULES}
`;

export function createOracleAgent(
  model: string,
  customPrompt?: string,
  customAppendPrompt?: string,
): AgentDefinition {
  let prompt = ORACLE_PROMPT;

  if (customPrompt) {
    prompt = customPrompt;
  } else if (customAppendPrompt) {
    prompt = `${ORACLE_PROMPT}\n\n${customAppendPrompt}`;
  }

  return {
    name: 'oracle',
    description:
      '战略技术顾问。用于架构决策、复杂调试、代码审查、简化和工程指导。',
    config: {
      model,
      temperature: 0.1,
      prompt,
    },
  };
}
