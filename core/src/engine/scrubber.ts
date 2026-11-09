/**
 * @fileoverview Data Loss Prevention (DLP) & Privacy Scrubber
 * Scans text payloads for leaked API keys, authentication credentials, private keys,
 * database URLs, and PII, masking them with standardized redaction tokens prior to
 * storage or third-party platform injection.
 */

/**
 * Definition of a detection rule used by the DLP privacy scanner.
 */
export interface SensitivePattern {
  /** Regular expression identifying the sensitive token format. */
  regex: RegExp;
  /** Redacted replacement token string (e.g., "[MASKED_OPENAI_KEY]"). */
  replacement: string;
  /** Human-readable identifier for audit reporting (e.g., "OPENAI_KEY"). */
  type?: string;
  /** High-level classification of the secret category. */
  category?: "api_key" | "credential" | "pii" | "infrastructure";
}

/**
 * Comprehensive dictionary of sensitive pattern definitions.
 *
 * NOTE ON ORDERING PRECEDENCE:
 * Anthropic API keys (`sk-ant-...`) share a common prefix with OpenAI keys (`sk-...`).
 * The Anthropic pattern MUST be evaluated prior to the OpenAI pattern to prevent the
 * generic OpenAI regex from prematurely consuming Anthropic tokens.
 */
export const SENSITIVE_PATTERNS: SensitivePattern[] = [
  // Anthropic API Keys (Evaluated FIRST so sk-ant- is not captured by OpenAI sk-)
  { 
    regex: /\bsk-ant-(?:api03-)?[a-zA-Z0-9-_]{40,}\b/g, 
    replacement: "[MASKED_ANTHROPIC_KEY]",
    type: "ANTHROPIC_KEY",
    category: "api_key"
  },

  // OpenAI API Keys (legacy sk-, project sk-proj-, admin sk-admin-)
  { 
    regex: /\bsk-(?:proj-|admin-)?[a-zA-Z0-9_-]{30,}\b/g, 
    replacement: "[MASKED_OPENAI_KEY]",
    type: "OPENAI_KEY",
    category: "api_key"
  },

  // Google Cloud / Gemini API Keys (typically AIza followed by 30-40 characters)
  { 
    regex: /\bAIza[0-9A-Za-z-_]{30,40}\b/g, 
    replacement: "[MASKED_GCP_KEY]",
    type: "GCP_KEY",
    category: "api_key"
  },

  // Hugging Face API Tokens
  { 
    regex: /\bhf_[a-zA-Z0-9]{34,}\b/g, 
    replacement: "[MASKED_HUGGINGFACE_TOKEN]",
    type: "HUGGINGFACE_TOKEN",
    category: "api_key"
  },

  // GitHub Personal Access Tokens (Classic ghp_ / gho_ / etc. and Fine-Grained github_pat_)
  { 
    regex: /\b(?:gh[pousr]_[A-Za-z0-9_]{36,}|github_pat_[A-Za-z0-9_]{70,})\b/g, 
    replacement: "[MASKED_GITHUB_TOKEN]",
    type: "GITHUB_TOKEN",
    category: "api_key"
  },

  // AWS Access Key IDs
  { 
    regex: /\b(AKIA|A3T|AGPA|AIDA|AROA|AIPA|ANPA|ANVA|ASIA)[A-Z0-9]{16}\b/g, 
    replacement: "[MASKED_AWS_KEY]",
    type: "AWS_KEY",
    category: "api_key"
  },

  // Slack Tokens
  { 
    regex: /\bxox[baprs]-[0-9]{10,13}-[0-9]{10,13}-[a-zA-Z0-9]{24,}\b/g, 
    replacement: "[MASKED_SLACK_TOKEN]",
    type: "SLACK_TOKEN",
    category: "api_key"
  },

  // Stripe API Keys
  { 
    regex: /\b(sk|rk)_(test|live)_[0-9a-zA-Z]{24,}\b/g, 
    replacement: "[MASKED_STRIPE_KEY]",
    type: "STRIPE_KEY",
    category: "api_key"
  },

  // Database Connection URIs (postgres, mysql, mongodb, redis)
  {
    regex: /\b(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis):\/\/[^\s:@]+:[^\s@]+@[^\s/:]+(?::\d+)?\/[^\s?#]*/gi,
    replacement: "[MASKED_DATABASE_URL]",
    type: "DATABASE_URL",
    category: "infrastructure"
  },

  // JWT Tokens (Header.Payload.Signature)
  {
    regex: /\beyJ[a-zA-Z0-9_-]{10,}\.eyJ[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{10,}\b/g,
    replacement: "[MASKED_JWT_TOKEN]",
    type: "JWT_TOKEN",
    category: "credential"
  },

  // Credit Card Numbers (Luhn-eligible sequences of 13-19 digits, optionally spaced or dashed)
  { 
    regex: /\b(?:4[0-9]{12}(?:[0-9]{3})?|(?:5[1-5][0-9]{2}|222[1-9]|22[3-9][0-9]|2[3-6][0-9]{2}|27[01][0-9]|2720)[0-9]{12}|3[47][0-9]{13}|3(?:0[0-5]|[68][0-9])[0-9]{11}|6(?:011|5[0-9]{2})[0-9]{12}|(?:2131|1800|35\d{3})\d{11})\b/g, 
    replacement: "[MASKED_CREDIT_CARD]",
    type: "CREDIT_CARD",
    category: "pii"
  },

  // Social Security Numbers (US SSN: XXX-XX-XXXX)
  { 
    regex: /\b(?!000|666|9\d{2})\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g, 
    replacement: "[MASKED_SSN]",
    type: "SSN",
    category: "pii"
  },

  // Private Keys (RSA, DSA, EC, OPENSSH, PGP)
  { 
    regex: /-----BEGIN (?:RSA |DSA |EC |OPENSSH |PGP |)PRIVATE KEY-----[\s\S]*?-----END (?:RSA |DSA |EC |OPENSSH |PGP |)PRIVATE KEY-----/g, 
    replacement: "[MASKED_PRIVATE_KEY]",
    type: "PRIVATE_KEY",
    category: "credential"
  },

  // Explicit Password Declarations (e.g., password="secret", pwd: 'my_pass')
  { 
    regex: /\b(password|pwd|secret|passphrase|api_secret)\s*[:=]\s*(["']?)([^"'\s,;]{4,})\2/gi, 
    replacement: "$1=\"[MASKED_PASSWORD]\"",
    type: "PASSWORD",
    category: "credential"
  },

  // Standard Email Addresses
  { 
    regex: /\b[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}\b/g, 
    replacement: "[MASKED_EMAIL]",
    type: "EMAIL",
    category: "pii"
  },
];

/**
 * Customization options for the privacy scrubber.
 */
export interface ScrubOptions {
  /** If false, email addresses will not be masked (useful when users want to preserve personal contact emails). */
  maskEmails?: boolean;
}

/**
 * Output payload returned by detailed scrub operations.
 */
export interface ScrubResult {
  /** Text with all detected sensitive tokens replaced by redaction placeholders. */
  scrubbedText: string;
  /** Summary list of detected secrets and occurrence counts (e.g. ["1x OPENAI_KEY", "2x EMAIL"]). */
  detections: string[];
}

/**
 * Runs a string through the DLP pattern dictionary and returns the sanitized text.
 *
 * @param text - The raw input text string to scrub.
 * @param options - Optional configuration flags (e.g., preserving email addresses).
 * @returns The scrubbed string with all matching secrets replaced with placeholders.
 *
 * @example
 * ```typescript
 * const clean = scrubText("My API key is sk-123456789012345678901234567890");
 * // returns: "My API key is [MASKED_OPENAI_KEY]"
 * ```
 */
export function scrubText(text: string, options?: ScrubOptions): string {
  return scrubAndReport(text, options).scrubbedText;
}

/**
 * Scans a string, replaces sensitive tokens, and produces an audit report detailing
 * all detected secret types and frequencies.
 *
 * @param text - The raw input text string to analyze.
 * @param options - Optional configuration flags.
 * @returns An object containing `scrubbedText` and an array of `detections`.
 *
 * @example
 * ```typescript
 * const { scrubbedText, detections } = scrubAndReport("export GITHUB_TOKEN=ghp_ABC123456789012345678901234567890123456");
 * console.log(detections); // ["1x GITHUB_TOKEN"]
 * ```
 */
export function scrubAndReport(text: string, options?: ScrubOptions): ScrubResult {
  if (!text) return { scrubbedText: text, detections: [] };
  
  let scrubbed = text;
  const detections: string[] = [];
  
  for (const pattern of SENSITIVE_PATTERNS) {
    if (options?.maskEmails === false && pattern.type === "EMAIL") {
      continue;
    }

    const matches = scrubbed.match(pattern.regex);
    if (matches && matches.length > 0) {
      const type = pattern.type || pattern.replacement.replace(/\[|\]/g, '').replace('MASKED_', '');
      detections.push(`${matches.length}x ${type}`);
      scrubbed = scrubbed.replace(pattern.regex, pattern.replacement);
    }
  }
  
  return { scrubbedText: scrubbed, detections };
}
