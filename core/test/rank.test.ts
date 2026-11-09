/**
 * @fileoverview Unit Tests for Context Ranking & Budget Pruning
 * Tests priority-based knapsack selection, platform conditional whitelisting,
 * bundle tag intersection filtering, and soft truncation for high-weight fields.
 */

import { describe, it, expect } from 'vitest';
import { rankContext } from '../src/engine/rank';
import { ContextField } from '../src/types';

describe('Context Ranking Logic', () => {
  it('should trim fields that exceed the token budget', () => {
    // When multiple fields exceed the total budget ceiling, lowest priority fields must be dropped
    const fields: ContextField[] = [
      { id: '1', label: 'Field 1', content: 'Very long content that consumes tokens...', weight: 10, tags: [] },
      { id: '2', label: 'Field 2', content: 'Small content', weight: 8, tags: [] },
      { id: '3', label: 'Field 3', content: 'Medium content goes here', weight: 9, tags: [] },
    ];

    const result = rankContext(fields, { platform: 'chatgpt', tokenBudget: 10, allowTruncation: false });
    expect(result.length).toBeLessThan(3);
  });

  it('should filter out fields using conditional platform tags', () => {
    // Fields restricted to a specific platform should be omitted on incompatible targets
    const fields: ContextField[] = [
      { id: '1', label: 'A', content: 'A', weight: 10, tags: [], conditional: { platform: ['claude'] } },
      { id: '2', label: 'B', content: 'B', weight: 9, tags: [], conditional: { platform: ['chatgpt'] } },
    ];

    const result = rankContext(fields, { platform: 'chatgpt', tokenBudget: 100 });
    expect(result.length).toBe(1);
    expect(result[0].id).toBe('2');
  });

  it('should filter out fields matching conditional.bundleTag when not in activeTags', () => {
    const fields: ContextField[] = [
      { id: '1', label: 'Feature Flags', content: 'Use dark mode', weight: 9, tags: ['general'], conditional: { bundleTag: 'beta' } },
      { id: '2', label: 'General Info', content: 'Standard guidelines', weight: 8, tags: ['general'] },
    ];

    // Case 1: activeTags does not include 'beta' -> Field 1 must be filtered out
    const resWithoutTag = rankContext(fields, { platform: 'chatgpt', tokenBudget: 100, activeTags: ['general'] });
    expect(resWithoutTag.length).toBe(1);
    expect(resWithoutTag[0].id).toBe('2');

    // Case 2: activeTags includes 'beta' -> Both fields qualify
    const resWithTag = rankContext(fields, { platform: 'chatgpt', tokenBudget: 100, activeTags: ['general', 'beta'] });
    expect(resWithTag.length).toBe(2);
    expect(resWithTag.map(f => f.id)).toContain('1');
    expect(resWithTag.map(f => f.id)).toContain('2');
  });

  it('should soft-truncate a high-priority field that slightly exceeds the budget', () => {
    const longContent = 'A'.repeat(500); // ~125 tokens
    const fields: ContextField[] = [
      { id: '1', label: 'Core Architecture', content: longContent, weight: 10, tags: [] }
    ];

    // Budget of 50 tokens is too small for 125 tokens, but large enough for soft truncation with notice
    const result = rankContext(fields, { platform: 'chatgpt', tokenBudget: 50, allowTruncation: true });
    expect(result.length).toBe(1);
    expect(result[0].content).toContain('[Context truncated to fit token budget]');
  });
});
