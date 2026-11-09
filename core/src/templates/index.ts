/**
 * @fileoverview Prompt Serialization Template Registry
 * Exports platform-specific formatting adapters and factory resolver `getTemplate()`
 * ensuring all supported platforms (and generic fallbacks) receive syntactically optimal prompts.
 */

import { AIPlatform, PlatformTemplate, ComposedContext } from "../types";
import { chatgptTemplate } from "./chatgpt";
import { claudeTemplate } from "./claude";
import { geminiTemplate } from "./gemini";

/**
 * Cursor IDE prompt formatting template.
 * Serializes context into `.cursorrules` style markdown sections with explicit coding directives.
 */
export const cursorTemplate: PlatformTemplate = {
  platform: "cursor",
  maxTokens: 8000,
  format(context: ComposedContext): string {
    const lines: string[] = ["# Project Context & Coding Guidelines", ""];
    if (context.identity?.name || context.identity?.role || context.identity?.company) {
      let idStr = `User: ${context.identity?.name || "Developer"}`;
      if (context.identity?.role) idStr += ` (${context.identity.role})`;
      if (context.identity?.company) idStr += ` @ ${context.identity.company}`;
      lines.push(idStr, "");
    }
    context.fields.forEach(f => {
      lines.push(`## ${f.label}`);
      lines.push(f.content);
      lines.push("");
    });
    return lines.join("\n").trim();
  }
};

/**
 * Midjourney image prompt formatting template.
 * Compacts context fields into a flattened, comma-separated token sequence suitable for `/imagine`.
 */
export const midjourneyTemplate: PlatformTemplate = {
  platform: "midjourney",
  maxTokens: 300,
  format(context: ComposedContext): string {
    const tokens = context.fields
      .map(f => f.content)
      .join(", ")
      .replace(/\n+/g, " ");
    return tokens.trim();
  }
};

/**
 * Fallback Markdown template factory.
 * Provides standard H3 Markdown structuring for platforms without custom serializers (e.g. Perplexity, Ollama).
 *
 * @param platform - Target AI platform identifier.
 * @returns A PlatformTemplate adhering to standard markdown conventions.
 */
export const defaultMarkdownTemplate = (platform: AIPlatform): PlatformTemplate => ({
  platform,
  maxTokens: 8000,
  format(context: ComposedContext): string {
    const lines: string[] = [];
    if (context.identity?.name || context.identity?.role || context.identity?.company) {
      let idStr = `Context: Assisting ${context.identity?.name || "the user"}`;
      if (context.identity?.role) idStr += `, ${context.identity.role}`;
      if (context.identity?.company) idStr += ` at ${context.identity.company}`;
      lines.push(idStr, "");
    }
    context.fields.forEach(f => {
      lines.push(`### ${f.label}`);
      lines.push(f.content);
      lines.push("");
    });
    return lines.join("\n").trim();
  }
});

/**
 * Internal registry of pre-configured platform templates.
 */
const templates: Record<string, PlatformTemplate> = {
  chatgpt: chatgptTemplate,
  claude: claudeTemplate,
  gemini: geminiTemplate,
  cursor: cursorTemplate,
  midjourney: midjourneyTemplate,
  grok: defaultMarkdownTemplate("grok"),
  deepseek: defaultMarkdownTemplate("deepseek"),
};

/**
 * Resolves the appropriate prompt serializer template for a designated AI platform.
 * Returns the customized template if registered, or falls back to `defaultMarkdownTemplate`.
 *
 * @param platform - Target AI platform key.
 * @returns The matching or fallback PlatformTemplate.
 *
 * @example
 * ```typescript
 * const template = getTemplate("claude");
 * const promptString = template.format(composedContext);
 * ```
 */
export function getTemplate(platform: AIPlatform): PlatformTemplate {
  const template = templates[platform];
  if (template) return template;
  return defaultMarkdownTemplate(platform);
}

export * from "./chatgpt";
export * from "./claude";
export * from "./gemini";
