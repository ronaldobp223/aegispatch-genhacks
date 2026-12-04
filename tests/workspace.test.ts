import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyPatch, parsePatch } from 'diff';
import { cases } from '../src/review/cases.js';
import { defaultBudget, defaultOrigin } from '../src/review/model.js';
import {
  workspaceBrief,
  workspacePatch,
  workspaceReceipt,
  workspaceSarif,
  workspaceSummary,
} from '../src/review/receipt.js';
import { reviewWorkspace } from '../src/review/workspace.js';

const request = {
  origin: defaultOrigin,
  budgetKb: defaultBudget,
  files: ['api/example.ts', 'assets/example.ts'].map((filename) => ({ filename, source: cases.workshop.source })),
};

test('keys matching source offsets by filename and makes a git-style multi-file patch', () => {
  const initial = reviewWorkspace(request);
  const selected = Object.fromEntries(
    initial.files.map((file) => {
      assert.ok('result' in file);
      return [file.filename, [file.result.findings[0].id]];
    }),
  );
  const reviewed = reviewWorkspace({ ...request, selected });
  assert.deepEqual(workspaceSummary(reviewed), {
    before: 6,
    after: 4,
    inspected: 6,
    manual: 0,
    routes: 4,
    patched: 2,
    unreadable: 0,
  });
  const sections = parsePatch(workspacePatch(reviewed));
  for (const file of reviewed.files) {
    assert.ok('result' in file && file.receipt);
    const section = sections.find((item) => item.oldFileName === `a/${file.filename}`);
    assert.ok(section);
    assert.equal(applyPatch(cases.workshop.source, section), file.receipt.source);
  }
  assert.equal(workspaceReceipt(reviewed, 'deadbeef').patchSha256, 'deadbeef');
});

test('exports SARIF 2.1.0 and Markdown PR brief with CWE metadata and manual review queue', () => {
  const reviewed = reviewWorkspace({
    origin: defaultOrigin,
    budgetKb: defaultBudget,
    files: [{ filename: cases.legacyRouter.filename, source: cases.legacyRouter.source }],
  });
  const sarif = workspaceSarif(reviewed);
  assert.equal(sarif.version, '2.1.0');
  assert.equal(sarif.runs[0].tool.driver.rules.length, 5);
  assert.equal(sarif.runs[0].results.length, 4); // 3 warnings + 1 manual note

  const file = reviewed.files[0];
  assert.ok('result' in file);
  const patched = reviewWorkspace({
    origin: defaultOrigin,
    budgetKb: defaultBudget,
    files: [{ filename: cases.legacyRouter.filename, source: cases.legacyRouter.source }],
    selected: { [file.filename]: file.result.findings.map((f) => f.id) },
  });
  const patchedSarif = workspaceSarif(patched);
  assert.equal(patchedSarif.runs[0].results.length, 1); // Only manual note remains

  const brief = workspaceBrief(patched, 'abc123def456');
  assert.ok(brief.includes('abc123def456'));
  assert.ok(brief.includes('Verified AST Fixes'));
  assert.ok(brief.includes('Manual & Agent Follow-Up Queue'));
  assert.ok(brief.includes('CWE-538'));
});

test('isolates invalid files and reports manual review locations', () => {
  const review = reviewWorkspace({
    ...request,
    files: [
      { filename: 'bad.ts', source: 'const =' },
      { filename: 'usable.mjs', source: cases.workshop.source.replace("origin: '*'", 'origin: process.env.WEB_ORIGIN') },
    ],
  });
  assert.match('error' in review.files[0] ? review.files[0].error : '', /^Line 1:/);
  const usable = review.files[1];
  assert.ok('result' in usable);
  assert.deepEqual(usable.result.manual, [{ rule: 'cors-origin', line: 6 }]);
  assert.equal(workspaceSummary(review).unreadable, 1);
});

test('validates filenames, duplicate paths and stale workspace selections', () => {
  assert.throws(() => reviewWorkspace({ ...request, files: [{ filename: '../app.ts', source: 'const x = 1;' }] }), /relative/);
  assert.throws(
    () => reviewWorkspace({ ...request, files: [request.files[0], { ...request.files[0], filename: 'API/example.ts' }] }),
    /unique/,
  );
  assert.throws(() => reviewWorkspace({ ...request, selected: { 'old.ts': ['json-limit:6'] } }), /workspace changed/);
});

test('uses the configured JSON budget and verifies an inserted default limit', () => {
  const source = cases.workshop.source.replace("express.json({ limit: '8mb' })", 'express.json()');
  const custom = { ...request, files: [{ filename: 'service.ts', source }], budgetKb: 64 };
  const [file] = reviewWorkspace(custom).files;
  assert.ok('result' in file);
  const finding = file.result.findings.find(({ rule }) => rule === 'json-limit');
  assert.ok(finding);
  const [verified] = reviewWorkspace({ ...custom, selected: { 'service.ts': [finding.id] } }).files;
  assert.ok('result' in verified && verified.receipt);
  assert.match(verified.receipt.source, /express\.json\(\{ limit: '64kb' \}\)/);
  assert.equal(verified.receipt.remaining, 2);
  assert.throws(() => reviewWorkspace({ ...custom, budgetKb: 0 }), /JSON budget/);
});
