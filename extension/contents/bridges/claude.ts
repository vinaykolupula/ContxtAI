/**
 * @fileoverview Claude DOM Bridge Adapter
 * Handles input element discovery, ProseMirror event synthesis, and conversation
 * turn counting for Anthropic Claude (claude.ai).
 */

import type { ContextBridge } from "@contxtai/core";
import { injectTextUniversal, resolveTargetElement } from "./universalInjector";

/** Known Claude ProseMirror selectors across UI variations. */
const CLAUDE_SELECTORS = [
  "fieldset div.ProseMirror",
  "div[contenteditable='true'].ProseMirror",
  "div[contenteditable='true']",
  "div.ProseMirror"
];

/**
 * Platform bridge implementation for Anthropic Claude.
 */
export const claudeBridge: ContextBridge = {
  platform: "claude",

  /**
   * Verifies if the active window location matches Claude hostnames.
   */
  detect(): boolean {
    return window.location.hostname.includes("claude.ai");
  },

  /**
   * Locates the active ProseMirror editor element in the Claude DOM.
   */
  getInjectionPoint(): Element | null {
    return resolveTargetElement(null, CLAUDE_SELECTORS);
  },

  /**
   * Focuses and injects formatted context into Claude's ProseMirror input.
   *
   * @param context - Formatted XML prompt context string.
   * @throws {Error} If the ProseMirror container cannot be located.
   */
  async inject(context: string): Promise<void> {
    const el = this.getInjectionPoint() as HTMLElement;
    const success = await injectTextUniversal(el, context, CLAUDE_SELECTORS);
    if (!success) {
      throw new Error("ContxtAI: Failed to inject prompt into Claude DOM.");
    }
  },

  /**
   * Indicates whether this bridge supports conversation turn extraction.
   */
  canReadConversation(): boolean {
    return false;
  },

  /**
   * Counts the number of rendered message turns in the Claude thread DOM.
   */
  getChatLength(): number {
    const messages = document.querySelectorAll(
      '.font-claude-message, [data-test-render-count], [data-message-author-role], div[data-is-streaming]'
    );
    return messages.length;
  }
};
