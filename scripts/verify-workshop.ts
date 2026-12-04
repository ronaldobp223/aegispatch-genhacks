process.env.NODE_ENV = 'test';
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
const files = await Promise.all(
  filenames.map(async (filename) => ({
    filename,
    source: await readFile(join(example, filename), 'utf8'),
  })),
);

const profile = { origin: defaultOrigin, budgetKb: defaultBudget };
const original = reviewWorkspace({ files, ...profile });
const selected = Object.fromEntries(
  original.files.map((file) => {
    assert.ok('result' in file);
    return [file.filename, file.result.findings.map(({ id }) => id)];
  }),
);
const patched = reviewWorkspace({ files, ...profile, selected });
const summary = workspaceSummary(patched);
assert.equal(summary.before, 4);
assert.equal(summary.after, 0);
assert.equal(summary.patched, files.length);

interface LegitimateStep {
  label: string;
  request: string;
  status: number;
}

interface SecurityOutcome {
  corsUntrusted: string;
  oversizedJsonStatus: number;
  oversizedFormStatus: number;
  dotfileStatus: number;
}

// Only the checked-in Workshop Notes fixture is executed by this script.
async function smoke(appPath: string, mode: 'before' | 'after') {
  const expectedCors = mode === 'before' ? '*' : defaultOrigin;
  const { default: app } = (await import(pathToFileURL(appPath).href)) as { default: RequestListener };
  const server = createServer(app);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const base = `http://127.0.0.1:${address.port}`;
  const cases: LegitimateStep[] = [];

  async function check(label: string, route: string, status: number, options?: RequestInit) {
    const response = await fetch(base + route, { ...options, signal: AbortSignal.timeout(5000) });
    assert.equal(response.status, status, `${mode}: ${label}`);
    cases.push({ label, request: `${options?.method ?? 'GET'} ${route}`, status: response.status });
    return response;
  }

  try {
    // 1. Security boundary probes
    const untrustedOrigin = 'https://untrusted.example';
    const corsProbe = await fetch(`${base}/notes`, {
      headers: { Origin: untrustedOrigin },
      signal: AbortSignal.timeout(5000),
    });
    const acao = corsProbe.headers.get('access-control-allow-origin') ?? 'none';
    if (mode === 'before') {
      assert.equal(acao, '*');
    } else {
      assert.equal(acao, defaultOrigin);
    }

    const oversizedPayload = 'x'.repeat(140 * 1024);
    const jsonProbe = await fetch(`${base}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: oversizedPayload }),
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(jsonProbe.status, mode === 'before' ? 400 : 413);

    const formProbe = await fetch(`${base}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `title=${oversizedPayload}`,
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(formProbe.status, mode === 'before' ? 400 : 413);

    const dotfileProbe = await fetch(`${base}/assets/.env.example`, {
      signal: AbortSignal.timeout(5000),
    });
    assert.equal(dotfileProbe.status, mode === 'before' ? 200 : 404);

    // 2. Legitimate application regression flows
    const health = await check('Health endpoint', '/health', 200, { headers: { Origin: defaultOrigin } });
    assert.deepEqual(await health.json(), { status: 'ready' });
    assert.equal(health.headers.get('access-control-allow-origin'), expectedCors);

    const list = await check('List starter notes', '/notes', 200);
    assert.deepEqual(await list.json(), { notes: [{ id: 1, title: 'Review release checklist' }] });

    const createJson = await check('Create a note via JSON from dashboard', '/notes', 201, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: defaultOrigin },
      body: JSON.stringify({ title: 'Ship Workshop Notes' }),
    });
    assert.deepEqual(await createJson.json(), { id: 2, title: 'Ship Workshop Notes' });
    assert.equal(createJson.headers.get('access-control-allow-origin'), expectedCors);

    const createForm = await check('Create a note via HTML form', '/notes', 201, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'title=Verify+form+budget',
    });
    assert.deepEqual(await createForm.json(), { id: 3, title: 'Verify form budget' });

    const asset = await check('Serve a public static asset', '/assets/welcome.txt', 200);
    assert.equal((await asset.text()).trim(), 'Workshop Notes is ready.');

    const status = await check('Mounted assets status route', '/assets/status', 200);
    assert.deepEqual(await status.json(), { staticFiles: 'ready' });

    const security: SecurityOutcome = {
      corsUntrusted: acao === '*' ? 'ACAO: * (open)' : `Locked to ${acao}`,
      oversizedJsonStatus: jsonProbe.status,
      oversizedFormStatus: formProbe.status,
      dotfileStatus: dotfileProbe.status,
    };

    return { cases, security };
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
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
  const before = await smoke(join(example, 'api/app.mjs'), 'before');
  const after = await smoke(join(temporary, 'api/app.mjs'), 'after');

  const securityChecks = [
    {
      label: 'Untrusted cross-origin read',
      request: 'GET /notes (Origin: https://untrusted.example)',
      before: before.security.corsUntrusted,
      after: after.security.corsUntrusted,
    },
    {
      label: 'Oversized JSON body (140 KB)',
      request: 'POST /notes (application/json)',
      before: `${before.security.oversizedJsonStatus} parsed`,
      after: `${after.security.oversizedJsonStatus} rejected`,
    },
    {
      label: 'Oversized form body (140 KB)',
      request: 'POST /notes (x-www-form-urlencoded)',
      before: `${before.security.oversizedFormStatus} parsed`,
      after: `${after.security.oversizedFormStatus} rejected`,
    },
    {
      label: 'Hidden dotfile exposure probe',
      request: 'GET /assets/.env.example',
      before: `${before.security.dotfileStatus} exposed`,
      after: `${after.security.dotfileStatus} hidden`,
    },
  ];

  const evidence = {
    profile,
    patchSha256: createHash('sha256').update(patch.replace(/\r\n/g, '\n')).digest('hex'),
    securityChecks,
    checks: before.cases.map((step, index) => ({
      ...step,
      before: step.status,
      after: after.cases[index].status,
    })),
  };

  const json = JSON.stringify(evidence, null, 2) + '\n';
  if (process.argv.includes('--record')) {
    await writeFile(evidencePath, json);
  } else {
    assert.equal(
      (await readFile(evidencePath, 'utf8')).replace(/\r\n/g, '\n'),
      json,
      'Regenerate the Workshop contract evidence with --record.',
    );
  }

  const total = securityChecks.length + evidence.checks.length;
  console.log(`Workshop Notes: ${total}/${total} live HTTP security & regression checks verified.`);
  for (const item of securityChecks) {
    console.log(`[SECURITY]   ${item.request}  ${item.before} → ${item.after}`);
  }
  for (const step of evidence.checks) {
    console.log(`[REGRESSION] ${step.request}  ${step.before} → ${step.after}  ${step.label}`);
  }
} finally {
  await rm(temporary, { recursive: true, force: true });
}
