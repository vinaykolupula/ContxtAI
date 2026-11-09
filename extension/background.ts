/**
 * @fileoverview Manifest V3 Background Service Worker
 * Serves as the central secure message bus and database gateway for ContxtAI.
 * 
 * ### Security & Architectural Invariants:
 * 1. Content scripts on third-party origins (e.g. `chatgpt.com`, `claude.ai`) cannot access the extension's
 *    isolated IndexedDB due to the browser's Same-Origin Policy. The background worker acts as the privileged broker.
 * 2. Origin Guard: Verifies that `sender.id === chrome.runtime.id` to reject unauthorized external extension messages.
 * 3. Pre-Storage DLP Scrubbing: Every text payload captured from third-party DOMs must pass through `scrubText()`
 *    before being written to local storage, preventing inadvertent persistence of leaked API keys or passwords.
 * 4. Ephemeral Timeout Guard: All async IDB calls are wrapped with `withTimeout` to guarantee deterministic resolution
 *    before the browser suspends the MV3 service worker.
 */

import { getActiveBundleId, loadBundle, saveBundle, getAllBundles, scrubText } from "@contxtai/core";
import type { ContextBundle, ContextField } from "@contxtai/core";

/**
 * Wraps a promise with a timeout rejection to prevent MV3 service worker execution hangs.
 *
 * @template T - Type of the promise result.
 * @param promise - The async operation to execute.
 * @param ms - Milliseconds to wait before rejecting (defaults to 4000ms).
 * @returns A promise that resolves with the value or rejects upon timeout.
 * @internal
 */
function withTimeout<T>(promise: Promise<T>, ms: number = 4000): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error(`Timeout after ${ms}ms`)), ms))
  ]);
}

/**
 * Central runtime message listener handling inter-process communication between
 * content scripts, options page, and popup UI.
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  // Security Guard: Reject messages from unexpected origins or unauthorized external contexts
  if (sender.id !== chrome.runtime.id) {
    console.warn("ContxtAI Security: Unauthorized message rejected from sender:", sender);
    sendResponse({ success: false, error: "Unauthorized sender" });
    return false;
  }

  // Handle Micro-Capture: When a user highlights text on an AI page and clicks "Save to Profile"
  if (message.action === "SAVE_FIELD") {
    (async () => {
      try {
        if (!message.text || typeof message.text !== "string") {
          return sendResponse({ success: false, error: "Invalid payload: text string required." });
        }

        const activeId = await withTimeout(getActiveBundleId());
        let bundleToUpdate: ContextBundle | undefined;

        // Try to update the active bundle, or fallback to the first available bundle
        if (activeId) {
          bundleToUpdate = await withTimeout(loadBundle(activeId));
        } else {
          const all = await withTimeout(getAllBundles());
          if (all.length > 0) bundleToUpdate = all[0];
        }

        if (!bundleToUpdate) {
          return sendResponse({ success: false, error: "No active profile found. Open the extension to create one." });
        }

        // Invariant: Scrub text before persisting to local storage to prevent secret leakage
        const sanitizedContent = scrubText(message.text);

        // Create a new context field from the highlighted text
        const newField: ContextField = {
          id: crypto.randomUUID(),
          label: typeof message.label === "string" && message.label.trim() ? message.label.trim() : "Pinned Highlight",
          content: sanitizedContent,
          weight: 7,
          tags: Array.isArray(message.tags) ? message.tags : ["general"]
        };

        bundleToUpdate.fields.push(newField);
        bundleToUpdate.updatedAt = new Date().toISOString();

        await withTimeout(saveBundle(bundleToUpdate));
        sendResponse({ success: true, fieldId: newField.id });
      } catch (e) {
        const errorMsg = e instanceof Error ? e.message : String(e);
        sendResponse({ success: false, error: errorMsg });
      }
    })();
    return true; // Keep the message channel open for the async response
  
  // Handle Macro-Capture: When the user pastes distilled JSON into the popup UI
  } else if (message.action === "SAVE_JSON_FIELDS") {
    (async () => {
      try {
        if (!Array.isArray(message.fields)) {
          return sendResponse({ success: false, error: "Invalid payload: fields must be an array." });
        }

        // Target a specific bundle passed from the UI, or fallback to the active bundle
        const activeId = message.bundleId || await withTimeout(getActiveBundleId());
        if (!activeId) return sendResponse({ success: false, error: "No active bundle." });
        const bundle = await withTimeout(loadBundle(activeId));
        if (!bundle) return sendResponse({ success: false, error: "Bundle not found." });
        
        // Sanitize each incoming field
        const sanitizedFields: ContextField[] = message.fields.map((f: any, idx: number) => ({
          id: typeof f.id === "string" ? f.id : crypto.randomUUID(),
          label: typeof f.label === "string" && f.label.trim() ? f.label.trim() : `Distilled Field ${idx + 1}`,
          content: scrubText(typeof f.content === "string" ? f.content : String(f.content ?? "")),
          weight: typeof f.weight === "number" && !isNaN(f.weight) ? Math.min(10, Math.max(1, Math.round(f.weight))) : 5,
          tags: Array.isArray(f.tags) ? f.tags.filter((t: any) => typeof t === "string") : ["general"]
        }));

        bundle.fields = [...bundle.fields, ...sanitizedFields];
        bundle.updatedAt = new Date().toISOString();
        await withTimeout(saveBundle(bundle));
        sendResponse({ success: true, count: sanitizedFields.length });
      } catch (e) {
        const errorMsg = e instanceof Error ? e.message : String(e);
        sendResponse({ success: false, error: errorMsg });
      }
    })();
    return true; // Keep the message channel open for the async response
  }
});
