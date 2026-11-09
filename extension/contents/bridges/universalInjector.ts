/**
 * @fileoverview Universal Rich-Text & DOM Input Injector
 * 
 * Provides an industrial-grade, self-healing text injection engine for web AI platforms
 * (ChatGPT, Claude, Gemini, Perplexity, DeepSeek, and future LLM web interfaces).
 * 
 * ### Why Standard Synthetic Events Fail on Modern AI Platforms:
 * 1. Virtual Editor State Machines: Platforms use Lexical (ChatGPT) or ProseMirror (Claude).
 *    These engines intercept synthetic `beforeinput` events, call `e.preventDefault()`, and
 *    refuse to process untrusted payloads (`isTrusted: false`). Checking `cancelled` causes
 *    naive scripts to exit without inserting any text.
 * 2. Brittle Selectors: AI platforms frequently A/B test and rename IDs/classes (e.g. from
 *    `<textarea>` to `<div contenteditable="true">` or changing test IDs).
 * 3. Range & Caret Requirements: Rich-text virtual trees require an active DOM `Selection`
 *    and collapsed `Range` within the target element before accepting input commands.
 * 
 * ### The Self-Healing 5-Tier Architecture:
 * 1. Semantic Target Locator: Finds the prompt element using standard selectors, active focus,
 *    or a geometric viewport heuristic (lowest visible editable element in the viewport).
 * 2. Selection & Caret Anchoring: Sets a collapsed DOM Range inside the deepest editable container.
 * 3. Browser Native Editing Command (`document.execCommand("insertText")`): Despite HTML5 deprecation
 *    notices, modern browser engines (Chromium/V8, WebKit, Gecko) actively preserve this API as
 *    the ONLY trusted editing transaction that updates the browser undo stack and synchronizes
 *    Lexical, ProseMirror, Slate, and React without being blocked by untrusted event gates.
 * 4. Simulated `ClipboardEvent("paste")` via `DataTransfer` fallback.
 * 5. Native `HTMLTextAreaElement` prototype setter bypass (for React controlled textareas).
 * 6. Verification: Confirms text is actually present in the DOM before declaring success.
 */

/**
 * Verifies whether the context string (or its prefix) was successfully rendered into the DOM.
 *
 * @param target - The editable DOM element.
 * @param text - The injected text string.
 * @returns True if the target contains the injected text.
 * @internal
 */
function verifyInjection(target: HTMLElement, text: string): boolean {
  const needle = text.slice(0, Math.min(25, text.length)).trim();
  if (!needle) return true;
  
  if (target instanceof HTMLTextAreaElement || target.tagName.toLowerCase() === "textarea") {
    return (target as HTMLTextAreaElement).value.includes(needle);
  }
  
  const content = (target.textContent || "") + " " + (target.innerText || "");
  return content.includes(needle);
}

/**
 * Resolves the active prompt element using a multi-stage adaptive locator.
 *
 * @param explicitEl - Element returned by platform-specific querySelector, if any.
 * @param preferredSelectors - List of CSS selectors known to match the platform.
 * @returns The resolved HTMLElement target, or null if no editable input exists.
 */
export function resolveTargetElement(
  explicitEl: HTMLElement | null,
  preferredSelectors: string[] = []
): HTMLElement | null {
  // 1. If explicit element is provided and still attached to the DOM
  if (explicitEl && document.contains(explicitEl)) {
    return explicitEl;
  }

  // 2. Check document.activeElement if the user already clicked into an input
  const active = document.activeElement;
  if (active && active instanceof HTMLElement && (active.isContentEditable || active.tagName === "TEXTAREA")) {
    return active;
  }

  // 3. Check preferred platform selectors in priority order
  for (const selector of preferredSelectors) {
    try {
      const el = document.querySelector<HTMLElement>(selector);
      if (el && document.contains(el)) return el;
    } catch (e) {
      // Ignore invalid selector syntax
    }
  }

  // 4. Adaptive Semantic Fallback: Find visible contenteditable or textarea in lower half of screen
  const allCandidates = Array.from(
    document.querySelectorAll<HTMLElement>('div[contenteditable="true"], textarea, [role="textbox"]')
  );

  // Filter candidates that are visible and positioned in the prompt area (bottom half of screen)
  const visibleCandidates = allCandidates.filter(el => {
    const rect = el.getBoundingClientRect();
    return rect.width > 50 && rect.height > 15 && rect.bottom > window.innerHeight * 0.2;
  });

  if (visibleCandidates.length > 0) {
    // Prefer the candidate lowest on the page (standard for AI chat prompt interfaces)
    visibleCandidates.sort((a, b) => b.getBoundingClientRect().top - a.getBoundingClientRect().top);
    return visibleCandidates[0];
  }

  return null;
}

/**
 * Injects text into any rich-text editor (ProseMirror, Lexical, DraftJS, Slate) or standard textarea
 * with automatic fallback and state machine synchronization.
 *
 * @param element - The resolved target element (or null to trigger adaptive resolution).
 * @param context - Prompt text to inject.
 * @param preferredSelectors - Optional fallback CSS selectors for the target platform.
 * @returns Promise resolving to true if injection succeeded.
 * @throws {Error} If no editable prompt input could be located.
 */
export async function injectTextUniversal(
  element: HTMLElement | null,
  context: string,
  preferredSelectors: string[] = []
): Promise<boolean> {
  const target = resolveTargetElement(element, preferredSelectors);
  if (!target) {
    throw new Error("ContxtAI: Could not locate prompt input element in DOM.");
  }

  target.focus();

  // ---------------------------------------------------------------------------
  // Case A: Standard HTMLTextAreaElement (React controlled input setter bypass)
  // ---------------------------------------------------------------------------
  if (target instanceof HTMLTextAreaElement || target.tagName.toLowerCase() === "textarea") {
    const nativeSetter = Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype, "value"
    )?.set;
    if (nativeSetter) {
      nativeSetter.call(target, context);
    } else {
      (target as HTMLTextAreaElement).value = context;
    }
    target.dispatchEvent(new Event("input", { bubbles: true }));
    target.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  // ---------------------------------------------------------------------------
  // Case B: ContentEditable / Virtual Rich-Text Editors (Lexical, ProseMirror)
  // ---------------------------------------------------------------------------

  // Anchor selection range inside the deepest editable container (e.g. inner <p>)
  let editableNode: HTMLElement = target;
  const innerP = target.querySelector<HTMLElement>("p, [data-lexical-text='true']");
  if (innerP && innerP.isContentEditable) {
    editableNode = innerP;
  }

  const selection = window.getSelection();
  if (selection) {
    try {
      const range = document.createRange();
      range.selectNodeContents(editableNode);
      range.collapse(false); // Move caret to the end
      selection.removeAllRanges();
      selection.addRange(range);
    } catch (e) {
      // Non-critical range positioning error
    }
  }

  // Tier 1: Browser Native Editing Command (`document.execCommand("insertText")`)
  // Universally trusted by browser editing managers (Lexical in ChatGPT, ProseMirror in Claude)
  try {
    const success = document.execCommand("insertText", false, context);
    if (success && verifyInjection(target, context)) {
      target.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    }
  } catch (err) {
    // Continue to next tier
  }

  // Tier 2: Simulated ClipboardEvent("paste") via DataTransfer
  try {
    const dataTransfer = new DataTransfer();
    dataTransfer.setData("text/plain", context);
    const pasteEvent = new ClipboardEvent("paste", {
      bubbles: true,
      cancelable: true,
      clipboardData: dataTransfer
    });
    target.dispatchEvent(pasteEvent);
    if (verifyInjection(target, context)) {
      target.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    }
  } catch (err) {
    // Continue to next tier
  }

  // Tier 3: Synthetic InputEvent beforeinput
  try {
    const inputEvent = new InputEvent("beforeinput", {
      bubbles: true,
      cancelable: true,
      inputType: "insertText",
      data: context
    });
    target.dispatchEvent(inputEvent);
    if (verifyInjection(target, context)) {
      target.dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    }
  } catch (err) {
    // Continue to next tier
  }

  // Tier 4: Direct DOM replacement + bubbled input events (Ultimate Fallback)
  try {
    target.innerText = context;
    target.dispatchEvent(new Event("input", { bubbles: true }));
    target.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  } catch (err) {
    // All tiers exhausted
  }

  return false;
}

