/**
 * @fileoverview Claude Prompt Template Serializer
 * Formats composed context into structured XML nodes as recommended by Anthropic's
 * Claude prompt engineering guidelines for unambiguous boundary separation.
 */

import { PlatformTemplate, ComposedContext } from "../types";

/**
 * Sanitizes a field label into a strictly valid, safe XML element tag name.
 *
 * Rules:
 * - Normalizes to lowercase and replaces all non-alphanumeric/hyphen/underscore characters with underscores.
 * - Collapses consecutive underscores into single underscores.
 * - Strips leading and trailing underscores.
 * - Prefixes numeric or empty start characters with `context_` to satisfy W3C XML specification.
 *
 * @param label - Raw human-readable field label (e.g. "C++ & Go Guidelines").
 * @returns A safe, normalized XML tag name (e.g. "c_go_guidelines").
 * @internal
 */
function sanitizeXmlTag(label: string): string {
  const sanitized = label
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');

  if (!sanitized || /^[0-9]/.test(sanitized)) {
    return `context_${sanitized || 'field'}`;
  }
  return sanitized;
}

/**
 * Platform template serializer for Anthropic Claude.
 * Wraps user identity in system instructions and encloses each context field in
 * cleanly sanitized XML elements for optimal instruction adherence in Claude 3.5 Sonnet / Opus.
 */
export const claudeTemplate: PlatformTemplate = {
  platform: "claude",
  maxTokens: 8000,
  format(context: ComposedContext): string {
    const lines: string[] = [];
    if (context.identity?.name || context.identity?.role || context.identity?.company) {
      let idStr = `System Instruction: You are assisting ${context.identity?.name || "the user"}`;
      if (context.identity?.role) idStr += `, ${context.identity.role}`;
      if (context.identity?.company) idStr += ` at ${context.identity.company}`;
      idStr += `.`;
      lines.push(idStr);
      lines.push("");
    }
    
    context.fields.forEach(f => {
      const tag = sanitizeXmlTag(f.label);
      lines.push(`<${tag}>`);
      lines.push(f.content);
      lines.push(`</${tag}>`);
      lines.push("");
    });
    
    return lines.join("\n").trim();
  }
};
