# 🤝 Contributing to ContxtAI

Thank you for your interest in contributing to **ContxtAI**! ContxtAI is an open-source, privacy-first, local-only browser extension that empowers users to manage, distill, and inject structured context into AI platforms seamlessly.

Whether you are fixing a bug, adding support for a new AI platform, expanding our local DLP scrubber, or building next-generation features, we welcome your contributions!

---

## 🧭 Table of Contents

1. [Architectural Overview](#-architectural-overview)
2. [Local Development Setup](#-local-development-setup)
3. [Testing & Quality Standards](#-testing--quality-standards)
4. [Contribution Areas](#-contribution-areas)
5. [🔮 Future Roadmap & Feature Wishlist](#-future-roadmap--feature-wishlist)
   - [1. Dynamic Personas (Multi-Identity Engine)](#1-dynamic-personas-multi-identity-engine)
   - [2. Parameterized Prompt Templates & Macros](#2-parameterized-prompt-templates--macros)
   - [3. On-Device Semantic Retrieval (Private Local RAG)](#3-on-device-semantic-retrieval-private-local-rag)
   - [4. In-Page Command Palette (`Cmd + Shift + K`)](#4-in-page-command-palette-cmd--shift--k)
   - [5. Git-like Context Versioning & Snapshots](#5-git-like-context-versioning--snapshots)
   - [6. Model Context Protocol (MCP) Bridge](#6-model-context-protocol-mcp-bridge)
   - [7. Community Context Hub & 1-Click Starter Packs](#7-community-context-hub--1-click-starter-packs)
6. [Submitting a Pull Request](#-submitting-a-pull-request)
7. [Core Principles & Security Guidelines](#-core-principles--security-guidelines)

---

## 🏗️ Architectural Overview

ContxtAI is structured as a `pnpm` monorepo:

* **`@contxtai/core`** (`core/`):
  * Platform-agnostic TypeScript core engine.
  * Handles token counting, DLP secret scrubbing, tag-based context ranking, and platform-specific prompt templates.
  * Zero browser or DOM dependencies (runs in Node, Vitest, Workers, and Extension environments).
* **`extension`** (`extension/`):
  * Manifest V3 browser extension built with [Plasmo](https://docs.plasmo.com/) and React.
  * Houses the Popup UI, Options Page, Background Service Worker, and per-platform Content Script Bridges (`extension/contents/bridges/`).
  * Features the **Universal Injection Pipeline** (`universalInjector.ts`) designed to synchronize natively with modern rich-text editors (Meta Lexical, ProseMirror, Quill, and native inputs).

---

## 💻 Local Development Setup

### Prerequisites
* **Node.js**: v18.0.0 or higher
* **pnpm**: v8.0.0 or higher
* **Google Chrome** (or Chromium-based browser like Brave/Edge)

### Getting Started

1. **Clone the repository:**
   ```bash
   git clone https://github.com/vinaykolupula/ContxtAI.git
   cd ContxtAI
   ```

2. **Install workspace dependencies:**
   ```bash
   pnpm install
   ```

3. **Start local extension development mode:**
   ```bash
   pnpm --filter extension dev
   ```
   * Plasmo will start the dev server and compile the extension into `extension/build/chrome-mv3-dev`.

4. **Load into Chrome:**
   * Open Chrome and navigate to `chrome://extensions/`.
   * Enable **Developer mode** (toggle in top-right corner).
   * Click **Load unpacked** and select `ContxtAI/extension/build/chrome-mv3-dev`.
   * Plasmo supports live-reloading as you make changes to UI or content scripts!

---

## 🧪 Testing & Quality Standards

Before opening a pull request, ensure all unit tests pass and builds complete with zero TypeScript errors:

```bash
# 1. Run all core test suites (tokenCount, scrubber, rank, templates, bundle)
pnpm --filter @contxtai/core test

# 2. Type-check and build @contxtai/core
pnpm --filter @contxtai/core build

# 3. Build the production extension bundle
pnpm --filter extension build

# 4. Verify package bundling
pnpm --filter extension package
```

### Documentation & TSDoc
* All public interfaces, functions, bridges, and config models must include comprehensive **TSDoc** comments (`/** ... */`) documenting parameters, return types, edge cases, and architectural context.

---

## 🛠️ Contribution Areas

### 1. Adding a New Platform Bridge
To support a new AI chat platform (e.g. Perplexity, Open WebUI, Ollama, NotebookLM):
1. **Extend Platform Union:** Add the platform name to `AIPlatform` in `core/src/types.ts`.
2. **Platform Configuration:** Define default token budget in `core/src/config.ts`.
3. **Template Formatter:** Create a template in `core/src/templates/<platform>.ts` and register it in `core/src/templates/index.ts`.
4. **DOM Bridge:** Create `extension/contents/bridges/<platform>.ts` implementing the `ContextBridge` interface, leveraging `injectTextUniversal()`.
5. **Content Script Manifest:** Add target URL match patterns in `extension/package.json` and `extension/contents/index.ts`.
6. **Unit Tests:** Add template unit tests in `core/test/templates.test.ts`.

### 2. Expanding the Local DLP Scrubber
ContxtAI protects user privacy by masking credentials before they leave the browser.
* Located at: `core/src/engine/scrubber.ts`.
* Add new regex patterns or validation logic for API keys, bearer tokens, connection strings, or enterprise secrets.
* Add corresponding test cases in `core/test/scrubber.test.ts`.

---

## 🔮 Future Roadmap & Feature Wishlist

We are actively seeking contributions for the following major feature explorations:

### 1. Dynamic Personas (Multi-Identity Engine)
Users frequently switch between different roles during their work (e.g., *Senior Staff Engineer*, *Startup Founder*, *Technical Writer*, *Code Reviewer*).

* **Features to Implement:**
  * **Persona Profiles:** Define custom persona rules containing identity instructions, response formatting rules (e.g., "no conversational fluff", "give code first"), and tone directives.
  * **One-Click Persona Switcher:** Switch active personas directly from the extension popup or via keyboard shortcut.
  * **Context Merging:** Intelligently merge the active Persona's rules with the selected Project's knowledge bundle.
  * **Domain Auto-Switching:** Automatically switch to your *Developer Persona* when on `github.com` or local dev URLs, and to your *Researcher Persona* when on documentation or arXiv sites.

---

### 2. Parameterized Prompt Templates & Macros
Static context is powerful, but combining context with structured, reusable task workflows accelerates productivity.

* **Features to Implement:**
  * **Template Library:** Pre-built templates for Code Review, Architecture RFC, Bug Triage, PRD Writing, and Executive Summaries.
  * **Variable Parameterization (`{{variable}}`):**
    ```markdown
    Review this {{language}} implementation against our architectural standards.
    Focus area: {{focus_area}}

    [INJECTED_CONTEXT]

    Code:
    {{code_snippet}}
    ```
  * **Fill-in-the-Blank Popover:** When selecting a template, a quick modal prompts the user for variables, then injects the combined context and prompt directly into the AI chat box.
  * **In-Chat Slash Commands (`/template`):** Type `/review` or `/rfc` directly into ChatGPT, Claude, Grok, or DeepSeek's input field to summon and inject the template.

---

### 3. On-Device Semantic Retrieval (Private Local RAG)
When a project profile grows beyond 30+ fields, injecting everything dilutes the LLM's attention ("lost-in-the-middle") and exhausts token budgets.

* **Features to Implement:**
  * **WebAssembly / ONNX Embedding Runtime:** Run a lightweight on-device embedding model (such as `all-MiniLM-L6-v2` or `bge-micro`) inside a Web Worker.
  * **Vector Similarity Matching:** Embed stored context fields into client-side vector indices.
  * **Dynamic Context Pruning:** When a user begins typing a prompt, compute cosine similarity against stored fields and inject only the top 3–5 most relevant items, maximizing context relevance while minimizing token spend.
  * **100% Offline & Private:** Zero external API calls—all vector indexing and similarity calculations run strictly on the user's CPU/GPU.

---

### 4. In-Page Command Palette (`Cmd + Shift + K`)
Eliminate the need to click the browser extension icon.

* **Features to Implement:**
  * **Floating HUD / Spotlight Modal:** Press `Cmd + Shift + K` (Mac) or `Ctrl + Shift + K` (Windows) inside any supported AI site to trigger an in-page floating command palette.
  * **Fuzzy Search:** Rapidly search through all Profiles, Personas, Templates, and Saved Snippets.
  * **Keyboard Navigation:** Use arrow keys and `Enter` to inject without lifting hands from the keyboard.

---

### 5. Git-like Context Versioning & Snapshots
Context changes over time (e.g., upgrading tech stacks, architectural pivots, new API versions).

* **Features to Implement:**
  * **Context Snapshots:** Save immutable, timestamped revisions on every profile edit.
  * **Visual Diff Inspector:** View a color-coded diff (*"What changed between last Tuesday and today?"*) before injecting.
  * **Branching:** Support multiple context branches (e.g., `project-alpha:v1-legacy` vs `project-alpha:v2-rewrite`).
  * **Rollback:** Restore any prior context state with a single click.

---

### 6. Model Context Protocol (MCP) Bridge
Expose ContxtAI's context layer to desktop AI agents and IDEs.

* **Features to Implement:**
  * Build a lightweight companion MCP server (`@contxtai/mcp`) implementing Anthropic's [Model Context Protocol](https://modelcontextprotocol.io/).
  * Allow **Claude Desktop**, **Cursor**, **Windsurf**, and local CLI agents to query and retrieve ContxtAI profiles directly:
    ```json
    { "tool": "get_context", "profile": "contxtai-core" }
    ```

---

### 7. Community Context Hub & 1-Click Starter Packs
Make onboarding instant with pre-configured, community-tested starter packs.

* **Features to Implement:**
  * **Curated Bundles:** Starter packs for Next.js 15, Python FastAPI, Rust Systems, Kubernetes Ops, and YC Pitch Decks.
  * **One-Click Import / Export:** Export context bundles to clean, human-readable JSON or YAML, and import bundles via URL (`contxtai://import?url=...`).

---

## 🚀 Submitting a Pull Request

1. **Fork & Branch:** Create a branch from `main`:
   ```bash
   git checkout -b feat/your-feature-name
   ```
2. **Follow Commit Conventions:** Use [Conventional Commits](https://www.conventionalcommits.org/):
   * `feat: add Perplexity AI bridge`
   * `fix: prevent race condition in IndexedDB initialization`
   * `docs: update platform token budget reference`
3. **Verify Everything Passes:**
   ```bash
   pnpm --filter @contxtai/core test
   pnpm --filter extension build
   ```
4. **Open a PR:** Open a Pull Request against `main`. Provide a concise description of your changes, the rationale, and any manual testing steps performed.

---

## 🔒 Core Principles & Security Guidelines

All contributions must adhere to ContxtAI's non-negotiable core tenets:

1. **Zero External Telemetry:** ContxtAI does not track users, log prompts, ping remote servers, or use cloud analytics. All code must run strictly on-device.
2. **Minimal Permissions:** Manifest permissions must remain minimal (`activeTab`, `clipboardWrite`, and scoped `host_permissions`). Never request broad permissions like `<all_urls>` or unneeded capabilities.
3. **No Remote Code Execution:** Do not introduce `eval()`, `new Function()`, or dynamic external script loading (strict CSP compliance for Manifest V3).
4. **Resilient Injection:** Always leverage the **Universal Injection Pipeline** (`universalInjector.ts`) rather than fragile synthetic event hacks that break when third-party sites update their editors.

---

*Thank you for helping build the future of private, portable AI context!* 🚀

