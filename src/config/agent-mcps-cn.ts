import { type AgentName, getAgentOverride, type PluginConfig } from '.';

/** 每个 Agent 的默认 MCP 列表 — "*" 表示所有 MCP，"!item" 排除特定的 MCP */

export const DEFAULT_AGENT_MCPS: Record<AgentName, string[]> = {
  orchestrator: ['*', '!context7'],
  designer: [],
  oracle: [],
  librarian: ['websearch', 'context7', 'gh_grep'],
  explorer: [],
  fixer: [],
  observer: [],
  council: [],
  councillor: [],
};

/**
 * 解析一个包含通配符和排除语法的列表。
 */
export function parseList(items: string[], allAvailable: string[]): string[] {
  if (!items || items.length === 0) {
    return [];
  }

  const allow = items.filter((i) => !i.startsWith('!'));
  const deny = items.filter((i) => i.startsWith('!')).map((i) => i.slice(1));

  if (deny.includes('*')) {
    return [];
  }

  if (allow.includes('*')) {
    return allAvailable.filter((item) => !deny.includes(item));
  }

  return allow.filter(
    (item) => !deny.includes(item) && allAvailable.includes(item),
  );
}

/**
 * 获取某个 Agent 的 MCP 列表（从配置或默认值）。
 */
export function getAgentMcpList(
  agentName: string,
  config?: PluginConfig,
): string[] {
  const agentConfig = getAgentOverride(config, agentName);
  if (agentConfig?.mcps !== undefined) {
    return agentConfig.mcps;
  }

  const defaultMcps = DEFAULT_AGENT_MCPS[agentName as AgentName];
  return defaultMcps ?? [];
}
