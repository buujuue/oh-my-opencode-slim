import { describe, expect, test } from 'bun:test';
import type { PluginConfig } from '../config';
import {
  AgentOverrideConfigSchema,
  CouncilConfigSchema,
  DEFAULT_DISABLED_AGENTS,
  DEFAULT_MODELS,
  PluginConfigSchema,
  SUBAGENT_NAMES,
} from '../config';
import {
  createAgents,
  getAgentConfigs,
  getDisabledAgents,
  getEnabledAgentNames,
  isSubagent,
} from './index';

function councilConfig() {
  const parsed = CouncilConfigSchema.parse({
    presets: { default: { alpha: { model: 'test/councillor' } } },
  });
  return parsed;
}

describe('Agent 别名向后兼容性', () => {
  test("将 'explore' 配置应用到 'explorer' Agent", () => {
    const config: PluginConfig = {
      agents: {
        explore: { model: 'test/old-explore-model' },
      },
    };
    const agents = createAgents(config);
    const explorer = agents.find((a) => a.name === 'explorer');
    expect(explorer).toBeDefined();
    expect(explorer?.config.model).toBe('test/old-explore-model');
  });

  test("将 'frontend-ui-ux-engineer' 配置应用到 'designer' Agent", () => {
    const config: PluginConfig = {
      agents: {
        'frontend-ui-ux-engineer': { model: 'test/old-frontend-model' },
      },
    };
    const agents = createAgents(config);
    const designer = agents.find((a) => a.name === 'designer');
    expect(designer).toBeDefined();
    expect(designer?.config.model).toBe('test/old-frontend-model');
  });

  test('新名称优先于旧别名', () => {
    const config: PluginConfig = {
      agents: {
        explore: { model: 'old-model' },
        explorer: { model: 'new-model' },
      },
    };
    const agents = createAgents(config);
    const explorer = agents.find((a) => a.name === 'explorer');
    expect(explorer?.config.model).toBe('new-model');
  });

  test('新的 Agent 名称可以直接使用', () => {
    const config: PluginConfig = {
      agents: {
        explorer: { model: 'direct-explorer' },
        designer: { model: 'direct-designer' },
      },
    };
    const agents = createAgents(config);
    expect(agents.find((a) => a.name === 'explorer')?.config.model).toBe(
      'direct-explorer',
    );
    expect(agents.find((a) => a.name === 'designer')?.config.model).toBe(
      'direct-designer',
    );
  });

  test('通过旧别名覆盖 temperature', () => {
    const config: PluginConfig = {
      agents: {
        explore: { temperature: 0.5 },
      },
    };
    const agents = createAgents(config);
    const explorer = agents.find((a) => a.name === 'explorer');
    expect(explorer?.config.temperature).toBe(0.5);
  });

  test('通过旧别名覆盖 variant', () => {
    const config: PluginConfig = {
      agents: {
        explore: { variant: 'low' },
      },
    };
    const agents = createAgents(config);
    const explorer = agents.find((a) => a.name === 'explorer');
    expect(explorer?.config.variant).toBe('low');
  });
});

describe('内置子 Agent 预设回退', () => {
  test('活动预设中缺失的子 Agent 继承预设编排器模型', () => {
    const config: PluginConfig = {
      preset: 'opencode-go',
      presets: {
        'opencode-go': {
          orchestrator: { model: 'opencode-go/glm-5.1' },
        },
      },
      council: councilConfig(),
      disabled_agents: [],
    };

    const agents = createAgents(config);

    for (const name of ['observer', 'council', 'councillor'] as const) {
      expect(agents.find((a) => a.name === name)?.config.model).toBe(
        'opencode-go/glm-5.1',
      );
    }
  });

  test('活动预设中缺失的子 Agent，在编排器不存在时继承第一个子 Agent 预设模型', () => {
    const config: PluginConfig = {
      preset: 'minimal',
      presets: {
        minimal: {
          oracle: { model: 'anthropic/claude-sonnet-4-6' },
        },
      },
      agents: {
        orchestrator: { model: 'root-orchestrator-model' },
      },
      disabled_agents: [],
    };

    const agents = createAgents(config);
    const observer = agents.find((a) => a.name === 'observer');

    expect(observer?.config.model).toBe('anthropic/claude-sonnet-4-6');
  });
});
describe('fixer Agent 回退', () => {
  test('未提供 fixer 配置时，fixer 继承 librarian 模型', () => {
    const config: PluginConfig = {
      agents: {
        librarian: { model: 'librarian-custom-model' },
      },
    };
    const agents = createAgents(config);
    const fixer = agents.find((a) => a.name === 'fixer');
    const librarian = agents.find((a) => a.name === 'librarian');
    expect(fixer?.config.model).toBe(librarian?.config.model);
  });

  test('明确配置时 fixer 使用自己的模型', () => {
    const config: PluginConfig = {
      agents: {
        librarian: { model: 'librarian-model' },
        fixer: { model: 'fixer-specific-model' },
      },
    };
    const agents = createAgents(config);
    const fixer = agents.find((a) => a.name === 'fixer');
    expect(fixer?.config.model).toBe('fixer-specific-model');
  });
});

describe('编排器 Agent', () => {
  test('编排器是 Agent 数组中的第一个', () => {
    const agents = createAgents();
    expect(agents[0].name).toBe('orchestrator');
  });

  test('编排器的 question 权限设置为 allow', () => {
    const agents = createAgents();
    const orchestrator = agents.find((a) => a.name === 'orchestrator');
    expect(orchestrator?.config.permission).toBeDefined();
    expect((orchestrator?.config.permission as any).question).toBe('allow');
  });

  test('编排器被拒绝访问 council_session', () => {
    const agents = createAgents();
    const orchestrator = agents.find((a) => a.name === 'orchestrator');
    expect((orchestrator?.config.permission as any).council_session).toBe(
      'deny',
    );
  });

  test('编排器被允许调用 cancel_task', () => {
    const agents = createAgents();
    const orchestrator = agents.find((a) => a.name === 'orchestrator');
    expect((orchestrator?.config.permission as any).cancel_task).toBe('allow');
  });

  test('编排器接受覆盖配置', () => {
    const config: PluginConfig = {
      agents: {
        orchestrator: { model: 'custom-orchestrator-model', temperature: 0.3 },
      },
    };
    const agents = createAgents(config);
    const orchestrator = agents.find((a) => a.name === 'orchestrator');
    expect(orchestrator?.config.model).toBe('custom-orchestrator-model');
    expect(orchestrator?.config.temperature).toBe(0.3);
  });

  test('编排器接受 variant 覆盖', () => {
    const config: PluginConfig = {
      agents: {
        orchestrator: { variant: 'high' },
      },
    };
    const agents = createAgents(config);
    const orchestrator = agents.find((a) => a.name === 'orchestrator');
    expect(orchestrator?.config.variant).toBe('high');
  });

  test('编排器在 _modelArray 中存储带每个模型 variant 的模型数组', () => {
    const config: PluginConfig = {
      agents: {
        orchestrator: {
          model: [
            { id: 'google/gemini-3-pro', variant: 'high' },
            { id: 'github-copilot/claude-3.5-haiku' },
            'openai/gpt-4',
          ],
        },
      },
    };
    const agents = createAgents(config);
    const orchestrator = agents.find((a) => a.name === 'orchestrator');
    expect(orchestrator?._modelArray).toEqual([
      { id: 'google/gemini-3-pro', variant: 'high' },
      { id: 'github-copilot/claude-3.5-haiku' },
      { id: 'openai/gpt-4' },
    ]);
    expect(orchestrator?.config.model).toBeUndefined();
  });
});

describe('数组配置中每个模型的 variant', () => {
  test('子 Agent 在 _modelArray 中存储带每个模型 variant 的模型数组', () => {
    const config: PluginConfig = {
      agents: {
        explorer: {
          model: [
            { id: 'google/gemini-3-flash', variant: 'low' },
            'openai/gpt-4o-mini',
          ],
        },
      },
    };
    const agents = createAgents(config);
    const explorer = agents.find((a) => a.name === 'explorer');
    expect(explorer?._modelArray).toEqual([
      { id: 'google/gemini-3-flash', variant: 'low' },
      { id: 'openai/gpt-4o-mini' },
    ]);
    expect(explorer?.config.model).toBeUndefined();
  });

  test('顶级 variant 与每个模型 variant 同时保留', () => {
    const config: PluginConfig = {
      agents: {
        orchestrator: {
          model: [
            { id: 'google/gemini-3-pro', variant: 'high' },
            'openai/gpt-4',
          ],
          variant: 'low',
        },
      },
    };
    const agents = createAgents(config);
    const orchestrator = agents.find((a) => a.name === 'orchestrator');
    // 顶级 variant 仍然作为默认值设置
    expect(orchestrator?.config.variant).toBe('low');
    // 每个模型的 variant 存储在 _modelArray 中
    expect(orchestrator?._modelArray?.[0]?.variant).toBe('high');
    expect(orchestrator?._modelArray?.[1]?.variant).toBeUndefined();
  });
});

describe('技能权限', () => {
  test('编排器默认获得命令式内置技能允许权限', () => {
    const agents = createAgents();
    const orchestrator = agents.find((a) => a.name === 'orchestrator');
    expect(orchestrator).toBeDefined();
    const skillPerm = (
      orchestrator?.config.permission as Record<string, unknown>
    )?.skill as Record<string, string>;
    // 编排器默认获得通配符 allow
    expect(skillPerm?.['*']).toBe('allow');
    // CUSTOM_SKILLS 循环也必须为编排器添加命名 codemap 条目
    expect(skillPerm?.codemap).toBe('allow');
    expect(skillPerm?.clonedeps).toBe('allow');
  });

  test('fixer 默认不获得 codemap 技能权限', () => {
    const agents = createAgents();
    const fixer = agents.find((a) => a.name === 'fixer');
    expect(fixer).toBeDefined();
    const skillPerm = (fixer?.config.permission as Record<string, unknown>)
      ?.skill as Record<string, string>;
    expect(skillPerm?.codemap).not.toBe('allow');
    expect(skillPerm?.clonedeps).not.toBe('allow');
  });

  test('oracle 默认获得 requesting-code-review 技能权限', () => {
    const agents = createAgents();
    const oracle = agents.find((a) => a.name === 'oracle');
    expect(oracle).toBeDefined();
    const skillPerm = (oracle?.config.permission as Record<string, unknown>)
      ?.skill as Record<string, string>;
    expect(skillPerm?.['requesting-code-review']).toBe('allow');
  });

  test('oracle 默认获得 simplify 技能权限', () => {
    const agents = createAgents();
    const oracle = agents.find((a) => a.name === 'oracle');
    expect(oracle).toBeDefined();
    const skillPerm = (oracle?.config.permission as Record<string, unknown>)
      ?.skill as Record<string, string>;
    expect(skillPerm?.simplify).toBe('allow');
  });
});

describe('工具权限', () => {
  test('council Agent 被允许调用 council_session', () => {
    const agents = createAgents({
      council: councilConfig(),
    });
    const council = agents.find((a) => a.name === 'council');
    expect((council?.config.permission as any).council_session).toBe('allow');
  });

  test('oracle 被拒绝访问 council_session', () => {
    const agents = createAgents();
    const oracle = agents.find((a) => a.name === 'oracle');
    expect((oracle?.config.permission as any).council_session).toBe('deny');
  });

  test('explorer 被拒绝访问 council_session', () => {
    const agents = createAgents();
    const explorer = agents.find((a) => a.name === 'explorer');
    expect((explorer?.config.permission as any).council_session).toBe('deny');
  });

  test('councillor 被拒绝访问 council_session', () => {
    const agents = createAgents();
    const councillor = agents.find((a) => a.name === 'councillor');
    expect((councillor?.config.permission as any).council_session).toBe('deny');
  });

  test('oracle 被拒绝访问 cancel_task', () => {
    const agents = createAgents();
    const oracle = agents.find((a) => a.name === 'oracle');
    expect((oracle?.config.permission as any).cancel_task).toBe('deny');
  });

  test('explorer 被拒绝访问 cancel_task', () => {
    const agents = createAgents();
    const explorer = agents.find((a) => a.name === 'explorer');
    expect((explorer?.config.permission as any).cancel_task).toBe('deny');
  });

  test('fixer 被拒绝访问 cancel_task', () => {
    const agents = createAgents();
    const fixer = agents.find((a) => a.name === 'fixer');
    expect((fixer?.config.permission as any).cancel_task).toBe('deny');
  });

  test('council Agent 除 council_session 外为只读', () => {
    const agents = createAgents({
      council: councilConfig(),
    });
    const council = agents.find((a) => a.name === 'council');
    const permission = council?.config.permission as Record<string, string>;
    expect(permission['*']).toBe('deny');
    expect(permission.read).toBe('allow');
    expect(permission.glob).toBe('allow');
    expect(permission.grep).toBe('allow');
    expect(permission.ast_grep_search).toBe('allow');
    expect(permission.council_session).toBe('allow');
    expect(permission.bash).toBe('deny');
    expect(permission.edit).toBe('deny');
    expect(permission.write).toBe('deny');
    expect(permission.apply_patch).toBe('deny');
    expect(permission.ast_grep_replace).toBe('deny');
    expect(permission.task).toBe('deny');
  });

  test('应用默认权限后 councillor 保持只读', () => {
    const agents = createAgents({
      council: councilConfig(),
    });
    const councillor = agents.find((a) => a.name === 'councillor');
    const permission = councillor?.config.permission as Record<string, string>;
    expect(permission['*']).toBe('deny');
    expect(permission.read).toBe('allow');
    expect(permission.glob).toBe('allow');
    expect(permission.grep).toBe('allow');
    expect(permission.council_session).toBe('deny');
    expect(permission.bash).toBe('deny');
    expect(permission.edit).toBe('deny');
    expect(permission.write).toBe('deny');
    expect(permission.apply_patch).toBe('deny');
    expect(permission.ast_grep_replace).toBe('deny');
    expect(permission.task).toBe('deny');
  });
});

describe('isSubagent 类型守卫', () => {
  test('对有效的子 Agent 名称返回 true', () => {
    expect(isSubagent('explorer')).toBe(true);
    expect(isSubagent('librarian')).toBe(true);
    expect(isSubagent('oracle')).toBe(true);
    expect(isSubagent('designer')).toBe(true);
    expect(isSubagent('fixer')).toBe(true);
  });

  test('对编排器返回 false', () => {
    expect(isSubagent('orchestrator')).toBe(false);
  });

  test('对无效的 Agent 名称返回 false', () => {
    expect(isSubagent('invalid-agent')).toBe(false);
    expect(isSubagent('')).toBe(false);
    expect(isSubagent('explore')).toBe(false); // 旧别名，不是实际的 Agent 名称
  });
});

describe('Agent 分类', () => {
  test('SUBAGENT_NAMES 不包含编排器', () => {
    expect(SUBAGENT_NAMES).not.toContain('orchestrator');
    expect(SUBAGENT_NAMES).toContain('explorer');
    expect(SUBAGENT_NAMES).toContain('fixer');
  });

  test('getAgentConfigs 应用正确的分类可见性和模式', () => {
    // 为分类测试启用所有 Agent（包括 observer）
    const configs = getAgentConfigs({ disabled_agents: [] });

    // 主 Agent
    expect(configs.orchestrator.mode).toBe('primary');

    // 子 Agent
    for (const name of SUBAGENT_NAMES) {
      // Council 是双模式 Agent ("all")，其余为子 Agent
      if (name === 'council') {
        expect(configs[name]).toBeUndefined();
      } else {
        expect(configs[name].mode).toBe('subagent');
      }
    }
  });
});

describe('createAgents', () => {
  test('无需配置即可创建所有 Agent', () => {
    const agents = createAgents();
    const names = agents.map((a) => a.name);
    expect(names).toContain('orchestrator');
    expect(names).toContain('explorer');
    expect(names).toContain('designer');
    expect(names).toContain('oracle');
    expect(names).toContain('librarian');
    expect(names).toContain('fixer');
  });

  test('默认情况下恰好创建 7 个 Agent（observer 禁用，council 未配置）', () => {
    const agents = createAgents();
    expect(agents.length).toBe(7);
  });

  test('未配置 council 时不创建 council', () => {
    const agents = createAgents();
    const names = agents.map((a) => a.name);
    const orchestrator = agents.find((a) => a.name === 'orchestrator');

    expect(names).not.toContain('council');
    expect(orchestrator?.config.prompt).not.toContain('@council');
  });

  test('配置了 council 时创建 council', () => {
    const agents = createAgents({
      council: councilConfig(),
    });
    const names = agents.map((a) => a.name);
    const orchestrator = agents.find((a) => a.name === 'orchestrator');

    expect(names).toContain('council');
    expect(orchestrator?.config.prompt).toContain('@council');
  });
});

describe('getAgentConfigs', () => {
  test('返回以 Agent 名称为 key 的配置记录', () => {
    const configs = getAgentConfigs();
    expect(configs.orchestrator).toBeDefined();
    expect(configs.explorer).toBeDefined();
    // Agent 没有硬编码的默认模型；OpenCode 从全局/会话模型解析，
    // 除非用户覆盖每个 Agent 的模型。
    expect(configs.explorer.model).toBeUndefined();
  });

  test('SDK 配置中包含描述信息', () => {
    const configs = getAgentConfigs();
    expect(configs.orchestrator.description).toBeDefined();
    expect(configs.explorer.description).toBeDefined();
  });
});

describe('council Agent 模型解析', () => {
  test('council Agent 使用默认模型', () => {
    const agents = createAgents({
      council: councilConfig(),
    });
    const council = agents.find((a) => a.name === 'council');
    expect(council?.config.model).toBe(DEFAULT_MODELS.council);
  });

  test('councillor Agent 使用默认模型', () => {
    const agents = createAgents();
    const councillor = agents.find((a) => a.name === 'councillor');
    expect(councillor?.config.model).toBe(DEFAULT_MODELS.councillor);
  });

  test('council 在无预设覆盖时回退到旧版 master.model', () => {
    // 模拟 pre-1.0.0 配置，包含 council.master.model 但 Agent 预设中
    // 没有 council 条目 —— 正好是 issue #369 的场景。
    const config: PluginConfig = {
      agents: {
        oracle: { model: 'openai/gpt-5.5' },
      },
      council: {
        ...councilConfig(),
        _legacyMasterModel: 'anthropic/claude-opus-4-6',
      },
    };
    const agents = createAgents(config);
    const council = agents.find((a) => a.name === 'council');
    expect(council?.config.model).toBe('anthropic/claude-opus-4-6');
  });

  test('council 预设覆盖优先于旧版 master.model', () => {
    // 如果用户在预设中有明确的 council，则该值优先 —— 旧版被忽略。
    const config: PluginConfig = {
      agents: {
        council: { model: 'google/gemini-3-pro' },
      },
      council: {
        ...councilConfig(),
        _legacyMasterModel: 'anthropic/claude-opus-4-6',
      },
    };
    const agents = createAgents(config);
    const council = agents.find((a) => a.name === 'council');
    expect(council?.config.model).toBe('google/gemini-3-pro');
  });

  test('council 在没有旧版 master 和无预设覆盖时使用默认值', () => {
    // 无旧版 master，无预设覆盖 → 标准默认值
    const config: PluginConfig = {
      council: councilConfig(),
    };
    const agents = createAgents(config);
    const council = agents.find((a) => a.name === 'council');
    expect(council?.config.model).toBe(DEFAULT_MODELS.council);
  });

  test('端到端：原始的 master.model 配置通过 schema 流入 council Agent', () => {
    // 集成测试：从包含已弃用 master.model 的原始用户配置开始，
    // 通过 CouncilConfigSchema 解析，然后传递给 createAgents。
    // 这验证了 schema 转换和 Agent 解析之间的完整衔接。
    const rawCouncilConfig = {
      master: { model: 'anthropic/claude-opus-4-6' },
      presets: {
        default: {
          alpha: { model: 'openai/gpt-5.4-mini' },
        },
      },
    };

    const parsed = CouncilConfigSchema.safeParse(rawCouncilConfig);
    expect(parsed.success).toBe(true);

    if (parsed.success) {
      const config: PluginConfig = {
        council: parsed.data,
      };
      const agents = createAgents(config);
      const council = agents.find((a) => a.name === 'council');
      // 旧版 master.model 应通过 schema 流入 Agent
      expect(council?.config.model).toBe('anthropic/claude-opus-4-6');
    }
  });
});

describe('options 传递', () => {
  test('options 通过覆盖应用到 Agent 配置', () => {
    const config: PluginConfig = {
      agents: {
        oracle: {
          model: 'openai/gpt-5.5',
          options: { textVerbosity: 'low' },
        },
      },
    };
    const agents = createAgents(config);
    const oracle = agents.find((a) => a.name === 'oracle');
    expect(oracle?.config.options).toEqual({ textVerbosity: 'low' });
  });

  test('包含嵌套对象的 options 被传递', () => {
    const config: PluginConfig = {
      agents: {
        oracle: {
          model: 'anthropic/claude-sonnet-4-6',
          options: {
            thinking: { type: 'enabled', budgetTokens: 16000 },
          },
        },
      },
    };
    const agents = createAgents(config);
    const oracle = agents.find((a) => a.name === 'oracle');
    expect(oracle?.config.options).toEqual({
      thinking: { type: 'enabled', budgetTokens: 16000 },
    });
  });

  test('options 与其他覆盖配合使用', () => {
    const config: PluginConfig = {
      agents: {
        oracle: {
          model: 'openai/gpt-5.5',
          variant: 'high',
          temperature: 0.7,
          options: { textVerbosity: 'low', reasoningEffort: 'medium' },
        },
      },
    };
    const agents = createAgents(config);
    const oracle = agents.find((a) => a.name === 'oracle');
    expect(oracle?.config.model).toBe('openai/gpt-5.5');
    expect(oracle?.config.variant).toBe('high');
    expect(oracle?.config.temperature).toBe(0.7);
    expect(oracle?.config.options).toEqual({
      textVerbosity: 'low',
      reasoningEffort: 'medium',
    });
  });

  test('未配置时 options 不存在', () => {
    const config: PluginConfig = {
      agents: {
        oracle: { model: 'openai/gpt-5.5' },
      },
    };
    const agents = createAgents(config);
    const oracle = agents.find((a) => a.name === 'oracle');
    expect(oracle?.config.options).toBeUndefined();
  });

  test('options 通过 getAgentConfigs 流入 SDK 输出', () => {
    const config: PluginConfig = {
      agents: {
        oracle: {
          model: 'openai/gpt-5.5',
          options: { textVerbosity: 'low' },
        },
      },
    };
    const configs = getAgentConfigs(config);
    expect(configs.oracle.options).toEqual({ textVerbosity: 'low' });
  });

  test('options 与现有 Agent 配置选项浅合并', () => {
    // 模拟 Agent 工厂设置默认 options
    const config: PluginConfig = {
      agents: {
        oracle: {
          model: 'openai/gpt-5.5',
          options: { reasoningEffort: 'medium' },
        },
      },
    };
    const agents = createAgents(config);
    const oracle = agents.find((a) => a.name === 'oracle');
    // 覆盖的 options 应与（而非替换）任何工厂默认值合并
    expect(oracle?.config.options).toEqual({ reasoningEffort: 'medium' });
  });
});

describe('AgentOverrideConfigSchema options 验证', () => {
  test('接受有效的 options 对象', () => {
    const result = AgentOverrideConfigSchema.safeParse({
      options: { textVerbosity: 'low' },
    });
    expect(result.success).toBe(true);
  });

  test('接受空的 options 对象', () => {
    const result = AgentOverrideConfigSchema.safeParse({ options: {} });
    expect(result.success).toBe(true);
  });

  test('接受 options 中的嵌套值', () => {
    const result = AgentOverrideConfigSchema.safeParse({
      options: {
        thinking: { type: 'enabled', budgetTokens: 16000 },
      },
    });
    expect(result.success).toBe(true);
  });

  test('接受 options 与其他字段共存', () => {
    const result = AgentOverrideConfigSchema.safeParse({
      model: 'openai/gpt-5.5',
      variant: 'high',
      temperature: 0.7,
      options: { textVerbosity: 'low' },
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.options).toEqual({ textVerbosity: 'low' });
    }
  });

  test('不带 options 的配置是有效的', () => {
    const result = AgentOverrideConfigSchema.safeParse({
      model: 'openai/gpt-5.5',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.options).toBeUndefined();
    }
  });

  test('拒绝非对象的 options', () => {
    const result = AgentOverrideConfigSchema.safeParse({
      options: 'not-an-object',
    });
    expect(result.success).toBe(false);
  });

  test('拒绝空的模型数组', () => {
    const result = AgentOverrideConfigSchema.safeParse({
      model: [],
    });
    expect(result.success).toBe(false);
  });

  test('接受 prompt 和 orchestratorPrompt 覆盖字段', () => {
    const result = AgentOverrideConfigSchema.safeParse({
      model: 'openai/gpt-5.5',
      prompt: 'You are a specialized reviewer.',
      orchestratorPrompt: '@reviewer\n- Role: Specialized reviewer',
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.prompt).toBe('You are a specialized reviewer.');
      expect(result.data.orchestratorPrompt).toBe(
        '@reviewer\n- Role: Specialized reviewer',
      );
    }
  });

  test('拒绝空的 prompt 字段', () => {
    const result = AgentOverrideConfigSchema.safeParse({
      model: 'openai/gpt-5.5',
      prompt: '',
    });
    expect(result.success).toBe(false);
  });

  test('拒绝空的 orchestratorPrompt 字段', () => {
    const result = AgentOverrideConfigSchema.safeParse({
      model: 'openai/gpt-5.5',
      orchestratorPrompt: '',
    });
    expect(result.success).toBe(false);
  });

  test('拒绝覆盖中的 description 字段', () => {
    const result = AgentOverrideConfigSchema.safeParse({
      model: 'openai/gpt-5.5',
      description: 'not supported for custom agents',
    } as Record<string, unknown>);
    expect(result.success).toBe(false);
  });
});

describe('PluginConfigSchema 自定义 Agent 专属 prompt 字段', () => {
  test('允许在内置顶级 Agent 覆盖上使用 prompt', () => {
    const result = PluginConfigSchema.safeParse({
      agents: {
        oracle: {
          model: 'openai/gpt-5.5',
          prompt: 'ignored built-in prompt override',
        },
      },
    });

    expect(result.success).toBe(true);
  });

  test('允许在内置顶级 Agent 覆盖上使用 orchestratorPrompt', () => {
    const result = PluginConfigSchema.safeParse({
      agents: {
        explorer: {
          model: 'openai/gpt-5.4-mini',
          orchestratorPrompt: '@explorer\n- Role: should be invalid here',
        },
      },
    });

    expect(result.success).toBe(true);
  });

  test('允许在内置预设 Agent 上使用自定义专属 prompt 字段', () => {
    const result = PluginConfigSchema.safeParse({
      presets: {
        openai: {
          oracle: {
            model: 'openai/gpt-5.5',
            prompt: 'ignored preset built-in prompt override',
          },
        },
      },
    });

    expect(result.success).toBe(true);
  });

  test('拒绝在编排器 Agent 覆盖上使用 orchestratorPrompt', () => {
    const result = PluginConfigSchema.safeParse({
      agents: {
        orchestrator: {
          model: 'openai/gpt-5.4-mini',
          orchestratorPrompt: '@orchestrator\n- Role: should be invalid here',
        },
      },
    });

    expect(result.success).toBe(false);
  });

  test('允许在自定义 Agent 上使用 prompt 字段', () => {
    const result = PluginConfigSchema.safeParse({
      agents: {
        janitor: {
          model: 'openai/gpt-5.4-mini',
          prompt: 'You are Janitor.',
          orchestratorPrompt: '@janitor\n- Role: Cleanup specialist',
        },
      },
    });

    expect(result.success).toBe(true);
  });

  test('接受 backgroundJobs 配置', () => {
    const result = PluginConfigSchema.safeParse({
      backgroundJobs: {
        maxSessionsPerAgent: 2,
        readContextMinLines: 10,
        readContextMaxFiles: 8,
      },
    });

    expect(result.success).toBe(true);
  });

  test('ACP Agent 超时默认为禁用', () => {
    const result = PluginConfigSchema.safeParse({
      acpAgents: {
        research: {
          command: 'research-acp',
        },
      },
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.acpAgents?.research.timeoutMs).toBe(0);
  });

  test('接受较长的 ACP Agent 超时时间', () => {
    const result = PluginConfigSchema.safeParse({
      acpAgents: {
        research: {
          command: 'research-acp',
          timeoutMs: 3_600_000,
        },
      },
    });

    expect(result.success).toBe(true);
  });

  test('拒绝超出计时器安全范围的 ACP Agent 超时', () => {
    const result = PluginConfigSchema.safeParse({
      acpAgents: {
        research: {
          command: 'research-acp',
          timeoutMs: 2_147_483_648,
        },
      },
    });

    expect(result.success).toBe(false);
  });
});

describe('disabled_agents', () => {
  test('禁用的 Agent 不会被创建', () => {
    const config: PluginConfig = {
      disabled_agents: ['designer', 'fixer'],
    };
    const agents = createAgents(config);
    const names = agents.map((a) => a.name);
    expect(names).not.toContain('designer');
    expect(names).not.toContain('fixer');
    expect(names).toContain('orchestrator');
    expect(names).toContain('explorer');
    expect(names).toContain('oracle');
    expect(names).toContain('librarian');
  });

  test('受保护的 Agent 不能被禁用', () => {
    const config: PluginConfig = {
      disabled_agents: ['orchestrator', 'councillor'],
    };
    const agents = createAgents(config);
    const names = agents.map((a) => a.name);
    expect(names).toContain('orchestrator');
    expect(names).toContain('councillor');
  });

  test('禁用 council 会禁用 council Agent', () => {
    const config: PluginConfig = {
      disabled_agents: ['council'],
    };
    const agents = createAgents(config);
    const names = agents.map((a) => a.name);
    expect(names).not.toContain('council');
    // councillor 受保护，它保留
    expect(names).toContain('councillor');
  });

  test('禁用 Agent 时 Agent 计数减少', () => {
    const agents = createAgents();
    expect(agents.length).toBe(7); // observer 禁用，council 未配置

    const disabledConfig: PluginConfig = {
      disabled_agents: ['observer', 'designer'],
    };
    const disabledAgents = createAgents(disabledConfig);
    expect(disabledAgents.length).toBe(6);
  });

  test('getDisabledAgents 遵守保护规则', () => {
    const config: PluginConfig = {
      disabled_agents: ['orchestrator', 'designer', 'councillor'],
    };
    const disabled = getDisabledAgents(config);
    expect(disabled.has('designer')).toBe(true);
    expect(disabled.has('orchestrator')).toBe(false);
    expect(disabled.has('councillor')).toBe(false);
  });

  test('getEnabledAgentNames 正确过滤', () => {
    const config: PluginConfig = {
      disabled_agents: ['designer', 'fixer'],
    };
    const enabled = getEnabledAgentNames(config);
    expect(enabled).not.toContain('designer');
    expect(enabled).not.toContain('fixer');
    expect(enabled).toContain('orchestrator');
    expect(enabled).toContain('explorer');
  });

  test('getEnabledAgentNames 包含已启用的自定义 Agent', () => {
    const config: PluginConfig = {
      disabled_agents: ['janitor'],
      agents: {
        janitor: { model: 'openai/gpt-5.4-mini' },
        reviewer: { model: 'openai/gpt-5.4-mini' },
      },
    };

    const enabled = getEnabledAgentNames(config);
    expect(enabled).toContain('reviewer');
    expect(enabled).not.toContain('janitor');
  });

  test('空的 disabled_agents 会创建 observer 但不创建未配置的 council', () => {
    const config: PluginConfig = {
      disabled_agents: [],
    };
    const agents = createAgents(config);
    const names = agents.map((a) => a.name);
    expect(agents.length).toBe(8);
    expect(names).toContain('observer');
    expect(names).not.toContain('council');
  });
});

describe('observer Agent', () => {
  test('observer 默认禁用', () => {
    const agents = createAgents();
    const names = agents.map((a) => a.name);
    expect(names).not.toContain('observer');
  });

  test('从 disabled_agents 移除后 observer 启用', () => {
    const config: PluginConfig = {
      disabled_agents: [],
    };
    const agents = createAgents(config);
    const names = agents.map((a) => a.name);
    expect(names).toContain('observer');
  });

  test('明确列出时 observer 禁用', () => {
    const config: PluginConfig = {
      disabled_agents: ['observer'],
    };
    const agents = createAgents(config);
    const names = agents.map((a) => a.name);
    expect(names).not.toContain('observer');
  });

  test('observer 可以与其他禁用的 Agent 同时启用', () => {
    const config: PluginConfig = {
      disabled_agents: ['designer'],
    };
    const agents = createAgents(config);
    const names = agents.map((a) => a.name);
    expect(names).toContain('observer');
    expect(names).not.toContain('designer');
  });

  test('DEFAULT_DISABLED_AGENTS 包含 observer', () => {
    expect(DEFAULT_DISABLED_AGENTS).toContain('observer');
  });
});
