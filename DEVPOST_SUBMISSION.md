# GenHacks Open Submission · AegisPatch

## Quick Copy-Paste Fields for Devpost

- **Project Name:** AegisPatch
- **Tagline (Elevator Pitch):** Browser-native & CLI Express security review with AST-verified, proof-carrying patches.
- **Track:** AI, Agentic Systems, Cybersecurity, and Dev Tools
- **Built With:** `typescript`, `react`, `vite`, `web-workers`, `express`, `node.js`, `sarif`, `ast`, `cybersecurity`, `devtools`

---

## Inspiration

Student builders and fast-moving teams—especially when pairing with AI coding assistants—ship Express backends quickly, often inheriting permissive middleware defaults across multiple files: `cors({ origin: '*' })` or `origin: true` reflection, `express.json({ limit: '8mb' })`, uncapped `express.urlencoded()` form parsers, `dotfiles: 'allow'` on static directories, and `httpOnly: false` session cookies.

Traditional regex linters flood developers with noisy warnings without producing safe patches, while cloud LLM scanners require uploading private source code and risk breaking application routes. We built **AegisPatch** so a team preparing a release can audit their Express workspace locally, choose the exact fixes that match their deployment policy, and merge a patch backed by cryptographic and runtime proof.

## What it does

AegisPatch is a zero-backend browser workbench and Node.js CLI for pre-release Express security hardening:

1. **Multi-file browser & CLI workspace:** Review built-in showcases, paste snippets, import up to 20 `.js`/`.ts`/`.mjs`/`.cjs` files or a full project directory in the browser, or run `npm run review` in CI.
2. **Policy-driven AST security checks:** Set your release profile (`Allowed dashboard origin` and `Body budget KB`) and check 5 high-impact Express middleware rules mapped to CWEs (`CWE-942` CORS origin, `CWE-770` JSON size, `CWE-770` URL-encoded form size, `CWE-538` static dotfiles, and `CWE-1004` `httpOnly` session cookies) across ESM `import`, CommonJS `require()`, `express.Router()`, and path-mounted middleware.
3. **Closed-loop AST verification:** When you select fixes and click **Verify selected fixes**, AegisPatch applies precise byte-offset AST edits, re-parses every updated file with the TypeScript compiler, re-runs all rules (`4 → 0`), and confirms that recognized route declarations remain unchanged.
4. **Proof-carrying exports & agent handoff:** Export a git-ready unified diff (`aegispatch.patch`), a `SHA-256` JSON receipt (`aegispatch.receipt.json`), a **SARIF 2.1.0** report (`aegispatch.sarif.json`) for GitHub Code Scanning, and a **Markdown PR Review Brief** (`aegispatch-review.md`) that lists verified edits alongside exact `file:line` pointers for dynamic `process.env` settings needing human or coding-agent review.

## How we built it

- **In-browser TypeScript Compiler & Symbol Binder:** A dedicated Vite Web Worker runs `ts.createProgram` and `TypeChecker` entirely in memory with a virtual filesystem host. Symbol resolution distinguishes genuine `express`, `cors`, and `express-session` bindings from shadowed local functions while keeping proprietary code 100% client-side.
- **Deterministic byte-offset patching & `jsdiff`:** Edits are sorted and spliced in reverse offset order to preserve comments, formatting, and adjacent middleware properties, then serialized as standard multi-file unified diffs.
- **Live localhost HTTP contract harness (`scripts/verify-workshop.ts`):** Applies the exported unified patch to a runnable two-file Express application (`examples/workshop-notes`), boots both unpatched and patched servers on `127.0.0.1`, runs **10 live HTTP probes**, and binds the recorded results to the UI via Web Crypto `SHA-256` verification.
- **Shared CLI (`scripts/cli.ts`):** Reuses the exact same `reviewWorkspace` core so CI pipelines can gate pull requests with `--fail-on-findings` and emit SARIF 2.1.0 artifacts.

## Live Security & Regression Evidence

Running `npm run test:contracts` verifies both sides of the exported `Workshop Notes` patch (`4 → 0` findings):

- **4/4 Security boundaries enforced after patching:**
  - Untrusted cross-origin read (`Origin: https://untrusted.example`): `ACAO: * (open)` → `Locked to https://dashboard.example.com`
  - Oversized 140 KB JSON payload (`POST /notes`): `400 parsed` → `413 Payload Too Large`
  - Oversized 140 KB form payload (`POST /notes`): `400 parsed` → `413 Payload Too Large`
  - Hidden dotfile probe (`GET /assets/.env.example`): `200 exposed` → `404 hidden`
- **6/6 Legitimate user flows preserved:** Health check, listing notes, creating notes via JSON from the allowed dashboard, creating notes via HTML form, serving `/assets/welcome.txt`, and `/assets/status` all continue passing without regression.

## Challenges we ran into

- **Safe static boundaries vs. dynamic configuration:** Real Express apps mix literal options (`limit: '8mb'`) with runtime environment variables (`origin: process.env.CORS_ORIGIN`) and object spreads. Instead of guessing and breaking production deployments, we designed the AST analyzer to auto-patch deterministic literals while routing ambiguous expressions to a line-numbered manual/agent review queue.
- **Supporting both ESM and CommonJS idioms cleanly:** Student and legacy Express codebases split evenly between `import express from 'express'` and `const express = require('express')`, plus sub-apps and `express.Router()` mounts. Using TypeScript's symbol binder let us unify all of these idioms without brittle regexes.
- **Proving patches neither under-fix nor over-block:** Static diffs alone can look convincing while breaking real routes or failing to block an exploit. Building the SHA-256-verified `10/10` adversarial + regression HTTP harness bridged static browser review and real Express runtime behavior.

## Accomplishments that we're proud of

- Zero-backend, zero-API-key security workbench that runs full TypeScript AST binding in the browser in milliseconds.
- Closed-loop verification that guarantees syntax validity, rule elimination, and route invariance on every exported patch.
- End-to-end developer ergonomics: keyboard navigation (`[` / `]`), clipboard diff copy, SARIF 2.1.0, PR Markdown brief, Node CLI, and GitHub Pages CI workflow.

## What we learned

Developers trust automated security fixes only when the tool shows **what changed, what stayed untouched, and what still needs human judgment**. Pairing deterministic AST edits with explicit manual-review boundaries and SHA-256 receipts makes security reviews faster and safer.

## What's next for AegisPatch

- Cross-file symbol tracing for shared configuration modules (`import { corsOptions } from './config.js'`).
- Additional Express 5, Fastify, and Hono middleware rules (`helmet` CSP headers, rate-limiting budgets, and `trust proxy` validation).
- Native GitHub Action annotation comments using the generated PR brief and SARIF 2.1.0 report.

## AI Assistance Disclosure

AI coding assistants (OpenAI Codex and Google Antigravity) assisted with TypeScript AST rule expansion, test authoring, UI refinement, and submission packaging. All security rules, verification invariants, and live Express HTTP contract tests are deterministically executed and verified via `npm test` and `npm run test:contracts`.
