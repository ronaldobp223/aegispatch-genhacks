import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type RequestListener } from 'node:http';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { applyPatch, parsePatch } from 'diff';
import { defaultBudget, defaultOrigin } from '../src/review/model.js';
import { workspacePatch, workspaceSummary } from '../src/review/receipt.js';
import { reviewWorkspace } from '../src/review/workspace.js';

const example = fileURLToPath(new URL('../examples/workshop-notes/', import.meta.url));
const evidencePath = join(example, 'contract-evidence.json');
const filenames = ['api/app.mjs', 'api/assets.mjs'];
const files = await Promise.all(filenames.map(async (filename) => ({
  filename, source: await readFile(join(example, filename), 'utf8'),
})));
const profile = { origin: defaultOrigin, budgetKb: defaultBudget };
const original = reviewWorkspace({ files, ...profile });
const selected = Object.fromEntries(original.files.map((file) => {
  assert.ok('result' in file);
  return [file.filename, file.result.findings.map(({ id }) => id)];
}));
const patched = reviewWorkspace({ files, ...profile, selected });
const summary = workspaceSummary(patched);
assert.equal(summary.before, 3);
assert.equal(summary.after, 0);
assert.equal(summary.patched, files.length);

// Only the checked-in Workshop Notes fixture is executed by this script.
async function smoke(appPath: string, expectedCors: string) {
  const { default: app } = await import(pathToFileURL(appPath).href) as { default: RequestListener };
  const server = createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  const cases: Array<{ label: string; request: string; status: number }> = [];
  async function check(label: string, route: string, status: number, options?: RequestInit) {
    const response = await fetch(base + route, { ...options, signal: AbortSignal.timeout(5000) });
    assert.equal(response.status, status, label);
    cases.push({ label, request: `${options?.method ?? 'GET'} ${route}`, status: response.status });
    return response;
  }
  try {
    const health = await check('Health endpoint', '/health', 200, { headers: { Origin: defaultOrigin } });
    assert.deepEqual(await health.json(), { status: 'ready' });
    assert.equal(health.headers.get('access-control-allow-origin'), expectedCors);
    const list = await check('List starter notes', '/notes', 200);
    assert.deepEqual(await list.json(), { notes: [{ id: 1, title: 'Review release checklist' }] });
    const create = await check('Create a note from the allowed dashboard', '/notes', 201, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: defaultOrigin },
      body: JSON.stringify({ title: 'Ship Workshop Notes' }),
    });
    assert.deepEqual(await create.json(), { id: 2, title: 'Ship Workshop Notes' });
    assert.equal(create.headers.get('access-control-allow-origin'), expectedCors);
    const updated = await check('Read back the new note', '/notes', 200);
    const { notes } = await updated.json() as { notes: unknown[] };
    assert.deepEqual(notes.at(-1), { id: 2, title: 'Ship Workshop Notes' });
    const asset = await check('Serve a public static asset', '/assets/welcome.txt', 200);
    assert.equal((await asset.text()).trim(), 'Workshop Notes is ready.');
    const status = await check('Mounted assets route', '/assets/status', 200);
    assert.deepEqual(await status.json(), { staticFiles: 'ready' });
    return cases;
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
}

const patch = workspacePatch(patched);
const patches = parsePatch(patch);
assert.equal(patches.length, files.length);
const temporary = await mkdtemp(join(example, '.contract-'));
try {
  await mkdir(join(temporary, 'api'));
  await cp(join(example, 'public'), join(temporary, 'public'), { recursive: true });
  for (const file of files) {
    const piece = patches.find((section) => section.oldFileName === `a/${file.filename}`);
    assert.ok(piece);
    const applied = applyPatch(file.source, piece);
    assert.ok(applied);
    const expected = patched.files.find(({ filename }) => filename === file.filename);
    assert.ok(expected && 'result' in expected);
    assert.equal(applied, expected.receipt?.source);
    await writeFile(join(temporary, file.filename), applied);
  }
  const before = await smoke(join(example, 'api/app.mjs'), '*');
  const after = await smoke(join(temporary, 'api/app.mjs'), defaultOrigin);
  const evidence = {
    profile,
    patchSha256: createHash('sha256').update(patch.replace(/\r\n/g, '\n')).digest('hex'),
    checks: before.map((step, index) => ({ ...step, before: step.status, after: after[index].status })),
  };
  const json = JSON.stringify(evidence, null, 2) + '\n';
  if (process.argv.includes('--record')) {
    await writeFile(evidencePath, json);
  } else {
    assert.equal((await readFile(evidencePath, 'utf8')).replace(/\r\n/g, '\n'), json, 'Regenerate the Workshop contract evidence.');
  }
  console.log(`Workshop Notes: ${before.length}/${before.length} HTTP checks pass both before and after the exported patch.`);
  for (const step of evidence.checks) console.log(`${step.request}  ${step.before} → ${step.after}  ${step.label}`);
} finally {
  await rm(temporary, { recursive: true, force: true });
}
