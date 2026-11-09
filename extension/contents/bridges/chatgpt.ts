/**
 * @fileoverview ChatGPT DOM Bridge Adapter
 * Handles input element detection, Lexical/ProseMirror synthetic text injection,
 * and conversation turn scraping for OpenAI ChatGPT (chatgpt.com / chat.openai.com).
 */

import type { ContextBridge } from "@contxtai/core";
import { injectTextUniversal, resolveTargetElement } from "./universalInjector";

/** Known ChatGPT input selectors across legacy and modern versions. */
const CHATGPT_SELECTORS = [
  "#prompt-textarea",
  "div#prompt-textarea",
  "div[contenteditable='true'][data-placeholder]",
  "div[contenteditable='true'][tabindex='0']",
  "div[contenteditable='true']",
  "textarea[data-id='root']",
  "form textarea"
];

/**
 * Platform bridge implementation for OpenAI ChatGPT.
 */
export const chatgptBridge: ContextBridge = {
  platform: "chatgpt",

  /**
   * Verifies if the active window location matches ChatGPT hostnames.
   */
  detect(): boolean {
    const host = window.location.hostname;
    return host.includes("chatgpt.com") || host.includes("openai.com");
  },

  /**
   * Resolves the active prompt input element using preferred selectors or semantic fallbacks.
   */
  getInjectionPoint(): Element | null {
    return resolveTargetElement(null, CHATGPT_SELECTORS);
  },

  /**
   * Focuses and injects formatted context into the ChatGPT input element using the universal engine.
   *
   * @param context - The formatted prompt text to inject.
   * @throws {Error} If the prompt input cannot be located or verified.
   */
  async inject(context: string): Promise<void> {
    const el = this.getInjectionPoint() as HTMLElement;
    const success = await injectTextUniversal(el, context, CHATGPT_SELECTORS);
    if (!success) {
      throw new Error("ContxtAI: Failed to inject prompt into ChatGPT DOM.");
    }
  },

  /**
   * Indicates whether this bridge supports conversation turn extraction.
   */
  canReadConversation(): boolean {
    return false;
  },

  /**
   * Counts the number of conversation turns currently loaded in the thread DOM.
   * Supports both legacy and modern conversation turn test-id attributes.
   */
  getChatLength(): number {
    const messages = document.querySelectorAll(
      '[data-message-author-role], article[data-testid^="conversation-turn-"], [data-testid^="chat-message-"]'
    );
    return messages.length;
  }
};
