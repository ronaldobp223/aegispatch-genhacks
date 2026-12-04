import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { runCli } from '../scripts/cli.js';

test('CLI audits Workshop Notes, enforces CI gate when unpatched, and writes verified artifacts', async () => {
  const unpatched = await runCli(['examples/workshop-notes', '--fail-on-findings']);
  assert.equal(unpatched.exitCode, 1);
  assert.match(unpatched.output, /Proposed fixes: 4/);

  const outDir = await mkdtemp(join(tmpdir(), 'aegispatch-cli-'));
  try {
    const patchFile = join(outDir, 'out.patch');
    const sarifFile = join(outDir, 'out.sarif.json');
    const briefFile = join(outDir, 'out.md');
    const receiptFile = join(outDir, 'out.receipt.json');

    const verified = await runCli([
      'examples/workshop-notes',
      '--verify-all',
      '--fail-on-findings',
      '--patch',
      patchFile,
      '--sarif',
      sarifFile,
      '--brief',
      briefFile,
      '--receipt',
      receiptFile,
    ]);

    assert.equal(verified.exitCode, 0);
    assert.match(verified.output, /Verified fixes: 4 → 0 findings/);
    assert.ok(verified.patchSha256);

    const sarif = JSON.parse(await readFile(sarifFile, 'utf8'));
    assert.equal(sarif.version, '2.1.0');
    assert.equal(sarif.runs[0].results.length, 0);

    const receipt = JSON.parse(await readFile(receiptFile, 'utf8'));
    assert.equal(receipt.patchSha256, verified.patchSha256);
    assert.equal(receipt.summary.after, 0);

    const brief = await readFile(briefFile, 'utf8');
    assert.ok(brief.includes(verified.patchSha256));
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
});
