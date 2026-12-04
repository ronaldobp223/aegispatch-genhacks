# GenHacks Open Submission · AegisPatch

## Quick Copy-Paste Fields for Devpost

- **Project Name:** AegisPatch
- **Tagline (Elevator Pitch):** Browser-native & CLI Express security review with AST-verified, proof-carrying patches.
- **Track:** AI, Agentic Systems, Cybersecurity, and Dev Tools
- **Built With:** `typescript`, `react`, `vite`, `web-workers`, `express`, `node.js`, `sarif`, `ast`

---

## Inspiration

Student builders and fast-moving teams—especially when pairing with AI coding assistants—ship Express backends quickly, often inheriting permissive middleware defaults across multiple files: `cors({ origin: '*' })`, oversized `express.json()` and `express.urlencoded()` parser limits, `dotfiles: 'allow'` on static asset folders, and `httpOnly: false` session cookies.

Traditional regex linters produce noisy warnings without safe diffs, while cloud scanners require uploading private source code. We built **AegisPatch** so a team preparing a release can review Express configuration locally, select the exact fixes that match their deployment profile, and merge a patch backed by static AST and HTTP contract proof.

## What it does

AegisPatch is a zero-backend browser workbench and Node.js CLI for pre-release Express configuration hardening:

1. **Multi-file browser & CLI workspace:** Review built-in showcases, paste snippets, import up to 20 `.js`/`.ts`/`.mjs`/`.cjs` files or a full project directory in the browser, or run `npm run review` in CI.
2. **Policy-driven AST configuration rules:** Set your deployment profile (`Allowed dashboard origin` and `Body budget KB`) and check 5 Express middleware rules mapped to CWE identifiers (`CWE-942` CORS origin, `CWE-770` JSON size, `CWE-770` URL-encoded form size, `CWE-538` static dotfiles, and `CWE-1004` `httpOnly` session cookies) across ESM `import`, CommonJS `require()`, `express.Router()`, and path-mounted middleware.
3. **Closed-loop AST verification:** When you click **Verify selected fixes**, AegisPatch applies byte-offset AST edits, re-parses every updated file with the TypeScript compiler, repeats all rules (`4 → 0`), and confirms that recognized route declarations remain unchanged.
4. **Proof-carrying exports & agent handoff:** Export a git-ready unified diff (`aegispatch.patch`), a `SHA-256` JSON receipt (`aegispatch.receipt.json`), a **SARIF 2.1.0** report (`aegispatch.sarif.json`), and a **Markdown PR Review Brief** (`aegispatch-review.md`) that lists verified edits alongside exact `file:line` pointers for dynamic `process.env` settings needing human or coding-agent review.

## How we built it

- **In-browser TypeScript Compiler & Symbol Binder:** A dedicated Vite Web Worker runs `ts.createProgram` and `TypeChecker` entirely in memory. Symbol resolution distinguishes genuine `express`, `cors`, and `express-session` bindings from shadowed local functions while keeping source code 100% client-side.
- **Deterministic byte-offset patching & `jsdiff`:** Edits are sorted and applied in reverse offset order to preserve comments, formatting, and adjacent middleware options, then serialized as standard multi-file unified diffs.
- **Live HTTP contract harness (`scripts/verify-workshop.ts`):** Applies the exported unified patch to the runnable two-file Express example (`examples/workshop-notes`), boots both original and patched apps on `127.0.0.1`, verifies **10 HTTP policy & regression checks**, and binds the recorded results to the UI via Web Crypto `SHA-256` verification.
- **Companion CLI (`scripts/cli.ts`):** Reuses the same `reviewWorkspace` engine so CI pipelines can gate pull requests with `--fail-on-findings` and emit SARIF 2.1.0 artifacts.

## Runtime Contract Evidence

Running `npm run test:contracts` verifies both policy limits and normal user flows on `Workshop Notes` (`4 → 0` findings):

- **4/4 Policy limits verified:** Confirms the patched app scopes `Access-Control-Allow-Origin` to the configured dashboard origin, enforces the 100 KB cap on both JSON and URL-encoded parsers (`413`), and sets static dotfile handling to `ignore` (`404`).
- **6/6 Legitimate user flows preserved:** Health check, listing notes, creating notes via JSON from the dashboard, creating notes via HTML form, serving `/assets/welcome.txt`, and `/assets/status` all continue passing without regression.

## Challenges we ran into

- **Safe static boundaries vs. dynamic configuration:** Real Express apps mix literal options (`limit: '8mb'`) with runtime environment variables (`origin: process.env.CORS_ORIGIN`) and object spreads. Instead of guessing and breaking deployments, we designed the AST analyzer to auto-patch deterministic literals while routing ambiguous expressions to a line-numbered manual review queue.
- **Supporting both ESM and CommonJS idioms cleanly:** Express codebases split between `import express from 'express'` and `const express = require('express')`, plus sub-apps and `express.Router()` mounts. Using TypeScript's symbol binder unified all of these idioms cleanly.
- **Verifying zero regressions alongside configuration changes:** Static diffs alone can look right while breaking routes. Building the SHA-256-verified `10/10` HTTP contract harness connected browser review directly to real Express runtime behavior.

## Accomplishments that we're proud of

- Zero-backend, zero-API-key configuration workbench running full TypeScript AST binding in the browser.
- Closed-loop verification guaranteeing syntax validity, rule completion, and route preservation on every exported patch.
- Complete developer workflow: keyboard navigation (`[` / `]`), clipboard diff copy, SARIF 2.1.0, PR Markdown brief, Node CLI, and automated GitHub Pages deployment.

## What we learned

Reviewers trust automated configuration patches when the tool clearly separates **what was statically verified, what routes stayed untouched, and what dynamic settings still require human review**.

## What's next for AegisPatch

- Cross-file symbol tracing for shared configuration modules (`import { corsOptions } from './config.js'`).
- Additional Express 5, Fastify, and Hono middleware rules (`helmet` headers, rate-limiting budgets, and `trust proxy` checks).
- Native GitHub Action PR comments powered by the Markdown brief and SARIF 2.1.0 output.

## AI Assistance Disclosure

AI coding assistants (OpenAI Codex and Google Antigravity) assisted with TypeScript AST rule implementation, test authoring, UI workflow refinement, and demo production. All configuration rules, verification invariants, and HTTP contract checks are deterministically executed via `npm test` and `npm run test:contracts`.
