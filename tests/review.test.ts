import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyPatch } from 'diff';
import { cases } from '../src/review/cases.js';
import { review } from '../src/review/engine.js';
import { defaultOrigin } from '../src/review/model.js';

const workshop = { ...cases.workshop, origin: defaultOrigin };

test('finds each supported Workshop setting with a source location', () => {
  const { result } = review(workshop);
  assert.deepEqual(
    result.findings.map(({ rule, line }) => [rule, line]),
    [
      ['cors-origin', 6],
      ['json-limit', 7],
      ['static-dotfiles', 8],
    ],
  );
  assert.equal(result.inspected, 3);
  assert.equal(result.unresolved, 0);
  assert.equal(result.routeCount, 2);
});

test('verifies a full patch and round-trips the downloadable diff', () => {
  const { result } = review(workshop);
  const { receipt } = review({ ...workshop, selected: result.findings.map(({ id }) => id) });
  assert.ok(receipt);
  assert.equal(receipt.remaining, 0);
  assert.equal(receipt.routesUnchanged, true);
  assert.equal(applyPatch(workshop.source, receipt.patch), receipt.source);
  assert.equal(review({ ...workshop, source: receipt.source }).result.findings.length, 0);
});

test('verifies only the selected edit and sorts work by source position', () => {
  const { result } = review(workshop);
  const { receipt } = review({ ...workshop, selected: [result.findings[1].id] });
  assert.ok(receipt);
  assert.equal(receipt.remaining, 2);
  assert.equal(receipt.source, workshop.source.replace("'8mb'", "'100kb'"));
});

test('recognizes the explicitly configured comparison case', () => {
  const { result } = review({ ...cases.configured, origin: defaultOrigin });
  assert.equal(result.findings.length, 0);
  assert.equal(result.unresolved, 0);
  assert.equal(result.inspected, 4);
});

test('audits CommonJS require, express.Router, path-mounted middleware, session cookies and urlencoded limits', () => {
  const request = { ...cases.legacyRouter, origin: defaultOrigin, budgetKb: 100 };
  const { result } = review(request);
  assert.deepEqual(
    result.findings.map(({ rule, line }) => [rule, line]),
    [
      ['cors-origin', 7],
      ['session-cookie', 8],
      ['urlencoded-limit', 9],
    ],
  );
  assert.deepEqual(result.manual, [{ rule: 'static-dotfiles', line: 10 }]);
  assert.equal(result.routeCount, 1);

  const { receipt } = review({ ...request, selected: result.findings.map(({ id }) => id) });
  assert.ok(receipt);
  assert.equal(receipt.remaining, 0);
  assert.equal(receipt.remainingUnresolved, 1);
  assert.equal(receipt.routesUnchanged, true);
  assert.match(receipt.source, /origin: "https:\/\/dashboard\.example\.com", credentials: true/);
  assert.match(receipt.source, /httpOnly: true/);
  assert.match(receipt.source, /limit: '100kb'/);
});

test('inserts limit into express.urlencoded({ extended: true }) when budget is below 100 KB', () => {
  const source = `import express, { urlencoded } from 'express';
export const app = express();
app.use('/forms', urlencoded({ extended: true }));
`;
  const request = { filename: 'forms.ts', source, origin: defaultOrigin, budgetKb: 64 };
  const { result } = review(request);
  assert.equal(result.findings.length, 1);
  assert.equal(result.findings[0].rule, 'urlencoded-limit');
  const { receipt } = review({ ...request, selected: [result.findings[0].id] });
  assert.ok(receipt);
  assert.match(receipt.source, /urlencoded\(\{ extended: true, limit: '64kb' \}\)/);
});

test('leaves dynamic and ambiguous options for manual review', () => {
  const source = workshop.source
    .replace("cors({ origin: '*' })", 'cors({ origin: process.env.CORS_ORIGIN })')
    .replace("limit: '8mb'", "limit: '8mb', ...overrides")
    .replace("dotfiles: 'allow'", "dotfiles: 'allow', dotfiles: 'ignore'");
  const { result } = review({ ...workshop, source });
  assert.equal(result.findings.length, 0);
  assert.equal(result.inspected, 3);
  assert.equal(result.unresolved, 3);
});

test('ignores similarly named local functions and preserves comments in real calls', () => {
  const source = `import express from 'express';
import dashboardCors from 'cors';
const api = express();
const cors = () => ({ origin: '*' });
api.use(cors());
api.use(dashboardCors(/* release profile */));
`;
  const request = { ...workshop, source, filename: 'config.js' };
  const { result } = review(request);
  assert.equal(result.findings.length, 1);
  const { receipt } = review({ ...request, selected: [result.findings[0].id] });
  assert.match(receipt?.source ?? '', /dashboardCors\(\/\* release profile \*\/\{ origin:/);
  assert.ok(receipt?.source.includes('api.use(cors());'));
});

test('rejects malformed source, invalid origins and stale edit IDs', () => {
  assert.throws(() => review({ ...workshop, source: 'const = ' }), /Line 1/);
  assert.throws(() => review({ ...workshop, origin: 'https://dashboard.example.com/path' }), /HTTP or HTTPS origin/);
  assert.throws(() => review({ ...workshop, selected: ['json-limit:999'] }), /source changed/);
});
