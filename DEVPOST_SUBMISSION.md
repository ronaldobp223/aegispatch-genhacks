# GenHacks submission · AegisPatch

- Project name **AegisPatch**
- Tagline **Verify Express configuration fixes in your browser**
- Track **AI, Agentic Systems, Cybersecurity, and Dev Tools**
- Built with **React, TypeScript, Vite, Web Workers, Lucide, jsdiff**
- AI assistance **OpenAI Codex assisted with implementation, tests, the demo and this submission. UI/UX Pro Max informed the workspace layout, interaction states and responsive design.**

## Project description

### Inspiration

A student team is about to deploy its Express app. A code review points out permissive CORS, a large JSON body limit, and an explicit setting that serves dotfiles. Each suggestion is easy to read. The harder part is seeing exactly what will change and what was checked before merging.

### What it does

AegisPatch reviews those three settings in a single JavaScript or TypeScript file. It highlights the original line, previews a proposed change, and lets the reviewer choose which fixes apply to their deployment. It then parses the updated copy, checks the settings again, and compares recognized route declarations with the original file. The reviewer can take the unified patch, updated source, and JSON receipt to a pull request.

### How we built it

React renders the workspace. A Web Worker runs the TypeScript compiler so review happens locally, away from the interface thread. The engine uses compiler bindings to distinguish Express and CORS imports from similarly named local helpers. Each proposed fix edits a specific range, preserving surrounding code. The second review reports how many findings remain and how many settings require manual review.

### Challenges

Dynamic options and spread properties can override what appears in a literal. The reviewer surfaces those configurations for manual review. We scoped the receipt to syntax, the three supported rules, and text preservation for recognized route declarations so its claims match its evidence.

### Accomplishments

Workshop API demonstrates three proposed edits, zero remaining profile findings after verification, and two unchanged route declarations. Configured API exercises the same rules and produces zero proposed edits. An automated test applies the actual downloadable patch and compares its output with the verified source.

### What we learned

A small, precise review profile can make a configuration change easier to evaluate. Reporting the boundaries of each check makes the receipt useful to someone reviewing a patch later.

### What's next

Let teams write profiles for more Express deployment settings and compare findings across multiple files.

## Video beats

| Time | On screen | Show the evidence |
| --- | --- | --- |
| 0:00–0:13 | Workshop API and findings | Introduce a release check for a student-built Express app. |
| 0:13–0:26 | Select the JSON size finding | Show the exact line and preview moving from 8 MB to 100 KB. |
| 0:26–0:39 | Verify selected fixes | Read the actual additions and removals in the unified diff. |
| 0:39–0:52 | Change receipt | Show 0 remaining findings, 2 preserved route declarations, and the downloads. |
| 0:52–1:10 | Configured API and Paste source | Show the comparison file, the privacy model, and the scope of the static check. |

## Submission fields

The [GenHacks Devpost page](https://genhacks-open.devpost.com/) requires a code link, one chosen track, all teammates, and a video no longer than three minutes on YouTube or Vimeo with embedding enabled. The official deadline is **27 December 2026 at 05:00 in Vietnam** (26 December at 17:00 Eastern). The [official rules](https://genhacks-open.devpost.com/rules) require that work on the project began within the competition window and that external libraries, templates, APIs and AI tools are disclosed.
