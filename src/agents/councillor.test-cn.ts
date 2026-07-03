import { describe, expect, test } from 'bun:test';
import { createCouncillorAgent } from './councillor';

describe('createCouncillorAgent', () => {
  test('使用正确的名称创建代理', () => {
    const agent = createCouncillorAgent('test-model');
    expect(agent.name).toBe('councillor');
  });

  test('使用正确的描述创建代理', () => {
    const agent = createCouncillorAgent('test-model');
    expect(agent.description).toContain('Read-only council advisor');
  });

  test('从参数设置模型', () => {
    const agent = createCouncillorAgent('custom-model');
    expect(agent.config.model).toBe('custom-model');
  });

  test('将 temperature 设置为 0.2', () => {
    const agent = createCouncillorAgent('test-model');
    expect(agent.config.temperature).toBe(0.2);
  });

  test('未提供自定义提示时使用默认提示', () => {
    const agent = createCouncillorAgent('test-model');
    expect(agent.config.prompt).toContain(
      'councillor in a multi-model council',
    );
  });

  test('提供自定义提示时使用自定义提示', () => {
    const customPrompt = 'You are a custom advisor.';
    const agent = createCouncillorAgent('test-model', customPrompt);
    expect(agent.config.prompt).toBe(customPrompt);
    expect(agent.config.prompt).not.toContain('multi-model council');
  });

  test('追加自定义追加提示', () => {
    const customAppendPrompt = '此处为附加说明。';
    const agent = createCouncillorAgent(
      'test-model',
      undefined,
      customAppendPrompt,
    );
    expect(agent.config.prompt).toContain('multi-model council');
    expect(agent.config.prompt).toContain(customAppendPrompt);
    expect(agent.config.prompt).toContain('此处为附加说明。');
  });

  test('自定义提示和追加提示组合在一起', () => {
    const customPrompt = '仅自定义提示。';
    const customAppendPrompt = '附加路由上下文。';
    const agent = createCouncillorAgent(
      'test-model',
      customPrompt,
      customAppendPrompt,
    );
    expect(agent.config.prompt).toBe(
      `${customPrompt}\n\n${customAppendPrompt}`,
    );
  });
});

describe('councillor 权限', () => {
  test('默认全部拒绝（通配符）', () => {
    const agent = createCouncillorAgent('test-model');
    expect(agent.config.permission).toBeDefined();
    expect((agent.config.permission as Record<string, string>)['*']).toBe(
      'deny',
    );
  });

  test('显式拒绝 question 工具', () => {
    const agent = createCouncillorAgent('test-model');
    expect((agent.config.permission as Record<string, string>).question).toBe(
      'deny',
    );
  });

  test('允许只读工具', () => {
    const agent = createCouncillorAgent('test-model');
    const permission = agent.config.permission as Record<string, string>;
    expect(permission.read).toBe('allow');
    expect(permission.glob).toBe('allow');
    expect(permission.grep).toBe('allow');
    expect(permission.lsp).toBe('allow');
  });

  test('允许列表和代码搜索工具', () => {
    const agent = createCouncillorAgent('test-model');
    const permission = agent.config.permission as Record<string, string>;
    expect(permission.list).toBe('allow');
    expect(permission.codesearch).toBe('allow');
    expect(permission.ast_grep_search).toBe('allow');
  });

  test('显式拒绝变更和委托工具', () => {
    const agent = createCouncillorAgent('test-model');
    const permission = agent.config.permission as Record<string, string>;
    expect(permission.bash).toBe('deny');
    expect(permission.edit).toBe('deny');
    expect(permission.write).toBe('deny');
    expect(permission.apply_patch).toBe('deny');
    expect(permission.ast_grep_replace).toBe('deny');
    expect(permission.task).toBe('deny');
  });

  test('恰好有 15 条权限条目', () => {
    const agent = createCouncillorAgent('test-model');
    const permission = agent.config.permission as Record<string, string>;
    expect(Object.keys(permission)).toHaveLength(15);
  });
});
