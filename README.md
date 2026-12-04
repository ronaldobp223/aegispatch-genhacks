# AegisPatch

**Review the patch. Keep the proof.**

**[Try Live in Browser](https://ronaldobp223.github.io/aegispatch-genhacks/)** · **[Source Repository](https://github.com/ronaldobp223/aegispatch-genhacks)**

AegisPatch is a zero-backend browser workspace and Node.js CLI that audits Express releases for high-impact middleware misconfigurations, synthesizes deterministic AST edits, re-verifies the patched source, and exports **proof-carrying patches** (unified git diff, SHA-256 JSON receipt, SARIF 2.1.0 report, and PR review brief).

In the browser, the TypeScript compiler and symbol binder run inside an isolated **Web Worker**—proprietary source files never leave your device.

```mermaid
flowchart LR
  A["Express Workspace\n(ESM / CommonJS / Router)"] --> B["TypeScript AST + Binder\n(Web Worker / CLI)"]
  B --> C["Deterministic Edits\n+ Line-Numbered Manual Queue"]
  C --> D["Re-Parse & Re-Audit\n+ Route Invariance Check"]
  D --> E["SHA-256 Change Receipt\n.patch · .sarif.json · PR .md"]
```

## Highlights

- **Privacy-first in-browser AST engine:** Resolves real `express`, `cors`, `express-session`, and `cookie-session` bindings across ES Modules (`import`) and CommonJS (`require()`), `express.Router()` instances, and path-mounted middleware (`app.use('/api', ...)`), ignoring shadowed local helpers.
- **Selective, re-verified patching:** Choose exactly which fixes fit your deployment profile (`Allowed dashboard origin` and `Body budget KB`). AegisPatch applies edits by AST byte offset, re-parses the updated code, repeats every rule, and verifies that recognized route declarations remain byte-for-byte unchanged.
- **Honest human & coding-agent boundaries:** Dynamic runtime expressions (such as `process.env.CORS_ORIGIN` or object spreads) are never rewritten blindly—they are isolated with exact `file:line` references in the UI, SARIF 2.1.0 report, and Markdown PR brief.
- **Live HTTP security & regression proof:** The checked-in `Workshop Notes` Express app verifies **10/10 live localhost HTTP contracts** against the exact SHA-256-matched multi-file patch—proving **4/4 adversarial probes blocked** and **6/6 legitimate user flows preserved**.

## Supported Security Rules

| Rule | CWE | Recognized Configuration | Verified AST Remediation |
| --- | --- | --- | --- |
| **CORS origin** (`cors-origin`) | CWE-942 | `cors()`, `cors({ origin: '*' })`, or `cors({ origin: true })` | Lock `origin` to the configured release origin |
| **JSON body size** (`json-limit`) | CWE-770 | `express.json({ limit })` above budget, or bare `express.json()` below 100 KB | Cap `limit` at the release budget |
| **Form body size** (`urlencoded-limit`) | CWE-770 | `express.urlencoded({ extended, limit })` above budget, or uncapped below 100 KB | Cap or insert `limit` at the release budget |
| **Static dotfiles** (`static-dotfiles`) | CWE-538 | `express.static(dir, { dotfiles: 'allow' })` | Set `dotfiles: 'ignore'` |
| **Session cookie** (`session-cookie`) | CWE-1004 | `session({ ..., cookie: { httpOnly: false } })` | Set `httpOnly: true` |

## Quickstart

Requires **Node.js 20+** (tested on Node 20, 22, and 24) and npm.

```sh
npm ci
npm run dev
```

Open `http://localhost:5173`:

1. **Workshop Notes:** Review the two-file Express release (`api/app.mjs` and `api/assets.mjs`), press `[` / `]` to jump across findings, click **Verify selected fixes**, and inspect the `4 → 0` receipt and `10/10` live HTTP verification matrix.
2. **Legacy Router (CJS):** Inspect CommonJS `require()`, `express.Router()`, `httpOnly: false` session cookies, `origin: true` reflection, and how dynamic `process.env` options are routed to **Manual review**.
3. **Configured API:** Lower **Body budget (KB)** from `100` to `64` and click **Review workspace** to test policy-driven tightening.
4. **Your workspace:** Import up to 20 `.js`/`.ts`/`.mjs`/`.cjs` files or an entire project folder, or paste code directly.

## CLI & CI Gate

Run the exact same verification engine in local scripts or CI pipelines:

```sh
# Audit a folder and fail CI if unpatched findings remain
npm run review -- examples/workshop-notes --origin https://dashboard.example.com --budget 100 --fail-on-findings

# Verify all deterministic fixes and export diff, SARIF 2.1.0, JSON receipt, and PR brief
npm run review -- examples/workshop-notes --verify-all \
  --patch aegispatch.patch \
  --sarif aegispatch.sarif.json \
  --receipt aegispatch.receipt.json \
  --brief aegispatch-review.md
```

## Reproduce All Tests & Live HTTP Contracts

```sh
npm run typecheck
npm test
npm run test:contracts
npm run build
```

`npm run test:contracts` boots both the unpatched and patched `Workshop Notes` Express servers on ephemeral `127.0.0.1` ports, applies the generated unified diff (`aegispatch.patch`), asserts **4/4 security boundaries** (`ACAO: *` locked to dashboard origin, 140 KB JSON/form bodies rejected with `413`, and `/assets/.env.example` hidden with `404`), asserts **6/6 normal application routes**, and verifies the `SHA-256` digest displayed in the UI.

## License

Released under the [MIT License](./LICENSE).
