/**
 * @fileoverview Browser Action Popup Interface
 * Provides the user with a real-time dashboard for selecting context profiles,
 * monitoring token utilization (Context Thermometer), auditing security/privacy detections,
 * managing Context Fade warnings, and triggering instant context injection or distillation.
 */

import React, { useEffect, useState } from "react";
import {
  getAllBundles, loadBundle, saveBundle, composeContext, getTemplate, createBundle, getActiveBundleId, setActiveBundleId, PLATFORM_CONFIGS, scrubText, scrubAndReport
} from "@contxtai/core";
import type { ContextBundle } from "@contxtai/core";
import iconUrl from "data-base64:~assets/icon.png";

/**
 * React Error Boundary safeguarding the extension popup against uncaught runtime exceptions.
 * Renders an inline dark-themed fallback card with retry capabilities rather than an empty window.
 */
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { hasError: boolean; error: Error | null }> {
  constructor(props: any) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: any) {
    console.error("ContxtAI Popup Error Boundary caught exception:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ width: "360px", minHeight: "200px", padding: "24px", backgroundColor: "#1c1c1c", color: "#ededed", fontFamily: "-apple-system, sans-serif" }}>
          <h2 style={{ fontSize: "16px", color: "#ff4d4f", marginTop: 0 }}>Something went wrong</h2>
          <p style={{ fontSize: "12px", color: "#a1a1aa", lineHeight: "1.5" }}>{this.state.error?.message || "An unexpected error occurred in ContxtAI."}</p>
          <button
            onClick={() => this.setState({ hasError: false, error: null })}
            style={{ padding: "8px 16px", backgroundColor: "#3ecf8e", color: "#1c1c1c", border: "none", borderRadius: "6px", cursor: "pointer", fontWeight: 600, fontSize: "12px" }}
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Root Popup export wrapped with the defensive Error Boundary.
 */
export default function Popup() {
  return (
    <ErrorBoundary>
      <PopupContent />
    </ErrorBoundary>
  );
}

/**
 * Primary interactive view controller for the ContxtAI extension popup.
 */
function PopupContent() {
  // ---------------------------------------------------------------------------
  // Profile & Bundle State
  // ---------------------------------------------------------------------------
  /** All saved context profiles available in the user's IndexedDB. */
  const [bundles, setBundles] = useState<ContextBundle[]>([]);
  /** UUID of the currently selected active bundle profile. */
  const [activeBundleId, setLocalActiveBundleId] = useState<string | null>(null);
  /** Feedback state indicating whether injection or clipboard copy succeeded. */
  const [copied, setCopied] = useState(false);

  // ---------------------------------------------------------------------------
  // Active Tab & Platform Detection State
  // ---------------------------------------------------------------------------
  /** Detected AI platform host in the current browser tab ("chatgpt" | "claude" | "gemini" | "grok" | "deepseek" | null). */
  const [detectedPlatform, setDetectedPlatform] = useState<string | null>(null);
  /** Number of user/assistant message turns scraped from the active conversation DOM. */
  const [chatLength, setChatLength] = useState<number>(0);

  // ---------------------------------------------------------------------------
  // Security & Token Utilization State
  // ---------------------------------------------------------------------------
  /** List of detected sensitive secret occurrences (e.g. ["1x OPENAI_KEY"]) in the active profile. */
  const [securityAlerts, setSecurityAlerts] = useState<string[]>([]);
  /**
   * Real-time metrics for the Context Thermometer bar:
   * - estimatedTokens: Aggregate token count of composed context.
   * - maxTokens: Platform default token budget ceiling.
   * - fieldsCount: Number of fields included after knapsack pruning.
   * - totalFields: Total number of fields defined in the bundle.
   */
  const [tokenStats, setTokenStats] = useState<{ estimatedTokens: number, maxTokens: number, fieldsCount: number, totalFields: number } | null>(null);

  // ---------------------------------------------------------------------------
  // Macro-Capture & Distillation State
  // ---------------------------------------------------------------------------
  /** Loading indicator when the distillation prompt is actively being injected. */
  const [distilling, setDistilling] = useState(false);
  /** Raw JSON text string entered or pasted into the import panel. */
  const [importJson, setImportJson] = useState("");
  /** Toggle controlling visibility of the inline JSON import/review modal. */
  const [showImport, setShowImport] = useState(() => localStorage.getItem("contxtai_showImport") === "true");
  /** Target destination when importing distilled JSON: merge into active profile or create a new profile. */
  const [importTarget, setImportTarget] = useState<"existing" | "new">("existing");
  /** Profile title when `importTarget` is set to "new". */
  const [newProfileName, setNewProfileName] = useState("");

  // ---------------------------------------------------------------------------
  // DOM & Connection Resiliency State
  // ---------------------------------------------------------------------------
  /** Whether the popup content overflows the visible viewport, prompting the floating scroll button. */
  const [canScroll, setCanScroll] = useState(false);
  /** Flag shown when content script connection is severed (e.g. extension updated while tab was open). */
  const [needsReload, setNeedsReload] = useState(false);

  // Load typography and inspect active tab environment on mount
  useEffect(() => {
    const link = document.createElement("link");
    link.href = "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&display=swap";
    link.rel = "stylesheet";
    document.head.appendChild(link);

    // Detect active platform from the current browser tab URL
    if (chrome && chrome.tabs) {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        const url = tabs[0]?.url;
        if (url) {
          try {
            const hostname = new URL(url).hostname;
            if (hostname.includes("claude.ai")) setDetectedPlatform("claude");
            else if (hostname.includes("gemini.google.com")) setDetectedPlatform("gemini");
            else if (hostname.includes("chatgpt.com") || hostname.includes("openai.com")) setDetectedPlatform("chatgpt");
            else if (hostname.includes("grok.com") || hostname.includes("x.ai")) setDetectedPlatform("grok");
            else if (hostname.includes("deepseek.com")) setDetectedPlatform("deepseek");
            else setDetectedPlatform(null);
          } catch (e) { }

          // Query content script for thread message count (used for Context Fade detection)
          if (tabs[0]?.id) {
            chrome.tabs.sendMessage(tabs[0].id, { action: "GET_CHAT_LENGTH" }, (res) => {
              if (chrome.runtime.lastError) return;
              if (res && res.length !== undefined) {
                setChatLength(res.length);
              }
            });
          }
        }
      });
    }

    // Load active bundle pointer and all bundles; initialize starter profile if database is fresh
    async function loadData() {
      try {
        const activeId = await getActiveBundleId();
        if (activeId) setLocalActiveBundleId(activeId);

        let all = await getAllBundles();
        if (all.length === 0) {
          const starterBundle = await createBundle({
            name: "My Personal Profile", 
            description: "A default context profile for everyday tasks.",
            identity: { name: "Your Name", role: "Professional" },
            fields: [
              { id: "1", label: "Writing Tone", content: "I prefer clear, concise, and professional language without overly complex jargon.", weight: 10, tags: ["writing", "general"] },
              { id: "2", label: "Formatting", content: "Please use bullet points when listing multiple items to make it easy to read.", weight: 8, tags: ["formatting", "general"] }
            ]
          });
          all = [starterBundle];
        }
        setBundles(all);
      } catch (err) { console.error("Error loading profile bundles", err); }
    }
    loadData();
  }, []);

  // Synchronize inline import modal visibility with local storage for persistence across popup re-opens
  useEffect(() => {
    if (showImport) {
      localStorage.setItem("contxtai_showImport", "true");
    } else {
      localStorage.removeItem("contxtai_showImport");
    }
  }, [showImport]);

  // Proactively compose context to calculate token stats for the Context Thermometer
  useEffect(() => {
    async function calculateStats() {
      if (!activeBundleId) {
        setTokenStats(null);
        return;
      }
      try {
        const bundle = await loadBundle(activeBundleId);
        const targetPlatform = (detectedPlatform || "chatgpt") as any;
        const config = PLATFORM_CONFIGS[targetPlatform];
        if (!config) return;
        
        const composed = await composeContext(activeBundleId, {
          platform: targetPlatform,
          tokenBudget: config.defaultBudget,
          activeTags: config.activeTags
        });
        
        setTokenStats({
          estimatedTokens: composed.estimatedTokens,
          maxTokens: config.defaultBudget,
          fieldsCount: composed.fields.length,
          totalFields: bundle.fields.length
        });
      } catch (err) {
        console.error("Token calculation failed", err);
      }
    }
    calculateStats();
  }, [activeBundleId, detectedPlatform, bundles]);

  // Monitor the popup DOM to show a floating scroll indicator if content overflows (debounced 100ms)
  useEffect(() => {
    let timeoutId: any = null;
    const checkScroll = () => {
      if (timeoutId) return;
      timeoutId = setTimeout(() => {
        timeoutId = null;
        const isScrollable = document.documentElement.scrollHeight > document.documentElement.clientHeight;
        const isScrolledToBottom = Math.ceil(document.documentElement.scrollTop + document.documentElement.clientHeight) >= document.documentElement.scrollHeight - 5;
        setCanScroll(isScrollable && !isScrolledToBottom);
      }, 100);
    };

    checkScroll();
    window.addEventListener("scroll", checkScroll, { passive: true });
    window.addEventListener("resize", checkScroll, { passive: true });

    const observer = new MutationObserver(checkScroll);
    observer.observe(document.body, { childList: true, subtree: true });

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      window.removeEventListener("scroll", checkScroll);
      window.removeEventListener("resize", checkScroll);
      observer.disconnect();
    };
  }, []);

  // Proactively scan the active bundle for sensitive secrets so privacy alerts update dynamically
  useEffect(() => {
    async function scanActiveBundle() {
      if (!activeBundleId) {
        setSecurityAlerts([]);
        return;
      }
      try {
        const bundle = await loadBundle(activeBundleId);
        const allText = bundle.fields.map(f => f.content).join("\n") + "\n" + JSON.stringify(bundle.identity || {});
        const scrubResult = scrubAndReport(allText);
        setSecurityAlerts(scrubResult.detections);
      } catch (err) {
        console.error("Proactive scan failed", err);
      }
    }
    scanActiveBundle();
  }, [activeBundleId]);

  /**
   * Updates the active bundle selection and synchronizes settings in IndexedDB.
   */
  const handleSelect = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const id = e.target.value;
    setLocalActiveBundleId(id);
    await setActiveBundleId(id);
  };

  /**
   * Composes, sanitizes, copies to clipboard, and attempts synthetic in-page injection
   * of the active bundle into the current AI chat window.
   */
  const handleActivate = async () => {
    if (!activeBundleId) return;
    try {
      const targetPlatform = (detectedPlatform || "chatgpt") as any;
      const config = PLATFORM_CONFIGS[targetPlatform];
      const composed = await composeContext(activeBundleId, {
        platform: targetPlatform,
        tokenBudget: config.defaultBudget,
        activeTags: config.activeTags
      });
      const template = getTemplate(targetPlatform);
      if (!template) throw new Error("Template not found");
      let formatted = template.format(composed);

      // Invariant: Scrub text before data leaves extension boundary
      const scrubResult = scrubAndReport(formatted);
      formatted = scrubResult.scrubbedText;
      
      if (scrubResult.detections.length > 0) {
        setSecurityAlerts(scrubResult.detections);
      }

      if (!formatted.trim()) {
        alert(`This profile is completely empty for ${targetPlatform}!\n\nThis happens if you haven't added any fields yet, or if none of your fields have tags that match this specific AI platform (e.g., trying to inject 'coding' tags into an AI configured only for 'research').\n\nCheck the Manage Context Bundles page to add tags!`);
        return;
      }

      // Copy to clipboard as baseline fallback
      await navigator.clipboard.writeText(formatted);

      // Auto-inject if on a known platform
      if (detectedPlatform && chrome && chrome.tabs) {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          if (tabs[0]?.id) {
            chrome.tabs.sendMessage(tabs[0].id, { action: "INJECT_CONTEXT", context: formatted }, (res) => {
              if (chrome.runtime.lastError) {
                setNeedsReload(true);
              } else if (res && !res.success) {
                console.warn("ContxtAI injection notice:", res.error);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              } else {
                setNeedsReload(false);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }
            });
          }
        });
      } else {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch (err) { console.error("Failed to copy", err); }
  };

  /**
   * Injects a specific domain tag subset to combat LLM Context Fade in long chats.
   *
   * @param tag - Tag name to filter and inject (e.g. "coding", "writing").
   */
  const handleInjectTag = async (tag: string) => {
    if (!activeBundleId) return;
    try {
      const targetPlatform = (detectedPlatform || "chatgpt") as any;
      const config = PLATFORM_CONFIGS[targetPlatform];
      const composed = await composeContext(activeBundleId, {
        platform: targetPlatform,
        tokenBudget: config.defaultBudget,
        activeTags: [tag] // Only inject fields matching this specific tag
      });
      const template = getTemplate(targetPlatform);
      if (!template) throw new Error("Template not found");
      let formatted = template.format(composed);

      const scrubResult = scrubAndReport(formatted);
      formatted = scrubResult.scrubbedText;

      if (!formatted.trim()) {
         alert(`No fields found with the tag '${tag}' to inject.`);
         return;
      }

      if (detectedPlatform && chrome && chrome.tabs) {
        chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
          if (tabs[0]?.id) {
            chrome.tabs.sendMessage(tabs[0].id, { action: "INJECT_CONTEXT", context: formatted }, (res) => {
              if (chrome.runtime.lastError) {
                setNeedsReload(true);
              }
            });
          }
        });
      }
    } catch (err) {
      console.error("Failed to inject specific tag", err);
    }
  };

  /**
   * Injects an autonomous distillation prompt into the active chat session
   * requesting the AI to summarize conversation rules into a structured JSON schema.
   */
  const handleExtract = async () => {
    const prompt = `Analyze this entire conversation thoroughly. I want to extract the most important context to save into my permanent ContxtAI profile.
Please perform a deep extraction of all implicit and explicit knowledge, preferences, constraints, and project details mentioned or demonstrated.

Extract the information into distinct, highly-detailed fields. For the "content" of each field, write a comprehensive, multi-sentence markdown description that provides deep context for a future AI model. DO NOT use single-liners.

Topics to capture (if present):
- Personal/Role Details (who I am, what my role is, domain knowledge)
- Writing & Communication Style (tone, vocabulary, structural preferences)
- Core Coding Preferences (stack, architecture, formatting, conventions)
- Project Constraints & Goals (business logic, feature requirements)
- Design & UI/UX Preferences (color palettes, aesthetics, components)


Format the output STRICTLY as a JSON array matching this schema exactly:
[
  {
    "label": "Short Descriptive Title (e.g., 'React Architecture Rules')",
    "content": "Comprehensive markdown explanation. Must be highly detailed. Use bullet points or code blocks if helpful.",
    "weight": 8,
    "tags": ["coding", "technical"] // Choose 1-3 appropriate tags from: general, coding, technical, writing, design, project, research
  }
]

Output ONLY valid JSON inside a \`\`\`json block. Do not include any preamble, commentary, or other text.`;

    setDistilling(true);
    if (chrome && chrome.tabs) {
      chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]?.id) {
          chrome.tabs.sendMessage(tabs[0].id, { action: "INJECT_CONTEXT", context: prompt }, (res) => {
            if (chrome.runtime.lastError) {
              setDistilling(false);
              setNeedsReload(true);
              return;
            }
            setTimeout(() => {
              setDistilling(false);
              setShowImport(true); // Open the inline import window
            }, 1000);
          });
        }
      });
    }
  };

  /**
   * Parses, validates, and persists distilled JSON context fields either into
   * the active profile or a newly initialized profile bundle.
   */
  const handleSaveDistilledContext = async () => {
    if (!importJson.trim()) return;
    try {
      const cleanStr = importJson.replace(/```json/g, "").replace(/```/g, "").trim();
      const parsed = JSON.parse(cleanStr);
      if (!Array.isArray(parsed)) throw new Error("Expected array");

      let targetId = activeBundleId;
      if (importTarget === "new") {
        if (!newProfileName.trim()) {
          alert("Please enter a name for the new profile.");
          return;
        }
        const newBundle = await createBundle({
          name: newProfileName,
          description: "Distilled from chat",
          fields: []
        });
        targetId = newBundle.id;
        await setActiveBundleId(newBundle.id);
      }

      if (!targetId) {
        alert("Failed to find active bundle.");
        return;
      }
      
      const bundle = await loadBundle(targetId);
      if (!bundle) {
        alert("Target profile not found.");
        return;
      }
      
      bundle.fields = [...bundle.fields, ...parsed];
      await saveBundle(bundle);

      setShowImport(false);
      setImportJson("");
      setNewProfileName("");
      setImportTarget("existing");
      
      // Smoothly refresh bundle state without jarring page reload
      const allBundles = await getAllBundles();
      setBundles(allBundles);
      if (targetId) setLocalActiveBundleId(targetId);
    } catch (e) {
      alert("Failed to parse and save JSON: " + (e instanceof Error ? e.message : String(e)));
    }
  };

  return (
    <div style={{
      width: "360px", minHeight: "480px", padding: "24px",
      fontFamily: "'Inter', sans-serif",
      backgroundColor: "#1c1c1c", color: "#ededed",
      display: "flex", flexDirection: "column", justifyContent: "space-between"
    }}>
      <style>{`
        *, *::before, *::after {
          box-sizing: border-box;
        }
        html, body {
          margin: 0;
          padding: 0;
          width: 360px;
          min-height: 480px;
          background-color: #1c1c1c;
        }
        @keyframes bounce {
          0%, 100% { transform: translateY(0); }
          50% { transform: translateY(4px); }
        }
      `}</style>
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "32px" }}>
          <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
            <img src={iconUrl} alt="ContxtAI Logo" style={{
              width: "28px", height: "28px", objectFit: "contain"
            }} />
            <h1 style={{ margin: 0, fontSize: "18px", fontWeight: "700", color: "#f8f8f8", letterSpacing: "-0.5px" }}>ContxtAI</h1>
          </div>
          <div style={{ textAlign: "right" }}>
            <span style={{ fontSize: "11px", color: "#666", textTransform: "uppercase", letterSpacing: "1px", fontWeight: "600", display: "block", marginBottom: "2px" }}>Detected</span>
            <span style={{ color: detectedPlatform ? "#3ecf8e" : "#a1a1aa", fontSize: "14px", fontWeight: "600", textTransform: "capitalize" }}>{detectedPlatform || "None"}</span>
          </div>
        </div>

        {showImport ? (
          <div style={{ marginBottom: "24px" }}>
            <h3 style={{ margin: "0 0 12px 0", fontSize: "14px", fontWeight: "500", color: "#3ecf8e" }}>Save Distilled Context</h3>
            <p style={{ fontSize: "12px", color: "#a1a1aa", marginBottom: "12px" }}>Review and edit the fields below before saving.</p>
            <textarea
              value={importJson}
              onChange={e => setImportJson(e.target.value)}
              placeholder='[ { "label": "...", "content": "..." } ]'
              style={{
                width: "100%", height: "90px", padding: "10px",
                backgroundColor: "#232323", border: "1px solid #333333",
                borderRadius: "6px", color: "#ededed", fontSize: "12px",
                fontFamily: "monospace", resize: "none", marginBottom: "12px"
              }}
            />

            <div style={{ display: "flex", gap: "12px", marginBottom: "12px" }}>
              <label style={{ fontSize: "12px", color: "#ededed", display: "flex", alignItems: "center", cursor: "pointer" }}>
                <input type="radio" name="importTarget" value="existing" checked={importTarget === "existing"} onChange={() => setImportTarget("existing")} style={{ marginRight: "6px" }} />
                Active Profile
              </label>
              <label style={{ fontSize: "12px", color: "#ededed", display: "flex", alignItems: "center", cursor: "pointer" }}>
                <input type="radio" name="importTarget" value="new" checked={importTarget === "new"} onChange={() => setImportTarget("new")} style={{ marginRight: "6px" }} />
                New Profile
              </label>
            </div>

            {importTarget === "new" && (
              <input
                type="text"
                value={newProfileName}
                onChange={e => setNewProfileName(e.target.value)}
                placeholder="Name your new profile..."
                style={{
                  width: "100%", padding: "10px", backgroundColor: "#232323",
                  border: "1px solid #333333", borderRadius: "6px", color: "#ededed",
                  fontSize: "13px", marginBottom: "12px"
                }}
              />
            )}

            <div style={{ display: "flex", gap: "8px" }}>
              <button
                onClick={handleSaveDistilledContext}
                style={{
                  flex: 1, padding: "10px", backgroundColor: "#3ecf8e", color: "#1c1c1c",
                  border: "none", borderRadius: "6px", fontSize: "13px", fontWeight: "600", cursor: "pointer"
                }}
              >
                Save Context
              </button>
              <button
                onClick={() => setShowImport(false)}
                style={{
                  padding: "10px", backgroundColor: "transparent", color: "#a1a1aa",
                  border: "1px solid #333333", borderRadius: "6px", fontSize: "13px", cursor: "pointer"
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <>
            <div style={{ marginBottom: "24px" }}>
              <label style={{ display: "block", fontSize: "12px", color: "#a1a1aa", marginBottom: "8px", fontWeight: "500" }}>
                Active Profile
              </label>
              <div style={{ position: "relative" }}>
                <select
                  value={activeBundleId || ""}
                  onChange={handleSelect}
                  style={{
                    width: "100%", padding: "10px 14px",
                    backgroundColor: "#232323",
                    border: "1px solid #333333",
                    borderRadius: "6px", color: "#ededed",
                    fontSize: "14px", fontWeight: "400",
                    appearance: "none", outline: "none", cursor: "pointer",
                    transition: "border-color 0.2s"
                  }}
                  onFocus={(e) => e.currentTarget.style.borderColor = "#3ecf8e"}
                  onBlur={(e) => e.currentTarget.style.borderColor = "#333333"}
                >
                  <option value="" disabled>Select a bundle</option>
                  {bundles.map(b => (
                    <option key={b.id} value={b.id}>{b.name}</option>
                  ))}
                </select>
                <div style={{ position: "absolute", right: "14px", top: "50%", transform: "translateY(-50%)", pointerEvents: "none", color: "#a1a1aa", fontSize: "10px" }}>
                  ▼
                </div>
              </div>
            </div>

            {tokenStats && (
              <div style={{
                padding: "16px", borderRadius: "6px",
                backgroundColor: "#232323", border: "1px solid #333333",
                marginBottom: "12px"
              }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "8px" }}>
                  <span style={{ fontSize: "12px", fontWeight: "600", color: "#a1a1aa", textTransform: "uppercase", letterSpacing: "0.5px" }}>Context Thermometer</span>
                  <span style={{ fontSize: "12px", fontWeight: "500", color: tokenStats.estimatedTokens >= tokenStats.maxTokens ? "#ff4d4f" : (tokenStats.estimatedTokens / tokenStats.maxTokens > 0.7 ? "#fbbf24" : "#3ecf8e") }}>
                    {tokenStats.estimatedTokens.toLocaleString()} / {tokenStats.maxTokens.toLocaleString()} tokens
                  </span>
                </div>
                
                {/* The Progress Bar */}
                <div style={{ width: "100%", height: "6px", backgroundColor: "#333", borderRadius: "3px", overflow: "hidden", marginBottom: "12px" }}>
                  <div style={{
                    height: "100%",
                    width: `${Math.min(100, (tokenStats.estimatedTokens / tokenStats.maxTokens) * 100)}%`,
                    backgroundColor: tokenStats.estimatedTokens >= tokenStats.maxTokens ? "#ff4d4f" : (tokenStats.estimatedTokens / tokenStats.maxTokens > 0.7 ? "#fbbf24" : "#3ecf8e"),
                    transition: "width 0.3s ease, background-color 0.3s ease"
                  }} />
                </div>
                
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "13px", fontWeight: "500" }}>
                  <span style={{ color: tokenStats.estimatedTokens >= tokenStats.maxTokens ? "#ff4d4f" : (tokenStats.estimatedTokens / tokenStats.maxTokens > 0.7 ? "#fbbf24" : "#3ecf8e") }}>
                    {tokenStats.estimatedTokens >= tokenStats.maxTokens ? "Context Trimmed (Over Budget)" : (tokenStats.estimatedTokens / tokenStats.maxTokens > 0.7 ? "Heavy Context" : "Laser Focused")}
                  </span>
                  <span style={{ color: "#e4e4e7" }}>
                    {tokenStats.fieldsCount} <span style={{ color: "#a1a1aa", fontWeight: "400" }}>of {tokenStats.totalFields} fields active</span>
                  </span>
                </div>
              </div>
            )}
            
            <div style={{
              padding: "16px", borderRadius: "6px",
              backgroundColor: "#232323", border: "1px solid #333333",
              marginBottom: "12px"
            }}>
              <div style={{ color: securityAlerts.length > 0 ? "#fbbf24" : "#a1a1aa", fontSize: "13px", lineHeight: "1.5" }}>
                <strong style={{ display: "flex", alignItems: "center", marginBottom: securityAlerts.length > 0 ? "4px" : "0" }}>
                  <span style={{ marginRight: "6px" }}>{securityAlerts.length > 0 ? "⚠️" : "🛡️"}</span> Privacy issues detected : {securityAlerts.length}
                </strong>
                {securityAlerts.length > 0 && (
                  <ul style={{ margin: "4px 0 0 0", paddingLeft: "20px", color: "#fcd34d" }}>
                    {securityAlerts.map((alert, i) => <li key={i}>{alert}</li>)}
                  </ul>
                )}
              </div>
            </div>

            {/* Context Fade Warning */}
            {chatLength > 25 && (
              <div style={{
                padding: "16px", borderRadius: "6px",
                backgroundColor: "#232323", border: "1px solid #333333",
                marginBottom: "12px"
              }}>
                <div style={{ display: "flex", alignItems: "center", marginBottom: "8px", color: "#fbbf24", fontWeight: "600", fontSize: "13px" }}>
                  <span style={{ marginRight: "6px" }}>🧠</span> Context Fade Warning
                </div>
                <p style={{ margin: "0 0 12px 0", fontSize: "12px", color: "#a1a1aa", lineHeight: "1.5" }}>
                  This conversation is getting long ({chatLength} messages). The AI might start forgetting your core guidelines due to the "lost in the middle" effect.
                </p>
                <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
                  <button 
                    onClick={() => handleInjectTag('coding')}
                    style={{ padding: "6px 10px", backgroundColor: "#2a2a2a", color: "#ededed", border: "1px solid #333333", borderRadius: "4px", fontSize: "11px", cursor: "pointer" }}
                  >
                    Re-inject "coding"
                  </button>
                  <button 
                    onClick={() => handleInjectTag('writing')}
                    style={{ padding: "6px 10px", backgroundColor: "#2a2a2a", color: "#ededed", border: "1px solid #333333", borderRadius: "4px", fontSize: "11px", cursor: "pointer" }}
                  >
                    Re-inject "writing"
                  </button>
                  <button 
                    onClick={handleActivate}
                    style={{ padding: "6px 10px", backgroundColor: "#3ecf8e", color: "#1c1c1c", border: "none", borderRadius: "4px", fontSize: "11px", cursor: "pointer", fontWeight: "600" }}
                  >
                    Re-inject All
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {!showImport && (
        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          {needsReload && (
            <div style={{ 
              backgroundColor: "rgba(255, 77, 79, 0.1)", color: "#ff4d4f", 
              border: "1px solid #ff4d4f", padding: "10px", borderRadius: "6px", 
              fontSize: "13px", fontWeight: "500", textAlign: "center", marginBottom: "4px"
            }}>
              ⚠️ Connection lost! Please refresh the webpage to use ContxtAI.
            </div>
          )}
          <button
            onClick={handleActivate}
            disabled={!activeBundleId}
            style={{
              width: "100%", padding: "10px",
              backgroundColor: activeBundleId ? (copied ? "#24b47e" : "#3ecf8e") : "#2a2a2a",
              color: activeBundleId ? "#1c1c1c" : "#666",
              border: "none", borderRadius: "6px",
              fontSize: "14px", fontWeight: "500",
              cursor: activeBundleId ? "pointer" : "default",
              transition: "all 0.2s"
            }}
            onMouseEnter={(e) => { if (activeBundleId && !copied) e.currentTarget.style.backgroundColor = "#46e39d" }}
            onMouseLeave={(e) => { if (activeBundleId && !copied) e.currentTarget.style.backgroundColor = "#3ecf8e" }}
          >
            {copied ? (detectedPlatform ? "Injected!" : "Copied!") : "Inject Selected Context"}
          </button>

          {detectedPlatform && (
            <button
              onClick={handleExtract}
              disabled={distilling}
              style={{
                width: "100%", padding: "10px",
                backgroundColor: distilling ? "rgba(62, 207, 142, 0.1)" : "transparent",
                color: "#3ecf8e",
                border: "1px solid #3ecf8e", borderRadius: "6px",
                fontSize: "14px", fontWeight: "500",
                cursor: distilling ? "default" : "pointer",
                transition: "all 0.2s"
              }}
              onMouseEnter={(e) => { if (!distilling) e.currentTarget.style.backgroundColor = "rgba(62, 207, 142, 0.1)" }}
              onMouseLeave={(e) => { if (!distilling) e.currentTarget.style.backgroundColor = "transparent" }}
            >
              {distilling ? "Prompt Injected!" : "Extract Context From Chat"}
            </button>
          )}

          <div style={{ display: "flex", gap: "8px" }}>
            <button
              onClick={() => {
                try { chrome.runtime.openOptionsPage(); }
                catch (e) { window.open(chrome.runtime.getURL("options.html")); }
              }}
              style={{
                flex: 1, padding: "10px",
                backgroundColor: "#2a2a2a", color: "#ededed",
                border: "1px solid #333333", borderRadius: "6px",
                fontSize: "13px", fontWeight: "500", cursor: "pointer",
                transition: "all 0.2s"
              }}
              onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = "#333333" }}
              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = "#2a2a2a" }}
            >
              Manage Bundles
            </button>
            <button
              onClick={() => {
                window.open(chrome.runtime.getURL("options.html?tab=docs"));
              }}
              style={{
                flex: 1, padding: "10px",
                backgroundColor: "transparent", color: "#3ecf8e",
                border: "1px solid #3ecf8e", borderRadius: "6px",
                fontSize: "13px", fontWeight: "500", cursor: "pointer",
                transition: "all 0.2s"
              }}
              onMouseEnter={(e) => { e.currentTarget.style.backgroundColor = "rgba(62, 207, 142, 0.1)" }}
              onMouseLeave={(e) => { e.currentTarget.style.backgroundColor = "transparent" }}
            >
              📚 Help & Docs
            </button>
          </div>
        </div>
      )}

      {/* Floating Scroll Indicator */}
      {canScroll && (
        <div 
          onClick={() => window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" })}
          style={{
            position: "fixed",
            bottom: "24px",
            right: "24px",
            width: "36px",
            height: "36px",
            backgroundColor: "#3ecf8e",
            borderRadius: "50%",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            boxShadow: "0 4px 12px rgba(0,0,0,0.4)",
            cursor: "pointer",
            animation: "bounce 2s infinite",
            zIndex: 1000
          }}
        >
          <span style={{ color: "#1c1c1c", fontSize: "18px", fontWeight: "bold", transform: "translateY(-1px)" }}>↓</span>
        </div>
      )}
    </div>
  );
}
