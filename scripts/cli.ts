import { createHash } from 'node:crypto';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  defaultBudget,
  defaultOrigin,
  rules,
  sourceLimit,
  workspaceFileLimit,
  type SourceFile,
} from '../src/review/model.js';
import {
  workspaceBrief,
  workspacePatch,
  workspaceReceipt,
  workspaceSarif,
  workspaceSummary,
} from '../src/review/receipt.js';
import { reviewWorkspace } from '../src/review/workspace.js';

const sourceExtensions = /\.[cm]?[jt]sx?$/i;
const ignoredFolders = new Set(['node_modules', '.git', 'dist', 'coverage', 'submission']);

async function collectFiles(targetPath: string, rootDir: string, acc: SourceFile[]) {
  const info = await stat(targetPath);
  if (info.isDirectory()) {
    const entries = await readdir(targetPath, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (ignoredFolders.has(entry.name.toLowerCase()) || entry.name.startsWith('.contract-')) continue;
      await collectFiles(join(targetPath, entry.name), rootDir, acc);
    }
    return;
  }
  if (!sourceExtensions.test(targetPath) || info.size > sourceLimit * 4) return;
  const rel = relative(rootDir, targetPath).replace(/\\/g, '/');
  const source = await readFile(targetPath, 'utf8');
  if (source.length <= sourceLimit && acc.length < workspaceFileLimit) {
    acc.push({ filename: rel || targetPath.split(/[\\/]/).at(-1)!, source });
  }
}

export async function runCli(argv: string[]) {
  let target = 'examples/workshop-notes';
  let origin = defaultOrigin;
  let budgetKb = defaultBudget;
  let verifyAll = false;
  let failOnFindings = false;
  let patchOut = '';
  let receiptOut = '';
  let sarifOut = '';
  let briefOut = '';

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--origin' && argv[i + 1]) {
      origin = argv[++i];
    } else if (arg === '--budget' && argv[i + 1]) {
      budgetKb = Number(argv[++i]);
    } else if (arg === '--verify-all') {
      verifyAll = true;
    } else if (arg === '--fail-on-findings') {
      failOnFindings = true;
    } else if (arg === '--patch' && argv[i + 1]) {
      patchOut = argv[++i];
    } else if (arg === '--receipt' && argv[i + 1]) {
      receiptOut = argv[++i];
    } else if (arg === '--sarif' && argv[i + 1]) {
      sarifOut = argv[++i];
    } else if (arg === '--brief' && argv[i + 1]) {
      briefOut = argv[++i];
    } else if (!arg.startsWith('--')) {
      target = arg;
    }
  }

  const resolved = resolve(target);
  const info = await stat(resolved);
  const rootDir = info.isDirectory() ? resolved : resolve(resolved, '..');
  const files: SourceFile[] = [];
  await collectFiles(resolved, rootDir, files);

  const initial = reviewWorkspace({ files, origin, budgetKb });
  const selected = verifyAll
    ? Object.fromEntries(
        initial.files.flatMap((f) => ('result' in f && f.result.findings.length > 0 ? [[f.filename, f.result.findings.map((x) => x.id)]] : [])),
      )
    : undefined;

  const review = selected && Object.keys(selected).length > 0
    ? reviewWorkspace({ files, origin, budgetKb, selected })
    : initial;

  const summary = workspaceSummary(review);
  const patch = workspacePatch(review);
  const patchSha256 = patch
    ? createHash('sha256').update(patch.replace(/\r\n/g, '\n')).digest('hex')
    : undefined;

  if (patchOut) await writeFile(patchOut, patch);
  if (receiptOut) await writeFile(receiptOut, JSON.stringify(workspaceReceipt(review, patchSha256), null, 2) + '\n');
  if (sarifOut) await writeFile(sarifOut, JSON.stringify(workspaceSarif(review), null, 2) + '\n');
  if (briefOut) await writeFile(briefOut, workspaceBrief(review, patchSha256));

  const lines: string[] = [
    `AegisPatch CLI · Profile: origin=${review.origin} budget=${review.budgetKb}KB`,
    `Files reviewed: ${review.files.length - summary.unreadable}/${review.files.length} · Settings checked: ${summary.inspected} · Routes preserved: ${summary.routes}`,
    summary.patched > 0
      ? `Verified fixes: ${summary.before} → ${summary.after} findings (${summary.patched} files patched, sha256=${patchSha256?.slice(0, 12)}…)`
      : `Proposed fixes: ${summary.before} · Manual review: ${summary.manual}`,
  ];

  for (const file of review.files) {
    if ('error' in file) {
      lines.push(`  [ERROR]  ${file.filename} — ${file.error}`);
      continue;
    }
    for (const finding of file.result.findings) {
      const verified = file.receipt?.selected.includes(finding.id) ? 'VERIFIED' : 'PROPOSED';
      lines.push(`  [${verified}] ${file.filename}:${finding.line} ${rules[finding.rule].label} (${rules[finding.rule].cwe}): ${finding.before} -> ${finding.after}`);
    }
    for (const manual of file.result.manual) {
      lines.push(`  [MANUAL]   ${file.filename}:${manual.line} ${rules[manual.rule].label} (${rules[manual.rule].cwe})`);
    }
  }

  return {
    exitCode: failOnFindings && (summary.after > 0 || summary.unreadable > 0) ? 1 : 0,
    output: lines.join('\n'),
    review,
    patchSha256,
  };
}

const isMain = Boolean(process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url)));

if (isMain) {
  const { exitCode, output } = await runCli(process.argv.slice(2));
  console.log(output);
  process.exitCode = exitCode;
}
