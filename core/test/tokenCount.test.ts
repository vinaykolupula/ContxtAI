/**
 * @fileoverview Unit Tests for Calibrated Sub-Word Token Estimator
 * Tests accurate token estimation across ASCII phrases, CJK multi-byte glyphs,
 * and programming syntax punctuation.
 */

import { describe, it, expect } from 'vitest';
import { countTokens } from '../src/engine/tokenCount';

describe('Calibrated Token Counter', () => {
  it('returns 0 for empty string', () => {
    // Invariant: empty strings consume 0 tokens
    expect(countTokens('')).toBe(0);
  });

  it('estimates standard English sentences accurately', () => {
    const text = 'This is a clean sentence for context.';
    const tokens = countTokens(text);
    // ~37 chars; standard BPE typically tokenizes this into 9-11 tokens
    expect(tokens).toBeGreaterThanOrEqual(9);
    expect(tokens).toBeLessThanOrEqual(13);
  });

  it('weights CJK characters higher than ASCII to reflect sub-word tokenization', () => {
    const english = 'abcd'; // 4 ASCII chars (~1 token)
    const cjk = '你好世界'; // 4 CJK chars (each character maps to ~1-2 tokens)

    expect(countTokens(cjk)).toBeGreaterThan(countTokens(english));
  });

  it('weights programming syntax punctuation appropriately', () => {
    const plain = 'abcdefghij';
    const code = 'const { a } = obj;';

    // Programming delimiters like '{', '}', ';', and '=' cause sub-word fragmentation
    expect(countTokens(code)).toBeGreaterThan(countTokens(plain));
  });
});
