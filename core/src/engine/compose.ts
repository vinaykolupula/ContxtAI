/**
 * @fileoverview Context Composition Orchestrator
 * Coordinates bundle retrieval from IndexedDB, reserves token capacity for structural
 * template wrappers and user identity definitions, executes ranking/pruning, and constructs
 * the finalized ComposedContext payload.
 */

import { CompositionConfig, ComposedContext } from "../types";
import { loadBundle } from "../store/indexeddb";
import { rankContext } from "./rank";
import { countTokens } from "./tokenCount";

/**
 * Structural token buffer reserved for platform template scaffolding
 * (markdown section headings, XML tags, separators, role introductions).
 *
 * Reserving 50 tokens prevents edge cases where the packed fields fill 100% of the
 * budget, causing the template wrapper (e.g. `<system_context>...</system_context>`)
 * to push the overall prompt over the host platform's maximum token allowance.
 */
const TEMPLATE_SCAFFOLDING_BUFFER = 50;

/**
 * Composes a finalized context object by loading the requested bundle from storage,
 * reserving budget for identity and template formatting envelopes, ranking and filtering
 * candidate fields, and calculating aggregate token utilization.
 *
 * @param bundleId - The UUID of the context bundle to compose.
 * @param config - The composition configuration (platform target, token ceiling, active tags, truncation policy).
 * @returns A promise resolving to the ComposedContext ready for platform-specific prompt serialization.
 * @throws {Error} If the bundle cannot be retrieved from storage or fails schema validation.
 *
 * @example
 * ```typescript
 * const composed = await composeContext("bundle-uuid-123", {
 *   platform: "chatgpt",
 *   tokenBudget: 8000,
 *   activeTags: ["coding"]
 * });
 * console.log(`Composed ${composed.fields.length} fields (${composed.estimatedTokens} tokens)`);
 * ```
 */
export async function composeContext(
  bundleId: string,
  config: CompositionConfig
): Promise<ComposedContext> {
  const bundle = await loadBundle(bundleId);

  // Calculate tokens consumed by identity persona definition
  let identityTokens = 0;
  if (bundle.identity && (bundle.identity.name || bundle.identity.role || bundle.identity.company)) {
    const idDesc = `You are assisting ${bundle.identity.name || "the user"}, ${bundle.identity.role || ""} at ${bundle.identity.company || ""}.`;
    identityTokens = countTokens(idDesc);
  }

  // Deduct identity representation and template structural envelope from the available budget
  const reservedEnvelope = identityTokens + TEMPLATE_SCAFFOLDING_BUFFER;
  const remainingBudget = Math.max(0, config.tokenBudget - reservedEnvelope);

  // Filter, rank, and knapsack-pack fields into the remaining token capacity
  const rankedFields = rankContext(bundle.fields, {
    platform: config.platform,
    tokenBudget: remainingBudget,
    activeTags: config.activeTags,
    query: config.query,
    allowTruncation: config.allowTruncation
  });

  // Calculate the total estimated token footprint (identity + fields + template wrapper)
  const fieldsTokens = rankedFields.reduce(
    (acc, field) => acc + countTokens(`${field.label}: ${field.content}`),
    0
  );

  const estimatedTokens = identityTokens + fieldsTokens + (rankedFields.length > 0 ? TEMPLATE_SCAFFOLDING_BUFFER : 0);

  return {
    bundleId: bundle.id,
    identity: bundle.identity || {},
    fields: rankedFields,
    estimatedTokens
  };
}
