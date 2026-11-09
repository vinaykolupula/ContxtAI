/**
 * @fileoverview ChatGPT Prompt Template Serializer
 * Formats composed context into bracketed markdown blocks (`[Label]`) optimized for
 * OpenAI GPT-4o and o-series reasoning models.
 */

import { PlatformTemplate, ComposedContext } from "../types";

/**
 * Platform template serializer for OpenAI ChatGPT.
 * Encapsulates user persona directives followed by bracketed contextual field sections.
 */
export const chatgptTemplate: PlatformTemplate = {
  platform: "chatgpt",
  maxTokens: 8000,
  format(context: ComposedContext): string {
    const lines: string[] = [];
    if (context.identity?.name || context.identity?.role || context.identity?.company) {
      let idStr = `You are assisting ${context.identity?.name || "the user"}`;
      if (context.identity?.role) idStr += `, ${context.identity.role}`;
      if (context.identity?.company) idStr += ` at ${context.identity.company}`;
      idStr += `.`;
      lines.push(idStr);
      lines.push("");
    }
    
    context.fields.forEach(f => {
      lines.push(`[${f.label}]`);
      lines.push(f.content);
      lines.push("");
    });
    
    return lines.join("\n").trim();
  }
};
