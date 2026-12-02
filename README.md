# AegisPatch

Review an Express release, export a workspace patch, and keep a receipt of the checks behind each change. Source files stay in the browser. The Workshop Notes showcase applies the exported patch to a running Express application and records before-and-after HTTP results.

## Try the release review

1. Open **Workshop Notes**. Its two source files contain three proposed fixes for CORS, JSON body size, and static dotfiles.
2. Inspect the original line and proposed edit in each file. Keep the changes that fit the release and select **Verify selected fixes**.
3. Download the workspace patch, individual updated files, or the JSON receipt. The built-in release shows **6/6 HTTP checks passed** when the generated patch matches the recorded test artifact.
4. Open **Your workspace** to paste source or import up to 20 JavaScript and TypeScript files. Importing a folder retains its relative paths for the exported patch.

## Run from source

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:5173. Use **Allowed dashboard origin** and **JSON budget (KB)** to set the release profile before reviewing.

| Check | Recognized configuration | Proposed change |
| --- | --- | --- |
| CORS origin | `app.use(cors())` or literal wildcard origin | Use the dashboard origin from the review profile |
| JSON budget | Literal JSON limit above the configured budget or a bare `express.json()` with a budget below the 100 KB default | Cap the parser at the configured budget |
| Static dotfiles | Literal `dotfiles: 'allow'` in inline static options | Set `dotfiles: 'ignore'` |

The worker reviews each file independently using default imports and top-level `const` Express app declarations. It flags ambiguous options for manual review with a line number and lists parse errors by file. The receipt reports syntax checks, rule results, and text preservation for recognized route declarations. Cross-file call tracing, dynamic settings, and runtime behavior in imported projects are outside the static review.

## Reproduce the Workshop Notes evidence

```sh
npm run typecheck
npm test
npm run test:contracts
npm run build
```

The contract script applies the exact exported patch to a copy of the checked-in example, then sends ordinary HTTP requests to the original and patched apps on localhost. It checks status codes, response data, and the allowed dashboard's CORS header. It records six passing flows across health, notes, and static assets, and compares the resulting patch hash with the evidence shown in the release demo.

Vite produces a static site in `dist/`. React and Lucide render the workspace. A Web Worker runs the TypeScript compiler, and jsdiff creates the downloadable patch. The project requires no backend or API keys to review source.
