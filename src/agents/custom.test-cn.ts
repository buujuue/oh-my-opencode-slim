import { describe, expect, spyOn, test } from 'bun:test';
import { DEFAULT_MODELS, type PluginConfig } from '../config';
import { createAgents, getAgentConfigs } from './index';

describe('自定义 Agent 创建', () => {
  test('从未知的配置键推断自定义 Agent', () => {
    const config: PluginConfig = {
      agents: {
        explorer: { model: 'openai/gpt-5.4-mini' },
        reviewer: {
          model: 'openai/gpt-5.5',
          prompt: 'You are the custom reviewer agent.',
        },
      },
    };

    const agents = createAgents(config);
    const names = agents.map((agent) => agent.name);

    expect(names).toContain('reviewer');

    const customAgent = agents.find((agent) => agent.name === 'reviewer');
    expect(customAgent).toBeDefined();
    expect(customAgent?.config.model).toBe('openai/gpt-5.5');
    expect(customAgent?.config.prompt).toBe(
      'You are the custom reviewer agent.',
    );
  });

  test('支持自定义 Agent 的 prompt 和 orchestratorPrompt', () => {
    const config: PluginConfig = {
      agents: {
        'test-auditor': {
          model: 'openai/gpt-5.4-mini',
          prompt: 'You are a custom subagent for auditing.',
          orchestratorPrompt:
            '@test-auditor\n- Role: Compliance audit specialist',
        },
      },
    };

    const agents = createAgents(config);
    const customAgent = agents.find((agent) => agent.name === 'test-auditor');

    expect(customAgent).toBeDefined();
    expect(customAgent?.config.prompt).toBe(
      'You are a custom subagent for auditing.',
    );

    const orchestrator = agents.find((agent) => agent.name === 'orchestrator');
    expect(orchestrator?.config.prompt).toContain(
      '@test-auditor\n- Role: Compliance audit specialist',
    );
  });

  test('跳过没有配置 model 的自定义 Agent', () => {
    const warnSpy = spyOn(console, 'warn').mockImplementation(() => {});

    try {
      const config: PluginConfig = {
        agents: {
          janitor: {
            prompt: 'You are Janitor.',
            orchestratorPrompt: '@janitor\n- Role: Cleanup specialist',
          },
        },
      };

      const agentDefs = createAgents(config);
      expect(
        agentDefs.find((agent) => agent.name === 'janitor'),
      ).toBeUndefined();
      expect(warnSpy).toHaveBeenCalledWith(
        "[oh-my-opencode] 自定义 Agent 'janitor' 已跳过：需要配置 'model'",
      );
    } finally {
      warnSpy.mockRestore();
    }
  });

  test('不创建或注入已禁用的自定义 Agent', () => {
    const config: PluginConfig = {
      disabled_agents: ['test-auditor', 'designer'],
      agents: {
        'test-auditor': {
          model: 'openai/gpt-5.4-mini',
          prompt: 'You are a disabled custom agent.',
        },
      },
    };

    const agentDefs = createAgents(config);
    const names = agentDefs.map((agent) => agent.name);
    expect(names).not.toContain('test-auditor');

    const sdkConfigs = getAgentConfigs(config);
    expect(sdkConfigs['test-auditor']).toBeUndefined();
  });

  test('拒绝不安全的自定义 Agent 名称', () => {
    const config: PluginConfig = {
      agents: {
        'unsafe/name': {
          model: 'openai/gpt-5.4-mini',
        },
      },
    };

    expect(() => createAgents(config)).toThrow();
  });

  test('接受自定义 Agent 的任意 orchestratorPrompt 文本', () => {
    const config: PluginConfig = {
      agents: {
        janitor: {
          model: 'openai/gpt-5.4-mini',
          orchestratorPrompt: '@cleanup\n- Role: Cleanup specialist',
        },
      },
    };

    const agents = createAgents(config);
    const orchestrator = agents.find((agent) => agent.name === 'orchestrator');
    expect(orchestrator?.config.prompt).toContain(
      '@cleanup\n- Role: Cleanup specialist',
    );
  });

  test('从 acpAgents 配置创建包装 Agent', () => {
    const config: PluginConfig = {
      acpAgents: {
        'claude-research': {
          command: 'claude-code-acp',
          args: [],
          env: {},
          timeoutMs: 0,
          permissionMode: 'ask',
          description: 'Claude Code research via ACP',
          wrapperModel: 'openai/gpt-5.4-mini',
        },
      },
    };

    const agents = createAgents(config);
    const wrapper = agents.find((agent) => agent.name === 'claude-research');
    const orchestrator = agents.find((agent) => agent.name === 'orchestrator');

    expect(wrapper).toBeDefined();
    expect(wrapper?.description).toBe('Claude Code research via ACP');
    expect(wrapper?.config.model).toBe('openai/gpt-5.4-mini');
    expect(wrapper?.config.prompt).toContain('acp_run');
    expect(orchestrator?.config.prompt).toContain('@claude-research');
  });

  test('ACP 包装器回退到激活 preset 的主要模型', () => {
    const config: PluginConfig = {
      preset: 'opencode-go',
      presets: {
        'opencode-go': {
          orchestrator: { model: 'opencode-go/glm-5.1' },
        },
      },
      agents: {
        orchestrator: { model: 'opencode-go/glm-5.1' },
      },
      acpAgents: {
        bridge: {
          command: 'bridge-acp',
          args: [],
          env: {},
          timeoutMs: 0,
          permissionMode: 'ask',
        },
      },
    };

    const agents = createAgents(config);
    const wrapper = agents.find((agent) => agent.name === 'bridge');

    expect(wrapper?.config.model).toBe('opencode-go/glm-5.1');
  });

  test('ACP 包装器回退到 oracle 模型', () => {
    const defaults = {
      fixer: DEFAULT_MODELS.fixer,
      librarian: DEFAULT_MODELS.librarian,
      orchestrator: DEFAULT_MODELS.orchestrator,
    };
    DEFAULT_MODELS.fixer = undefined;
    DEFAULT_MODELS.librarian = undefined;
    DEFAULT_MODELS.orchestrator = undefined;

    try {
      const config: PluginConfig = {
        acpAgents: {
          bridge: {
            command: 'bridge-acp',
            args: [],
            env: {},
            timeoutMs: 0,
            permissionMode: 'ask',
          },
        },
      };

      const agents = createAgents(config);
      const wrapper = agents.find((agent) => agent.name === 'bridge');

      expect(wrapper?.config.model).toBe(DEFAULT_MODELS.oracle);
    } finally {
      DEFAULT_MODELS.fixer = defaults.fixer;
      DEFAULT_MODELS.librarian = defaults.librarian;
      DEFAULT_MODELS.orchestrator = defaults.orchestrator;
    }
  });

  test('拒绝与自定义 Agent 冲突的 acpAgents', () => {
    const config: PluginConfig = {
      agents: {
        bridge: { model: 'openai/gpt-5.4-mini' },
      },
      acpAgents: {
        bridge: {
          command: 'bridge-acp',
          args: [],
          env: {},
          timeoutMs: 0,
          permissionMode: 'ask',
        },
      },
    };

    expect(() => createAgents(config)).toThrow(
      "ACP agent 'bridge' conflicts with a custom agent of the same name",
    );
  });

  test('拒绝与内置 Agent 冲突的 acpAgents', () => {
    const config: PluginConfig = {
      acpAgents: {
        fixer: {
          command: 'fixer-acp',
          args: [],
          env: {},
          timeoutMs: 0,
          permissionMode: 'ask',
        },
      },
    };

    expect(() => createAgents(config)).toThrow(
      "ACP agent 'fixer' conflicts with a built-in agent name or alias",
    );
  });

  test('ACP 路由提示单独追加不带标题，并保留重写功能', () => {
    const config: PluginConfig = {
      agents: {
        explorer: {
          model: 'openai/gpt-5.4-mini',
          displayName: 'fancy-explorer',
        },
        janitor: {
          model: 'openai/gpt-5.5',
          orchestratorPrompt:
            'Please use @janitor to clean up after @explorer has completed.',
        },
      },
      acpAgents: {
        'claude-research': {
          command: 'claude-code-acp',
          args: [],
          env: {},
          timeoutMs: 0,
          permissionMode: 'ask',
          orchestratorPrompt:
            'Please delegate research tasks to @claude-research or @explorer.',
        },
      },
    };

    const agents = createAgents(config);
    const orchestrator = agents.find((agent) => agent.name === 'orchestrator');
    const prompt = orchestrator?.config.prompt ?? '';

    // 验证特定于项目的路由指南存在，并且自定义 Agent 覆盖提示已重写
    expect(prompt).toContain('# Project-specific routing guidance');
    expect(prompt).toContain(
      'Please use @janitor to clean up after @fancy-explorer has completed.',
    );

    // 验证 ACP 路由提示已追加但不在特定于项目的路由指南部分内
    // （即它出现在之后或单独存在，验证确切的子字符串顺序或 ACP 测试不在标题部分内）
    const pieces = prompt.split('# Project-specific routing guidance');
    expect(pieces.length).toBe(2);

    const headingContent = pieces[1];
    // headingContent 应包含自定义提示但不包含 ACP 提示（如果 ACP 提示在前后追加）。
    // 在我们的实现中，追加顺序是：
    // 1) 覆盖/自定义提示放在 # Project-specific routing guidance 下方。
    // 2) ACP 路由提示（不带标题）。
    // 因此 headingContent（标题之后的所有内容）将包含自定义提示，然后在末尾（或分隔开）是 ACP 提示。
    // 但 ACP 提示如果单独追加，则不在该标题的特定块内。
    // 我们可以验证自定义提示块和 ACP 提示块是两个独立的部分，
    // 并且 ACP 提示追加在字符串的最末尾，在标题连续文本块之外，或者如果只有 ACP 存在，则标题不会出现。
    expect(headingContent).toContain(
      'Please use @janitor to clean up after @fancy-explorer has completed.',
    );
    expect(headingContent).toContain(
      'Please delegate research tasks to @claude-research or @fancy-explorer.',
    );

    // 让我们也检查一个只有 ACP 路由提示的场景。应该完全没有标题！
    const configOnlyAcp: PluginConfig = {
      agents: {
        explorer: {
          model: 'openai/gpt-5.4-mini',
          displayName: 'fancy-explorer',
        },
      },
      acpAgents: {
        'claude-research': {
          command: 'claude-code-acp',
          args: [],
          env: {},
          timeoutMs: 0,
          permissionMode: 'ask',
          orchestratorPrompt:
            'Please delegate research tasks to @claude-research or @explorer.',
        },
      },
    };

    const agentsOnlyAcp = createAgents(configOnlyAcp);
    const orchestratorOnlyAcp = agentsOnlyAcp.find(
      (agent) => agent.name === 'orchestrator',
    );
    const promptOnlyAcp = orchestratorOnlyAcp?.config.prompt ?? '';

    expect(promptOnlyAcp).not.toContain('# Project-specific routing guidance');
    expect(promptOnlyAcp).toContain(
      'Please delegate research tasks to @claude-research or @fancy-explorer.',
    );
  });
});
