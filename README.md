# AegisPatch

Review Express configuration, verify selected fixes, and export the evidence for code review. AegisPatch runs the review in a browser worker and keeps the source and generated patch in the current page session.

## Run locally

Use Node.js 24 and npm.

```sh
npm ci
npm run dev
```

Open http://localhost:5173. **Workshop API** opens with three proposed fixes. Select a finding to see the source line and the proposed replacement. Uncheck any change that does not fit the deployment, then choose **Verify selected fixes** to inspect the diff and download the patch, updated file, or JSON receipt.

**Configured API** shows a comparison with three explicit settings and zero findings in the review profile. Use **Paste source** for a single JavaScript or TypeScript file with ES module imports.

## What the review covers

| Check | Recognized shape | Proposed change |
| --- | --- | --- |
| CORS origin | `app.use(cors())` or an explicit wildcard in an inline options object | Use the dashboard origin entered in the workspace |
| JSON size | `app.use(express.json(...))` with a literal limit above 100 KB | Cap the parser at 100 KB for this profile |
| Static dotfiles | `app.use(express.static(...))` with the literal option `dotfiles: 'allow'` | Set `dotfiles: 'ignore'` |

The rules follow default imports and top-level `const` Express app declarations. They inspect standalone middleware calls and flag ambiguous options, such as spread properties or environment values, for manual review. The 100 KB cap and single dashboard origin are deployment assumptions. CORS controls browser access to responses and works alongside server-side authorization.

## How verification works

1. The TypeScript compiler parses the file and resolves the Express and CORS bindings.
2. Each finding records a location and a proposed edit. The worker applies selected edits to a separate copy.
3. The worker parses the changed copy again, repeats the same rules, and checks that recognized route declarations retain their original text.
4. The browser renders the unified diff and a receipt with the before-and-after counts and the number of settings that still need manual review.

The receipt records static checks for the supported shapes. Runtime behavior, framework alternatives, and settings across files are outside this review.

## Development and build

```sh
npm run typecheck
npm test
npm run build
npm start
```

Vite builds a static site into `dist/`. React and Lucide render the workspace, the TypeScript compiler runs in a Web Worker, and the `diff` library writes unified patches. The app requires no API keys or backend. The production build loads only its own assets.
