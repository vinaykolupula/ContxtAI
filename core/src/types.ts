/**
 * @fileoverview Core Domain Types for ContxtAI
 * Defines foundational data models, configuration contracts, and bridge interfaces
 * governing context bundle storage, ranking, composition, and host platform interactions.
 */

/**
 * Supported target AI platforms and developer tooling environments.
 */
export type AIPlatform = 
  | "chatgpt" 
  | "claude" 
  | "cursor" 
  | "gemini" 
  | "midjourney" 
  | "perplexity" 
  | "ollama"
  | "grok"
  | "deepseek";

/**
 * Configuration options governing the context compilation and pruning pipeline.
 */
export interface CompositionConfig {
  /** Target AI platform determining prompt template and formatting dialect. */
  platform: AIPlatform;
  /** Maximum allowable token ceiling allocated for injected context. */
  tokenBudget: number;
  /** Optional subset of tags to filter fields by. If omitted or empty, all tags are allowed. */
  activeTags?: string[];
  /** Optional user prompt/query used for semantic relevance matching and priority scoring. */
  query?: string;
  /** Whether high-priority fields exceeding the budget may be partially truncated instead of dropped. */
  allowTruncation?: boolean;
}

/**
 * The output context payload produced by the compilation pipeline, formatted and ready for templating.
 */
export interface ComposedContext {
  /** Unique identifier of the source ContextBundle from which this context was compiled. */
  bundleId: string;
  /** Optional identity metadata (e.g. role, style, persona) applied as global system context. */
  identity: ContextBundle["identity"];
  /** Ranked and pruned subset of fields that successfully fit within the designated token budget. */
  fields: ContextField[];
  /** Combined token estimate (scaffolding buffer + identity + packed fields). */
  estimatedTokens: number;
}

/**
 * Contract for platform-specific prompt serializers (e.g. XML formatting for Claude, Markdown for ChatGPT).
 */
export interface PlatformTemplate {
  /** Target AI platform this template serializer is optimized for. */
  platform: AIPlatform;
  /** Serializes the ranked context payload into the target platform's native prompt dialect. */
  format(context: ComposedContext): string;
  /** Hard token ceiling safety boundary supported by this template. */
  maxTokens: number;
}

/**
 * A user's profile or workspace context bundle containing modular, prioritized context items.
 */
export interface ContextBundle {
  /** Schema specification version (e.g. "1.0"). */
  version: string;
  /** Unique UUID identifier of the bundle. */
  id: string;
  /** Human-readable display title of the bundle profile (e.g. "Staff Engineer Persona"). */
  name: string;
  /** Optional detailed overview of the bundle's purpose and usage scope. */
  description?: string;
  /** ISO 8601 creation timestamp. */
  createdAt: string;
  /** ISO 8601 last update timestamp. */
  updatedAt: string;
  /** High-level persona attributes prepended to generated context prompts. */
  identity?: {
    /** Target user or persona display name. */
    name?: string;
    /** Professional title or role (e.g., "Staff Distributed Systems Engineer"). */
    role?: string;
    /** Organization or company context. */
    company?: string;
    /** Arbitrary additional persona attributes. */
    [key: string]: string | undefined;
  };
  /** Modular units of context knowledge, rules, tech stacks, or project guidelines. */
  fields: ContextField[];
}

/**
 * An individual atomic piece of context knowledge within a bundle.
 */
export interface ContextField {
  /** Unique UUID identifier for the field. */
  id: string;
  /** Short descriptive label (e.g., "Coding Guidelines", "Tech Stack"). */
  label: string;
  /** The raw markdown, code snippet, or instruction text. */
  content: string;
  /**
   * Priority score from 1 (lowest priority, dropped first) to 10 (mission-critical, kept first).
   * Fields with weight >= 7 are candidates for soft-truncation when near the budget limit.
   */
  weight: number;
  /** Categorical tags used for domain filtering (e.g., "coding", "writing", "design", "general"). */
  tags: string[];
  /** Optional conditions dictating when this field should be included or skipped. */
  conditional?: {
    /** Target platforms this field is exclusively restricted to. If omitted, applies to all. */
    platform?: AIPlatform[];
    /** Bundle category or domain tag that must be active for this field to qualify. */
    bundleTag?: string;
  };
}

/**
 * Configuration supplied to the knapsack ranking engine.
 */
export interface RankConfig {
  /** Target AI platform determining conditional field filtering. */
  platform: AIPlatform;
  /** Upper bound of tokens allocated for packed fields. */
  tokenBudget: number;
  /** Active tag filter set; fields sharing at least one tag will be considered. */
  activeTags?: string[];
  /** Optional query string for query-based semantic scoring (future vector ranking). */
  query?: string;
  /** Whether to soft-truncate high-priority fields that overflow remaining budget capacity. */
  allowTruncation?: boolean;
}

/**
 * Normalized representation of a conversation turn in the active chat interface.
 */
export interface ConversationMessage {
  /** The author role of the message. */
  role: "user" | "assistant";
  /** Text content of the conversation turn. */
  content: string;
}

/**
 * Host integration adapter interface for detecting, inspecting, and manipulating active AI web applications.
 */
export interface ContextBridge {
  /** Target AI platform this bridge integrates with. */
  platform: AIPlatform;
  /** Evaluates whether the current web page corresponds to this bridge's target platform. */
  detect(): boolean;
  /** Locates the active prompt input element (textarea or contenteditable virtual DOM root). */
  getInjectionPoint(): Element | null;
  /**
   * Dispatches synthetic input events to insert context directly into the platform's input field
   * while maintaining full synchronization with the host framework's state (Lexical, ProseMirror).
   */
  inject(context: string): Promise<void>;
  /** Indicates whether the bridge is capable of scraping prior chat turns in the current thread. */
  canReadConversation(): boolean;
  /** Scrapes and parses prior conversation turns from the active thread DOM. */
  readConversation?(): ConversationMessage[];
  /** Counts the number of user/assistant message turns currently rendered in the DOM. */
  getChatLength?(): number;
}
