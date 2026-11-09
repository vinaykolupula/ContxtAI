/**
 * @fileoverview Main Entry Point for @contxtai/core
 * Exports public APIs for context bundle storage, ranking, composition,
 * sensitive data scrubbing, token estimation, and profile import/export workflows.
 */

import { ContextBundle } from "./types";
import { loadBundle, saveBundle, setActiveBundleId } from "./store/indexeddb";

export * from "./types";
export { 
  loadBundle, saveBundle, getAllBundles, deleteBundle, 
  createBundle, updateField, getActiveBundleId, setActiveBundleId,
  resetDBConnection 
} from "./store/indexeddb";
export * from "./engine/tokenCount";
export * from "./engine/rank";
export * from "./engine/compose";
export * from "./engine/scrubber";
export * from "./templates";
export * from "./config";

/**
 * Serializes a ContextBundle and all its associated fields into a formatted JSON string.
 *
 * @param id - UUID string of the bundle to export.
 * @returns A promise resolving to the pretty-printed JSON string representation.
 * @throws {Error} If the bundle cannot be found in storage.
 *
 * @example
 * ```typescript
 * const jsonString = await exportBundle("bundle-id-123");
 * console.log("Exported bundle JSON:", jsonString);
 * ```
 */
export async function exportBundle(id: string): Promise<string> {
  const bundle = await loadBundle(id);
  return JSON.stringify(bundle, null, 2);
}

/**
 * Validates, normalizes, and imports a serialized JSON string as a new or updated ContextBundle.
 *
 * Defensive Guarantees:
 * 1. Syntax check: Rejects malformed JSON syntax.
 * 2. Schema check: Requires root object with valid `id`, `name`, and `fields` array.
 * 3. Type sanitization: Coerces weights to integers between 1 and 10; ensures string contents.
 * 4. Collision prevention: If a bundle with the same UUID already exists, generates a new UUID.
 *
 * @param json - Raw JSON string containing bundle data.
 * @returns A promise resolving to the validated, persisted ContextBundle.
 * @throws {Error} If the JSON syntax is invalid or required schema properties are absent.
 *
 * @example
 * ```typescript
 * const imported = await importBundle(rawJsonString);
 * console.log(`Imported bundle: ${imported.name} (${imported.fields.length} fields)`);
 * ```
 */
export async function importBundle(json: string): Promise<ContextBundle> {
  let parsed: any;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    throw new Error("Invalid JSON: syntax error in bundle string");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("Invalid bundle: root must be an object");
  }

  if (!parsed.id || !parsed.name || !Array.isArray(parsed.fields)) {
    throw new Error("Invalid bundle schema: missing required id, name, or fields array");
  }

  const bundle: ContextBundle = {
    version: typeof parsed.version === "string" ? parsed.version : "1.0",
    id: typeof parsed.id === "string" ? parsed.id : crypto.randomUUID(),
    name: String(parsed.name).trim() || "Imported Bundle",
    description: typeof parsed.description === "string" ? parsed.description : "",
    createdAt: typeof parsed.createdAt === "string" ? parsed.createdAt : new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    identity: parsed.identity && typeof parsed.identity === "object" ? parsed.identity : {},
    fields: parsed.fields.map((f: any, idx: number) => ({
      id: typeof f.id === "string" ? f.id : crypto.randomUUID(),
      label: typeof f.label === "string" && f.label.trim() ? f.label.trim() : `Field ${idx + 1}`,
      content: typeof f.content === "string" ? f.content : String(f.content ?? ""),
      weight: typeof f.weight === "number" && !isNaN(f.weight) ? Math.min(10, Math.max(1, Math.round(f.weight))) : 5,
      tags: Array.isArray(f.tags) ? f.tags.filter((t: any) => typeof t === "string") : ["general"],
      conditional: f.conditional && typeof f.conditional === "object" ? f.conditional : undefined
    }))
  };

  try {
    await loadBundle(bundle.id);
    bundle.id = crypto.randomUUID();
  } catch (e) {
    // Unique ID, keep original
  }

  await saveBundle(bundle);
  return bundle;
}

/**
 * Sets the designated bundle as the globally active context profile.
 * Alias for `setActiveBundleId`.
 *
 * @param id - UUID string of the bundle to activate.
 * @returns A promise resolving when the active bundle pointer is updated in settings.
 */
export async function activateBundle(id: string): Promise<void> {
  return setActiveBundleId(id);
}
