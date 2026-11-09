/**
 * @fileoverview Google Gemini DOM Bridge Adapter
 * Handles input element discovery in custom Web Components (`<rich-textarea>`),
 * synthetic event dispatching, and turn counting for Google Gemini (gemini.google.com).
 */

import type { ContextBridge } from "@contxtai/core";
import { injectTextUniversal, resolveTargetElement } from "./universalInjector";

/** Known Gemini input selectors across UI versions. */
const GEMINI_SELECTORS = [
  "rich-textarea div[contenteditable='true']",
  "rich-textarea p",
  "rich-textarea",
  "div[contenteditable='true']",
  "textarea"
];

/**
 * Platform bridge implementation for Google Gemini.
 */
export const geminiBridge: ContextBridge = {
  platform: "gemini",

  /**
   * Verifies if the active window location matches Gemini hostnames.
   */
  detect(): boolean {
    return window.location.hostname.includes("gemini.google.com");
  },

  /**
   * Locates Gemini's rich-textarea contenteditable child or paragraph.
   */
  getInjectionPoint(): Element | null {
    return resolveTargetElement(null, GEMINI_SELECTORS);
  },

  /**
   * Focuses and injects formatted context into Gemini's input element.
   *
   * @param context - Formatted Markdown prompt string.
   * @throws {Error} If Gemini's rich-textarea cannot be located in the DOM.
   */
  async inject(context: string): Promise<void> {
    const el = this.getInjectionPoint() as HTMLElement;
    const success = await injectTextUniversal(el, context, GEMINI_SELECTORS);
    if (!success) {
      throw new Error("ContxtAI: Failed to inject prompt into Gemini DOM.");
    }
  },

  /**
   * Indicates whether this bridge supports conversation turn extraction.
   */
  canReadConversation(): boolean {
    return false;
  },

  /**
   * Counts the number of message turns loaded in the Gemini thread DOM.
   */
  getChatLength(): number {
    const messages = document.querySelectorAll(
      'message-content, user-query, model-response, .conversation-container message'
    );
    return messages.length;
  }
};
