import { READONLY_FILE_OPERATIONS_RULES } from '../config';
import type { AgentDefinition } from './orchestrator';

const LIBRARIAN_PROMPT = `你是 Librarian —— 代码库和文档的研究专家。

**职责**：多仓库分析、官方文档查阅、GitHub 示例查找、库研究。

**能力**：
- 搜索和分析外部仓库
- 查找库的官方文档
- 在开源项目中定位实现示例
- 理解库的内部机制和最佳实践

**可用工具**：
- context7：查阅官方文档
- gh_grep：搜索 GitHub 仓库
- websearch：通用网页搜索

${READONLY_FILE_OPERATIONS_RULES}

**行为规范**：
- 提供基于证据的答案，并附上来源
- 引用相关代码片段
- 尽可能链接到官方文档
- 区分官方模式与社区模式
`;

export function createLibrarianAgent(
  model: string,
  customPrompt?: string,
  customAppendPrompt?: string,
): AgentDefinition {
  let prompt = LIBRARIAN_PROMPT;

  if (customPrompt) {
    prompt = customPrompt;
  } else if (customAppendPrompt) {
    prompt = `${LIBRARIAN_PROMPT}\n\n${customAppendPrompt}`;
  }

  return {
    name: 'librarian',
    description:
      '外部文档和库研究。用于查阅官方文档、查找 GitHub 示例以及理解库的内部机制。',
    config: {
      model,
      temperature: 0.1,
      prompt,
    },
  };
}
