import { describe, expect, test } from 'bun:test';
import { formatCouncillorPrompt, formatCouncillorResults } from './council';

describe('formatCouncillorResults', () => {
  const originalPrompt =
    '在 TypeScript 中实现 REST API 的最佳方式是什么？';

  test('正确格式化已完成的 councillor 结果', () => {
    const councillorResults = [
      {
        name: 'alpha',
        model: 'anthropic/claude-opus-4-6',
        status: 'completed',
        result: '使用 Express.js 配合 TypeScript 接口以获得类型安全。',
      },
      {
        name: 'beta',
        model: 'openai/gpt-5.5',
        status: 'completed',
        result:
          '考虑使用 Fastify 以获得更好的性能和内建类型验证。',
      },
    ];

    const formatted = formatCouncillorResults(
      originalPrompt,
      councillorResults,
    );

    expect(formatted).toContain('**Original Prompt**:');
    expect(formatted).toContain(originalPrompt);
    expect(formatted).toContain('**alpha** (claude-opus-4-6):');
    expect(formatted).toContain('**beta** (gpt-5.5):');
    expect(formatted).toContain(
      '使用 Express.js 配合 TypeScript 接口以获得类型安全。',
    );
    expect(formatted).toContain(
      '考虑使用 Fastify 以获得更好的性能和内建类型验证。',
    );
    expect(formatted).toContain('**Councillor Responses**:');
    expect(formatted).toContain(
      'You MUST follow the Synthesis Process steps before producing output',
    );
    expect(formatted).toContain(
      'consensus confidence rating (unanimous, majority, or split)',
    );
    expect(formatted).not.toContain('**Failed/Timed-out Councillors**:');
  });

  test('包含失败的 councillor 部分', () => {
    const councillorResults = [
      {
        name: 'alpha',
        model: 'anthropic/claude-opus-4-6',
        status: 'completed',
        result: '使用 Express.js 配合 TypeScript 接口以获得类型安全。',
      },
      {
        name: 'beta',
        model: 'openai/gpt-5.5',
        status: 'timed_out',
        error: '请求在 180000ms 后超时',
      },
      {
        name: 'gamma',
        model: 'google/gemini-pro',
        status: 'failed',
        error: 'Provider 返回了空响应',
      },
    ];

    const formatted = formatCouncillorResults(
      originalPrompt,
      councillorResults,
    );

    expect(formatted).toContain('**Councillor Responses**:');
    expect(formatted).toContain('**alpha** (claude-opus-4-6):');
    expect(formatted).toContain(
      '使用 Express.js 配合 TypeScript 接口以获得类型安全。',
    );
    expect(formatted).toContain('**Failed/Timed-out Councillors**:');
    expect(formatted).toContain(
      '**beta**: timed_out — 请求在 180000ms 后超时',
    );
    expect(formatted).toContain(
      '**gamma**: failed — Provider 返回了空响应',
    );
    expect(formatted).not.toContain('**beta** (gpt-5.5):');
    expect(formatted).not.toContain('**gamma** (gemini-pro):');
  });

  test('所有 councillor 都失败时返回回退消息', () => {
    const councillorResults = [
      {
        name: 'alpha',
        model: 'anthropic/claude-opus-4-6',
        status: 'timeout',
        error: '请求超时',
      },
      {
        name: 'beta',
        model: 'openai/gpt-5.5',
        status: 'error',
        error: 'Provider 错误',
      },
    ];

    const formatted = formatCouncillorResults(
      originalPrompt,
      councillorResults,
    );

    expect(formatted).toContain('**Original Prompt**:');
    expect(formatted).toContain(originalPrompt);
    expect(formatted).toContain('**Councillor Responses**:');
    expect(formatted).toContain('All councillors failed to produce output:');
    expect(formatted).toContain('**alpha** (claude-opus-4-6):');
    expect(formatted).toContain('**beta** (gpt-5.5):');
    expect(formatted).toContain('请求超时');
    expect(formatted).toContain('Provider 错误');
  });

  test('处理有结果且状态为 completed 的 councillor', () => {
    const councillorResults = [
      {
        name: 'alpha',
        model: 'anthropic/claude-opus-4-6',
        status: 'completed',
        result: '有效响应',
      },
      {
        name: 'beta',
        model: 'openai/gpt-5.5',
        status: 'completed',
        result: '另一个有效响应',
      },
    ];

    const formatted = formatCouncillorResults(
      originalPrompt,
      councillorResults,
    );

    expect(formatted).toContain('**alpha** (claude-opus-4-6):');
    expect(formatted).toContain('有效响应');
    expect(formatted).toContain('**beta** (gpt-5.5):');
    expect(formatted).toContain('另一个有效响应');
    expect(formatted).toContain('review each councillor response individually');
  });
});

describe('formatCouncillorPrompt', () => {
  const userPrompt = '如何在 TypeScript 中实现 async/await？';

  test('未提供 councillor prompt 时返回原样', () => {
    const formatted = formatCouncillorPrompt(userPrompt);
    expect(formatted).toBe(userPrompt);
  });

  test('提供 councillor prompt 时使用分隔符连接', () => {
    const councillorPrompt =
      '你是一名 TypeScript 专家。专注于实际示例。';
    const formatted = formatCouncillorPrompt(userPrompt, councillorPrompt);

    expect(formatted).toContain(councillorPrompt);
    expect(formatted).toContain(userPrompt);
    expect(formatted).toContain('---');
    expect(formatted).toMatch(
      new RegExp(
        `^${councillorPrompt.replace(
          /[.*+?^${}()|[\]\\]/g,
          '\\$&',
        )}\\n\\n---\\n\\n${userPrompt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
      ),
    );
  });

  test('处理多行 councillor prompt', () => {
    const councillorPrompt =
      '你是一名专家。\n注重清晰度。\n提供代码示例。';
    const formatted = formatCouncillorPrompt(userPrompt, councillorPrompt);

    expect(formatted).toContain(councillorPrompt);
    expect(formatted).toContain(userPrompt);
    expect(formatted).toContain('---');
    expect(formatted).toMatch(
      new RegExp(
        `^${councillorPrompt.replace(
          /[.*+?^${}()|[\]\\]/g,
          '\\$&',
        )}\\n\\n---\\n\\n${userPrompt.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`,
      ),
    );
  });

  test('处理空的 councillor prompt', () => {
    const formatted = formatCouncillorPrompt(userPrompt, '');
    expect(formatted).toBe(userPrompt);
  });

  test('使用 councillor prompt 处理多行用户 prompt', () => {
    const councillorPrompt = '你是一名专家。';
    const multilineUserPrompt = 'Line 1\nLine 2\nLine 3';
    const formatted = formatCouncillorPrompt(
      multilineUserPrompt,
      councillorPrompt,
    );

    expect(formatted).toContain(councillorPrompt);
    expect(formatted).toContain(multilineUserPrompt);
    expect(formatted).toContain('---');
    expect(formatted).toMatch(
      new RegExp(
        `^${councillorPrompt.replace(
          /[.*+?^${}()|[\]\\]/g,
          '\\$&',
        )}\\n\\n---\\n\\n${multilineUserPrompt.replace(
          /[.*+?^${}()|[\]\\]/g,
          '\\$&',
        )}$`,
      ),
    );
  });
});
