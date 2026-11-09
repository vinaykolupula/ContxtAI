/**
 * @fileoverview Context Ranking & Knapsack Optimization Engine
 * Selects, prioritizes, and packs modular context fields into a bounded token budget
 * using a deterministic multi-stage filtering pipeline and bounded knapsack heuristic
 * with boundary-preserving soft truncation.
 */

import { ContextField, RankConfig } from "../types";
import { countTokens } from "./tokenCount";

/**
 * Visual warning suffix appended to high-priority fields that undergo soft truncation
 * to alert the receiving LLM that content was pruned due to token ceiling limits.
 */
const TRUNCATION_NOTICE = " ... [Context truncated to fit token budget]";

/**
 * Evaluates, filters, ranks, and packs context fields to satisfy a hard token budget constraint.
 *
 * ### Execution Pipeline:
 * 1. **Platform Compatibility Gate:** Drops fields whose `conditional.platform` whitelist excludes `config.platform`.
 * 2. **Bundle Tag Gate:** Drops fields requiring specific bundle categories when those tags are not currently active.
 * 3. **Active Semantic Tag Matching:** Filters fields based on whether their tags intersect with the platform's
 *    active tag set (fields with empty tags are treated as universal pass-throughs).
 * 4. **Priority Weight Sorting:** Sorts qualifying fields in descending priority order (10 down to 1).
 * 5. **Greedy Knapsack Packing with Soft Truncation:**
 *    - Fully includes fields that fit within remaining token capacity.
 *    - When a high-priority field (`weight >= 7`) overflows the remaining budget, instead of discarding critical
 *      domain rules, it performs word-boundary aware soft truncation and appends `TRUNCATION_NOTICE`.
 *    - Halts further additions once the token capacity is saturated.
 *
 * @param fields - Raw list of candidate context fields from the active context bundle.
 * @param config - Ranking and budgeting parameters including target platform, token ceiling, and tag filters.
 * @returns An array of filtered, prioritized, and budget-compliant ContextField objects.
 *
 * @example
 * ```typescript
 * const ranked = rankContext(bundle.fields, {
 *   platform: "claude",
 *   tokenBudget: 8000,
 *   activeTags: ["coding", "general"]
 * });
 * ```
 */
export function rankContext(
  fields: ContextField[],
  config: RankConfig
): ContextField[] {
  if (!fields || fields.length === 0 || config.tokenBudget <= 0) {
    return [];
  }

  // 1. Filter out fields explicitly restricted from the target platform
  let filtered = fields.filter(f => {
    if (f.conditional?.platform && !f.conditional.platform.includes(config.platform)) {
      return false;
    }
    return true;
  });

  // 2. Filter by conditional bundle tag (if specified on the field)
  filtered = filtered.filter(f => {
    if (f.conditional?.bundleTag) {
      if (!config.activeTags || !config.activeTags.includes(f.conditional.bundleTag)) {
        return false;
      }
    }
    return true;
  });

  // 3. Filter by active semantic tags (if the platform config specifies active tags)
  if (config.activeTags && config.activeTags.length > 0) {
    filtered = filtered.filter(f => {
      // Universal fields without tags always pass through
      if (!f.tags || f.tags.length === 0) return true;
      // Tagged fields must match at least one active tag
      return f.tags.some(tag => config.activeTags!.includes(tag));
    });
  }

  // 4. Stable sort by priority weight (descending: highest weight first)
  const sorted = [...filtered].sort((a, b) => (b.weight ?? 0) - (a.weight ?? 0));

  // 5. Enforce token budget via greedy packing
  const trimmed: ContextField[] = [];
  let currentTokens = 0;
  const allowTruncation = config.allowTruncation ?? true;

  for (const field of sorted) {
    const fieldHeader = field.label ? `${field.label}: ` : "";
    const fieldTokens = countTokens(fieldHeader + field.content);

    if (currentTokens + fieldTokens <= config.tokenBudget) {
      trimmed.push({ ...field });
      currentTokens += fieldTokens;
    } else if (allowTruncation && field.weight >= 7) {
      // High-priority field that partially exceeds remaining budget:
      // Perform soft truncation rather than completely dropping critical context.
      const remainingTokens = config.tokenBudget - currentTokens;
      const noticeTokens = countTokens(fieldHeader + TRUNCATION_NOTICE);

      // Only attempt truncation if there is sufficient space for at least 15 tokens of useful text
      if (remainingTokens > noticeTokens + 15) {
        const availableContentTokens = remainingTokens - noticeTokens;
        const availableChars = Math.max(20, availableContentTokens * 4);
        
        // Find last space before character limit to avoid splitting words awkwardly
        let truncatedSlice = field.content.slice(0, availableChars);
        const lastSpace = truncatedSlice.lastIndexOf(" ");
        if (lastSpace > availableChars * 0.7) {
          truncatedSlice = truncatedSlice.slice(0, lastSpace);
        }

        const truncatedContent = truncatedSlice.trim() + TRUNCATION_NOTICE;
        trimmed.push({
          ...field,
          content: truncatedContent
        });
        currentTokens += countTokens(fieldHeader + truncatedContent);
        // Saturated remaining capacity with high-priority field; terminate packing loop
        break;
      }
    }
  }

  return trimmed;
}
