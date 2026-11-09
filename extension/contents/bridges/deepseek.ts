/**
 * @fileoverview DeepSeek Chat DOM Bridge Adapter
 * Handles input element discovery, universal synthetic injection, and conversation
 * turn counting for DeepSeek Chat (chat.deepseek.com).
 */

import type { ContextBridge } from "@contxtai/core";
import { injectTextUniversal, resolveTargetElement } from "./universalInjector";

/** Known DeepSeek input selectors across UI versions. */
const DEEPSEEK_SELECTORS = [
  "textarea#chat-input",
  "textarea[placeholder*='DeepSeek']",
  "textarea[placeholder*='Send']",
  "div[contenteditable='true']",
  "textarea",
  "[role='textbox']"
];

/**
 * Platform bridge implementation for DeepSeek Chat.
 */
export const deepseekBridge: ContextBridge = {
  platform: "deepseek",

  /**
   * Verifies if the active window location matches DeepSeek hostnames.
   */
  detect(): boolean {
    return window.location.hostname.includes("deepseek.com");
  },

  /**
   * Locates the active DeepSeek prompt input element.
   */
  getInjectionPoint(): Element | null {
    return resolveTargetElement(null, DEEPSEEK_SELECTORS);
  },

  /**
   * Focuses and injects formatted context into DeepSeek's input element.
   *
   * @param context - Formatted prompt string.
   * @throws {Error} If DeepSeek's prompt input cannot be located or verified.
   */
  async inject(context: string): Promise<void> {
    const el = this.getInjectionPoint() as HTMLElement;
    const success = await injectTextUniversal(el, context, DEEPSEEK_SELECTORS);
    if (!success) {
      throw new Error("ContxtAI: Failed to inject prompt into DeepSeek DOM.");
    }
  },

  /**
   * Indicates whether this bridge supports conversation turn extraction.
   */
  canReadConversation(): boolean {
    return false;
  },

  /**
   * Counts the number of message bubbles in the DeepSeek thread DOM.
   */
  getChatLength(): number {
    const messages = document.querySelectorAll(
      '.chat-message, div[class*="message"], .ds-markdown, [data-testid*="message"]'
    );
    return messages.length;
  }
};

