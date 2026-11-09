/**
 * @fileoverview xAI Grok DOM Bridge Adapter
 * Handles input element discovery, universal synthetic injection, and conversation
 * turn counting for xAI Grok (grok.com / x.ai).
 */

import type { ContextBridge } from "@contxtai/core";
import { injectTextUniversal, resolveTargetElement } from "./universalInjector";

/** Known Grok prompt selectors across UI versions. */
const GROK_SELECTORS = [
  "textarea[placeholder*='Ask']",
  "textarea[placeholder*='Grok']",
  "div[contenteditable='true']",
  "textarea",
  "[role='textbox']"
];

/**
 * Platform bridge implementation for xAI Grok.
 */
export const grokBridge: ContextBridge = {
  platform: "grok",

  /**
   * Verifies if the active window location matches Grok or xAI hostnames.
   */
  detect(): boolean {
    const host = window.location.hostname;
    return host.includes("grok.com") || host.includes("x.ai");
  },

  /**
   * Resolves the active Grok prompt input element using preferred selectors or semantic fallbacks.
   */
  getInjectionPoint(): Element | null {
    return resolveTargetElement(null, GROK_SELECTORS);
  },

  /**
   * Focuses and injects formatted context into Grok's input element.
   *
   * @param context - Formatted prompt string.
   * @throws {Error} If Grok's prompt input cannot be located or verified.
   */
  async inject(context: string): Promise<void> {
    const el = this.getInjectionPoint() as HTMLElement;
    const success = await injectTextUniversal(el, context, GROK_SELECTORS);
    if (!success) {
      throw new Error("ContxtAI: Failed to inject prompt into Grok DOM.");
    }
  },

  /**
   * Indicates whether this bridge supports conversation turn extraction.
   */
  canReadConversation(): boolean {
    return false;
  },

  /**
   * Counts the number of message turns loaded in the Grok thread DOM.
   */
  getChatLength(): number {
    const messages = document.querySelectorAll(
      '[data-testid*="message"], .message-row, div[class*="message-bubble"], .chat-message'
    );
    return messages.length;
  }
};

