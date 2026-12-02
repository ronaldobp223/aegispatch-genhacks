# GenHacks submission · AegisPatch

- Track **AI, Agentic Systems, Cybersecurity, and Dev Tools**
- Tagline **Review Express releases and verify every selected fix**
- Built with **React, TypeScript, Vite, Web Workers, Express, Lucide, jsdiff**
- AI assistance **OpenAI Codex assisted with implementation, tests, demo production, and this submission. UI/UX Pro Max informed the workflow, layout, and keyboard interactions.**

## Inspiration

A student team about to deploy an Express app needs to check several settings scattered across files. Even when fixes are small, the reviewer still has to decide which ones fit the deployment and whether the usual user flows still work.

## What it does

AegisPatch checks Express middleware across a browser workspace. Select a dashboard origin and a JSON budget, inspect the exact source lines, and choose the fixes to include. The worker parses the updated copies, repeats the rules, and checks text preservation for recognized routes. One workspace patch and a JSON receipt carry the results into code review.

## How we built it

A browser worker uses the TypeScript compiler to establish bindings for Express and CORS and propose changes at precise source offsets. The workspace handles each file independently and points to dynamic configuration or invalid syntax for manual review. Files and patches remain in the browser.

## Evidence

Workshop Notes is a runnable Express example with two source files. The demonstration applies AegisPatch's exported patch and verifies six legitimate HTTP requests against the original and updated app, including creating a note from the dashboard and serving a public static asset. The dashboard checks the patch's SHA-256 before showing the recorded runtime evidence. Running `npm run test:contracts` reproduces the results.

## What we learned

Reviewers need to know what was verified and what still needs human attention. File-specific syntax errors, line-numbered manual review, and a patch-specific test record make these boundaries visible.

## Demo path

Open **Workshop Notes**, switch from `api/app.mjs` to `api/assets.mjs`, then choose **Verify selected fixes**. Show the **3 → 0** result, the two-file patch, and the **6/6** request matrix. Finish in **Your workspace** to show file import and the adjustable release profile.
