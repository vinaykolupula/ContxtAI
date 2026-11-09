/**
 * @fileoverview Platform Configuration Matrix
 * Centralizes default token ceilings and contextual tag routing rules tailored
 * to each AI platform's specific context window size, input constraints, and primary use cases.
 */

import { AIPlatform } from "./types";

/**
 * Platform runtime specification declaring default context budgets and active domain tags.
 */
export interface PlatformConfig {
  /**
   * The default maximum token budget allocated for context injection on this platform.
   * Calibrated according to the model family's typical effective attention window.
   */
  defaultBudget: number;
  /**
   * Domain tags automatically activated when injecting context into this platform.
   * Restricts or prioritizes fields relevant to the platform's standard workflows.
   */
  activeTags: string[];
}

/**
 * Production configuration map declaring token allocation and tag mappings per AI platform.
 *
 * Architectural Rationale:
 * - ChatGPT: 8,000 tokens provides deep persona and architectural context for modern GPT-4o / o1 / o3-mini models.
 * - Claude: 8,000 tokens leverages Claude 3.5 Sonnet's 200k context window for in-depth system guidelines.
 * - Gemini: 10,000 tokens takes advantage of Gemini 1.5 Pro's 1M-2M context window for massive reference context.
 * - Cursor: 8,000 tokens accommodates extensive codebase rules, technical guidelines, and library standards.
 * - Midjourney: 300 tokens tightly budgeted to adhere to `/imagine` prompt limits and avoid noise tokens.
 * - Perplexity: 8,000 tokens balances user persona context with web search citation retrieval space.
 * - Ollama: 8,000 tokens provides an extensive budget for local long-context models (e.g. Llama 3.1/3.3, Qwen 2.5).
 * - Grok: 8,000 tokens provides rich persona, coding, and real-time research context for xAI Grok.
 * - DeepSeek: 8,000 tokens optimized for DeepSeek-V3 / R1 reasoning workflows.
 */
export const PLATFORM_CONFIGS: Record<AIPlatform, PlatformConfig> = {
  chatgpt: {
    defaultBudget: 8000,
    activeTags: ["general", "coding", "technical", "writing", "project"]
  },
  claude: {
    defaultBudget: 8000,
    activeTags: ["general", "coding", "writing", "design", "project"]
  },
  gemini: {
    defaultBudget: 10000,
    activeTags: ["general", "project", "research"]
  },
  cursor: {
    defaultBudget: 8000,
    activeTags: ["general", "coding", "technical"]
  },
  midjourney: {
    defaultBudget: 300,
    activeTags: ["general", "design"]
  },
  perplexity: {
    defaultBudget: 8000,
    activeTags: ["general", "research"]
  },
  ollama: {
    defaultBudget: 8000,
    activeTags: ["general", "coding", "technical", "writing"]
  },
  grok: {
    defaultBudget: 8000,
    activeTags: ["general", "coding", "technical", "writing", "project", "research"]
  },
  deepseek: {
    defaultBudget: 8000,
    activeTags: ["general", "coding", "technical", "writing", "project", "research"]
  }
};
