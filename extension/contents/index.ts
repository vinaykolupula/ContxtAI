/**
 * @fileoverview Content Script & In-Page UI Controller
 * Injected into supported AI web platforms (ChatGPT, Claude, Gemini, Grok, DeepSeek).
 * Responsible for context injection dispatching, conversation turn length scraping,
 * and high-security text highlight micro-capture using a closed Shadow DOM.
 */

import type { PlasmoCSConfig } from "plasmo";
import { scrubAndReport } from "@contxtai/core";
import { chatgptBridge } from "./bridges/chatgpt";
import { claudeBridge } from "./bridges/claude";
import { geminiBridge } from "./bridges/gemini";
import { grokBridge } from "./bridges/grok";
import { deepseekBridge } from "./bridges/deepseek";

/**
 * Plasmo content script injection filter.
 * Restricts script execution strictly to verified AI web interfaces.
 */
export const config: PlasmoCSConfig = {
  matches: [
    "*://chatgpt.com/*",
    "*://*.chatgpt.com/*",
    "*://chat.openai.com/*",
    "*://claude.ai/*",
    "*://*.claude.ai/*",
    "*://gemini.google.com/*",
    "*://*.gemini.google.com/*",
    "*://grok.com/*",
    "*://*.grok.com/*",
    "*://x.ai/*",
    "*://*.x.ai/*",
    "*://chat.deepseek.com/*",
    "*://*.deepseek.com/*"
  ]
};

/** Registered platform bridge instances. */
const bridges = [chatgptBridge, claudeBridge, geminiBridge, grokBridge, deepseekBridge];

/**
 * Discovers the active platform bridge for the current web page.
 *
 * @returns The matching ContextBridge, or undefined if the domain is unsupported.
 * @internal
 */
function getActiveBridge() {
  return bridges.find(bridge => bridge.detect());
}

/**
 * Message listener receiving commands from the extension popup UI.
 * Handles `INJECT_CONTEXT` and `GET_CHAT_LENGTH` actions.
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "INJECT_CONTEXT") {
    const bridge = getActiveBridge();
    if (bridge) {
      bridge.inject(message.context)
        .then(() => sendResponse({ success: true }))
        .catch(err => sendResponse({ success: false, error: err?.message || String(err) }));
      return true; // Keep message channel open for async execution
    } else {
      sendResponse({ success: false, error: "No bridge found for this site." });
    }
  }

  if (message.action === "GET_CHAT_LENGTH") {
    const bridge = getActiveBridge();
    if (bridge && bridge.getChatLength) {
      try {
        sendResponse({ length: bridge.getChatLength() });
      } catch (e) {
        sendResponse({ length: 0 });
      }
    } else {
      sendResponse({ length: 0 });
    }
  }
});

/**
 * UI Manager for in-page micro-capture tooltips and security confirmation dialogs.
 *
 * ### Architectural Security Rationale:
 * 1. **Closed Shadow DOM (`mode: 'closed'`):**
 *    Injected into third-party web pages (e.g. `chatgpt.com`), where host scripts, analytics,
 *    and anti-bot trackers monitor the DOM. A closed shadow root completely conceals ContxtAI's
 *    DOM nodes, internal buttons, and rendered secret previews from host page scripts (`document.querySelector`).
 * 2. **CSS Isolation:**
 *    Guarantees zero style bleed in either direction; host CSS frameworks (Tailwind, Reset) cannot
 *    corrupt ContxtAI's typography, nor can ContxtAI's styles alter the host interface.
 */
class ContxtAIShadowUI {
  /** Singleton instance handle. */
  private static instance: ContxtAIShadowUI | null = null;
  /** Host div element mounted directly in the document body. */
  private host: HTMLElement;
  /** Closed shadow root isolating UI components from host script inspection. */
  private shadow: ShadowRoot;
  /** Reference to the currently rendered micro-capture tooltip button. */
  private tooltipEl: HTMLButtonElement | null = null;
  /** Reference to the currently rendered security alert modal overlay. */
  private modalEl: HTMLElement | null = null;

  /**
   * Initializes the container host element and closed shadow boundary.
   * @private
   */
  private constructor() {
    this.host = document.createElement("div");
    this.host.id = "contxtai-shadow-host";
    this.host.style.position = "absolute";
    this.host.style.top = "0";
    this.host.style.left = "0";
    this.host.style.width = "0";
    this.host.style.height = "0";
    this.host.style.overflow = "visible";
    this.host.style.zIndex = "2147483647"; // Maximum allowable browser z-index
    this.host.style.pointerEvents = "none";

    // Enforce closed Shadow DOM boundary to isolate CSS and prevent host page inspection
    this.shadow = this.host.attachShadow({ mode: "closed" });

    // Inject styles directly into the shadow root
    const style = document.createElement("style");
    style.textContent = `
      *, *::before, *::after {
        box-sizing: border-box;
      }
      .contxtai-tooltip-btn {
        pointer-events: auto;
        position: absolute;
        z-index: 2147483647;
        padding: 6px 12px;
        background-color: #3ecf8e;
        color: #1c1c1c;
        border: none;
        border-radius: 6px;
        font-size: 12px;
        font-weight: 600;
        cursor: pointer;
        box-shadow: 0 4px 14px rgba(0,0,0,0.3);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        transition: transform 0.12s ease, background-color 0.15s ease;
        user-select: none;
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .contxtai-tooltip-btn:hover {
        transform: scale(1.05);
        background-color: #46e39d;
      }
      .contxtai-modal-overlay {
        pointer-events: auto;
        position: fixed;
        top: 0;
        left: 0;
        width: 100vw;
        height: 100vh;
        background-color: rgba(0, 0, 0, 0.7);
        backdrop-filter: blur(4px);
        display: flex;
        align-items: center;
        justify-content: center;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        z-index: 2147483647;
      }
      .contxtai-modal-card {
        background-color: #1c1c1c;
        border: 1px solid #333333;
        border-radius: 12px;
        padding: 24px;
        width: 420px;
        max-width: 90vw;
        box-shadow: 0 20px 40px rgba(0,0,0,0.6);
        color: #ededed;
      }
      .contxtai-modal-title {
        margin: 0;
        font-size: 17px;
        font-weight: 600;
        color: #f8f8f8;
      }
      .contxtai-modal-body {
        margin: 12px 0 16px 0;
        font-size: 13.5px;
        color: #a1a1aa;
        line-height: 1.5;
      }
      .contxtai-alert-box {
        background-color: #262626;
        border: 1px solid #3a3a3a;
        border-radius: 8px;
        padding: 12px;
        margin-bottom: 20px;
      }
      .contxtai-alert-title {
        font-weight: 600;
        font-size: 12.5px;
        color: #fbbf24;
        margin-bottom: 6px;
      }
      .contxtai-alert-list {
        margin: 0;
        padding-left: 20px;
        font-size: 12.5px;
        color: #fcd34d;
      }
      .contxtai-btn-group {
        display: flex;
        justify-content: flex-end;
        gap: 10px;
      }
      .contxtai-btn-mask {
        padding: 8px 18px;
        background-color: #3ecf8e;
        color: #1c1c1c;
        border: none;
        border-radius: 6px;
        font-size: 13px;
        font-weight: 600;
        cursor: pointer;
        transition: transform 0.1s ease;
      }
      .contxtai-btn-mask:hover {
        transform: scale(1.03);
      }
      .contxtai-btn-cancel {
        padding: 8px 14px;
        background-color: transparent;
        color: #a1a1aa;
        border: 1px solid #333333;
        border-radius: 6px;
        font-size: 13px;
        cursor: pointer;
      }
      .contxtai-btn-cancel:hover {
        background-color: #2a2a2a;
        color: #ededed;
      }
    `;
    this.shadow.appendChild(style);

    const mount = document.body || document.documentElement;
    mount.appendChild(this.host);
  }

  /**
   * Returns the active singleton instance of ContxtAIShadowUI, recreating it
   * if the host was disconnected from the DOM by a client SPA transition.
   */
  public static get(): ContxtAIShadowUI {
    if (!ContxtAIShadowUI.instance || !document.contains(ContxtAIShadowUI.instance.host)) {
      ContxtAIShadowUI.instance = new ContxtAIShadowUI();
    }
    return ContxtAIShadowUI.instance;
  }

  /** Removes the floating selection tooltip from the shadow DOM. */
  public removeTooltip(): void {
    if (this.tooltipEl) {
      this.tooltipEl.remove();
      this.tooltipEl = null;
    }
  }

  /** Removes the modal overlay from the shadow DOM. */
  public removeModal(): void {
    if (this.modalEl) {
      this.modalEl.remove();
      this.modalEl = null;
    }
  }

  /**
   * Displays the floating "Save to ContxtAI" tooltip at absolute page coordinates.
   *
   * @param text - Highlighted text content.
   * @param x - Horizontal page pixel coordinate.
   * @param y - Vertical page pixel coordinate.
   */
  public showTooltip(text: string, x: number, y: number): void {
    this.removeTooltip();

    const btn = document.createElement("button");
    btn.className = "contxtai-tooltip-btn";
    btn.innerText = "Save to ContxtAI";
    btn.style.left = `${Math.max(10, x)}px`;
    btn.style.top = `${Math.max(10, y - 40)}px`;

    btn.onmousedown = (e) => {
      e.preventDefault();
      e.stopPropagation();

      const scrubResult = scrubAndReport(text);

      if (scrubResult.detections.length > 0) {
        // High-Risk: Detected secrets! Show interactive choice modal before saving
        this.showSecurityChoiceModal(scrubResult.detections, () => {
          // User chose "Mask & Save"
          this.executeSave(btn, scrubResult.scrubbedText);
        }, () => {
          // User chose "Cancel"
          this.removeTooltip();
        });
      } else {
        // Safe: Direct save
        this.executeSave(btn, text);
      }
    };

    this.shadow.appendChild(btn);
    this.tooltipEl = btn;
  }

  /**
   * Dispatches the micro-capture payload to the background service worker
   * and renders real-time state feedback (Saving -> Saved / Failed).
   *
   * @param btn - The tooltip button element to visually update.
   * @param content - Sanitized text content to store.
   * @private
   */
  private executeSave(btn: HTMLButtonElement, content: string): void {
    btn.innerText = "Saving...";
    btn.style.backgroundColor = "#fbbf24";
    btn.style.color = "#1c1c1c";

    chrome.runtime.sendMessage({ action: "SAVE_FIELD", text: content }, (res) => {
      if (chrome.runtime.lastError || (res && !res.success)) {
        btn.innerText = "Failed";
        btn.style.backgroundColor = "#ff4d4f";
        btn.style.color = "#ffffff";
        console.error("ContxtAI Save Error:", chrome.runtime.lastError || res?.error);
      } else {
        btn.innerText = "Saved!";
        btn.style.backgroundColor = "#24b47e";
        btn.style.color = "#ffffff";
      }
      setTimeout(() => this.removeTooltip(), 1500);
    });
  }

  /**
   * Renders the interactive security warning modal when sensitive credentials are detected.
   *
   * @param detections - Formatted list of detected secret types (e.g. ["1x OPENAI_KEY"]).
   * @param onMaskAndSave - Callback executed when the user confirms masking and saving.
   * @param onCancel - Callback executed when the user dismisses the dialog.
   */
  public showSecurityChoiceModal(
    detections: string[], 
    onMaskAndSave: () => void, 
    onCancel: () => void
  ): void {
    this.removeModal();

    const overlay = document.createElement("div");
    overlay.className = "contxtai-modal-overlay";

    const card = document.createElement("div");
    card.className = "contxtai-modal-card";

    card.innerHTML = `
      <div style="display:flex; align-items:center; gap:10px; margin-bottom:12px;">
        <span style="font-size:22px;">⚠️</span>
        <h2 class="contxtai-modal-title">ContxtAI Privacy Guard</h2>
      </div>
      <p class="contxtai-modal-body">
        The highlighted text contains sensitive credentials. To protect your security, ContxtAI can mask these before saving to your profile.
      </p>
      <div class="contxtai-alert-box">
        <div class="contxtai-alert-title">Issues Detected:</div>
        <ul class="contxtai-alert-list">
          ${detections.map(d => `<li>${d}</li>`).join("")}
        </ul>
      </div>
      <div class="contxtai-btn-group">
        <button class="contxtai-btn-cancel" id="btn-cancel">Cancel</button>
        <button class="contxtai-btn-mask" id="btn-mask">Mask & Save</button>
      </div>
    `;

    const cancelBtn = card.querySelector("#btn-cancel") as HTMLButtonElement;
    const maskBtn = card.querySelector("#btn-mask") as HTMLButtonElement;

    cancelBtn.onclick = (e) => {
      e.stopPropagation();
      this.removeModal();
      onCancel();
    };

    overlay.onclick = (e) => {
      if (e.target === overlay) {
        e.stopPropagation();
        this.removeModal();
        onCancel();
      }
    };

    maskBtn.onclick = (e) => {
      e.stopPropagation();
      this.removeModal();
      onMaskAndSave();
    };

    overlay.appendChild(card);
    this.shadow.appendChild(overlay);
    this.modalEl = overlay;
  }
}

// Global text selection listener for in-page micro-capture
document.addEventListener("mouseup", (e) => {
  // Only trigger on supported AI platforms
  if (!getActiveBridge()) return;

  // Ignore selections inside ContxtAI's own Shadow DOM UI
  const host = document.getElementById("contxtai-shadow-host");
  if (host && (e.target === host || host.contains(e.target as Node))) return;

  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) {
    ContxtAIShadowUI.get().removeTooltip();
    return;
  }

  const text = selection.toString().trim();

  // Require at least 10 characters to prevent accidental tooltip flicker on small clicks
  if (text && text.length > 10) {
    try {
      const range = selection.getRangeAt(0);
      const rect = range.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        ContxtAIShadowUI.get().showTooltip(
          text,
          rect.left + window.scrollX + (rect.width / 2) - 60,
          rect.top + window.scrollY
        );
      }
    } catch (err) {
      // Ignore transient selection error during active user dragging
    }
  } else {
    ContxtAIShadowUI.get().removeTooltip();
  }
});

// Dismiss floating tooltip when clicking outside on the host page
document.addEventListener("mousedown", (e) => {
  const host = document.getElementById("contxtai-shadow-host");
  if (host && !host.contains(e.target as Node)) {
    ContxtAIShadowUI.get().removeTooltip();
  }
});
