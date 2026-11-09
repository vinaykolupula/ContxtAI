/**
 * @fileoverview Unit Tests for Platform Template Serializers
 * Verifies prompt dialect formatting across ChatGPT, Claude, Cursor, and fallback platforms.
 * Tests W3C-compliant XML tag sanitization in Claude templates.
 */

import { describe, it, expect } from 'vitest';
import { getTemplate } from '../src/templates/index';

describe('Templates Engine', () => {
  it('should format ChatGPT template correctly', () => {
    const template = getTemplate('chatgpt');
    const result = template.format({
      bundleId: '1',
      estimatedTokens: 50,
      identity: { name: 'Alice', role: 'Engineer' },
      fields: [
        { id: '1', label: 'Stack', content: 'Node.js', weight: 10, tags: [] }
      ]
    });
    
    expect(result).toContain('You are assisting Alice, Engineer');
    expect(result).toContain('[Stack]');
    expect(result).toContain('Node.js');
  });

  it('should format Claude template using valid sanitized XML tags', () => {
    const template = getTemplate('claude');
    const result = template.format({
      bundleId: '1',
      estimatedTokens: 50,
      identity: {},
      fields: [
        { id: '1', label: 'Tech Stack', content: 'React', weight: 10, tags: [] },
        { id: '2', label: 'C++ & Go Rules', content: 'Use smart pointers', weight: 8, tags: [] },
        { id: '3', label: '123 Numbered', content: 'Rule 123', weight: 7, tags: [] }
      ]
    });

    // Verify standard label conversion
    expect(result).toContain('<tech_stack>');
    expect(result).toContain('</tech_stack>');
    // Verify special characters like + and & are sanitized to valid XML tag characters
    expect(result).toContain('<c_go_rules>');
    expect(result).toContain('</c_go_rules>');
    // Verify tag starting with a digit gets a safe 'context_' prefix to satisfy XML spec
    expect(result).toContain('<context_123_numbered>');
    expect(result).toContain('</context_123_numbered>');
  });

  it('should format Cursor template with markdown rules header', () => {
    const template = getTemplate('cursor');
    const result = template.format({
      bundleId: '1',
      estimatedTokens: 50,
      identity: { name: 'Bob', role: 'Dev' },
      fields: [
        { id: '1', label: 'Style', content: 'Strict TS', weight: 9, tags: [] }
      ]
    });

    expect(result).toContain('# Project Context & Coding Guidelines');
    expect(result).toContain('User: Bob (Dev)');
    expect(result).toContain('## Style');
    expect(result).toContain('Strict TS');
  });

  it('should format Grok template correctly', () => {
    const template = getTemplate('grok');
    expect(template).toBeDefined();
    expect(template.platform).toBe('grok');
    const result = template.format({
      bundleId: '1',
      estimatedTokens: 35,
      identity: { name: 'Elon', role: 'Engineer' },
      fields: [
        { id: '1', label: 'Guidelines', content: 'Be witty and truthful', weight: 10, tags: ['general'] }
      ]
    });
    expect(result).toContain('Context: Assisting Elon, Engineer');
    expect(result).toContain('### Guidelines');
    expect(result).toContain('Be witty and truthful');
  });

  it('should format DeepSeek template correctly', () => {
    const template = getTemplate('deepseek');
    expect(template).toBeDefined();
    expect(template.platform).toBe('deepseek');
    const result = template.format({
      bundleId: '1',
      estimatedTokens: 35,
      identity: { name: 'Researcher', role: 'Analyst' },
      fields: [
        { id: '1', label: 'Reasoning Mode', content: 'Step-by-step mathematical logic', weight: 10, tags: ['coding'] }
      ]
    });
    expect(result).toContain('Context: Assisting Researcher, Analyst');
    expect(result).toContain('### Reasoning Mode');
    expect(result).toContain('Step-by-step mathematical logic');
  });

  it('should provide fallback template for other platforms like perplexity', () => {
    const template = getTemplate('perplexity');
    expect(template).toBeDefined();
    const result = template.format({
      bundleId: '1',
      estimatedTokens: 30,
      identity: {},
      fields: [
        { id: '1', label: 'Facts', content: 'Domain info', weight: 5, tags: [] }
      ]
    });
    expect(result).toContain('### Facts');
    expect(result).toContain('Domain info');
  });
});
