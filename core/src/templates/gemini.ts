/**
 * @fileoverview Gemini Prompt Template Serializer
 * Formats composed context into structured markdown headings (`## Section`) optimized for
 * Google Gemini 1.5 Pro and Gemini 2.0 Flash models.
 */

import { PlatformTemplate, ComposedContext } from "../types";

/**
 * Platform template serializer for Google Gemini.
 * Formats user persona instructions and converts context fields into clear Markdown H2 headings.
 * Configured with a 10,000 token default ceiling to leverage Gemini's million-token context window.
 */
export const geminiTemplate: PlatformTemplate = {
  platform: "gemini",
  maxTokens: 10000,
  format(context: ComposedContext): string {
    const lines: string[] = [];
    if (context.identity?.name || context.identity?.role || context.identity?.company) {
      let idStr = `Instructions for assisting ${context.identity?.name || "the user"}`;
      if (context.identity?.role) idStr += `, ${context.identity.role}`;
      if (context.identity?.company) idStr += ` at ${context.identity.company}`;
      idStr += `:`;
      lines.push(idStr);
      lines.push("");
    }
    
    context.fields.forEach(f => {
      lines.push(`## ${f.label}`);
      lines.push(f.content);
      lines.push("");
    });
    
    return lines.join("\n").trim();
  }
};
