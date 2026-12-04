import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowRight,
  Check,
  ChevronRight,
  CircleHelp,
  ClipboardCheck,
  ClipboardCopy,
  ClipboardPenLine,
  Code2,
  FileCode2,
  FileDiff,
  FilePlus2,
  Fingerprint,
  FolderOpen,
  GitBranch,
  LockKeyhole,
  PencilLine,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import evidence from '../examples/workshop-notes/contract-evidence.json';
import { cases } from './review/cases.js';
import {
  defaultBudget,
  defaultOrigin,
  rules,
  sourceLimit,
  workspaceFileLimit,
  workspaceSourceLimit,
  type Finding,
  type ReviewMessage,
  type SourceFile,
  type WorkspaceRequest,
  type WorkspaceReview,
} from './review/model.js';
import {
  workspaceBrief,
  workspacePatch,
  workspaceReceipt,
  workspaceSarif,
  workspaceSummary,
} from './review/receipt.js';
import { releaseFiles } from './review/releaseCase.js';

const scenarios = {
  release: { title: 'Workshop Notes', caption: 'Two-file release + HTTP proof', files: releaseFiles },
  legacy: { title: 'Legacy Router (CJS)', caption: 'CommonJS, session & manual check', files: [cases.legacyRouter] },
  configured: { title: 'Configured API', caption: 'Clean baseline (try 64 KB budget)', files: [cases.configured] },
  custom: { title: 'Your workspace', caption: 'Import folder, files or paste code', files: [] },
};

type Scenario = keyof typeof scenarios;
type WorkspaceFile = SourceFile & { editable?: boolean };
type Selection = Record<string, string[]>;
type Focus = { filename: string; line: number; findingId?: string };
type ViewMode = 'source' | 'edit' | 'patch';

const initialDraft: WorkspaceFile = { filename: 'pasted.ts', source: '', editable: true };
const sourceExtensions = /\.[cm]?[jt]sx?$/i;
const ignoredFolders = new Set(['node_modules', '.git', 'dist', 'coverage']);

function download(name: string, content: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function useSha256(text: string) {
  const [hash, setHash] = useState('');
  useEffect(() => {
    if (!text || !globalThis.crypto?.subtle) {
      setHash('');
      return;
    }
    let isCurrent = true;
    const bytes = new TextEncoder().encode(text.replace(/\r\n/g, '\n'));
    void crypto.subtle
      .digest('SHA-256', bytes)
      .then((digest) => {
        const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
        if (isCurrent) setHash(hex);
      })
      .catch(() => {});
    return () => {
      isCurrent = false;
    };
  }, [text]);
  return hash;
}

function Code({ source, highlight, patch = false }: { source: string; highlight?: number; patch?: boolean }) {
  const lineRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const row = lineRef.current;
    const editor = row?.closest('.code-scroll');
    if (row && editor instanceof HTMLElement) {
      const offset = row.getBoundingClientRect().top - editor.getBoundingClientRect().top;
      if (offset < 0 || offset + row.offsetHeight > editor.clientHeight) {
        editor.scrollTop += offset - editor.clientHeight / 2;
      }
    }
  }, [highlight, source]);

  return (
    <pre className={patch ? 'code-scroll diff' : 'code-scroll'} tabIndex={0} aria-label={patch ? 'Unified patch' : 'Source code'}>
      <code>
        {source
          .trimEnd()
          .split(/\r?\n/)
          .map((line, index) => {
            if (patch) {
              const style = line.startsWith('+') ? 'added' : line.startsWith('-') ? 'removed' : line.startsWith('@@') ? 'hunk' : '';
              return (
                <span className={style} key={index}>
                  {line || ' '}
                </span>
              );
            }
            const trimmed = line.trimStart();
            const tokenClass = trimmed.startsWith('import ') || trimmed.includes('require(')
              ? 'token-import'
              : trimmed.startsWith('const ') || trimmed.startsWith('export const ')
                ? 'token-const'
                : '';
            return (
              <span
                key={index}
                className={highlight === index + 1 ? 'code-row highlighted' : 'code-row'}
                ref={highlight === index + 1 ? lineRef : undefined}
              >
                <span className="line-number" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className={tokenClass}>{line || ' '}</span>
              </span>
            );
          })}
      </code>
    </pre>
  );
}

function ContractEvidence({ patchSha256 }: { patchSha256: string }) {
  if (!patchSha256 || patchSha256 !== evidence.patchSha256) return null;
  const totalChecks = evidence.securityChecks.length + evidence.checks.length;

  return (
    <section className="contract" aria-labelledby="contracts-title">
      <div className="section-heading">
        <span className="section-icon">
          <ShieldCheck size={19} aria-hidden="true" />
        </span>
        <div>
          <h2 id="contracts-title">Tested against a running Express API</h2>
          <p>
            Verified against SHA-256 matching <code>Workshop Notes</code> patch. Reproduce locally with{' '}
            <code>npm run test:contracts</code>.
          </p>
        </div>
        <span className="contract-score">
          {totalChecks}/{totalChecks} HTTP checks passed
        </span>
      </div>

      <div className="contract-grid">
        <div className="contract-block">
          <h3 className="contract-subtitle">
            <ShieldAlert size={15} aria-hidden="true" /> Security boundaries enforced ({evidence.securityChecks.length}/
            {evidence.securityChecks.length})
          </h3>
          <table>
            <thead>
              <tr>
                <th scope="col">Adversarial probe</th>
                <th scope="col">Unpatched</th>
                <th scope="col">Patched</th>
              </tr>
            </thead>
            <tbody>
              {evidence.securityChecks.map((check) => (
                <tr key={check.label}>
                  <th scope="row">
                    <strong>{check.label}</strong>
                    <code>{check.request}</code>
                  </th>
                  <td className="status-before">{check.before}</td>
                  <td>
                    <Check size={15} aria-hidden="true" /> {check.after}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="contract-block">
          <h3 className="contract-subtitle">
            <ShieldCheck size={15} aria-hidden="true" /> Legitimate flows preserved ({evidence.checks.length}/
            {evidence.checks.length})
          </h3>
          <table>
            <thead>
              <tr>
                <th scope="col">Application route</th>
                <th scope="col">Before</th>
                <th scope="col">After</th>
              </tr>
            </thead>
            <tbody>
              {evidence.checks.map((check) => (
                <tr key={check.label}>
                  <th scope="row">
                    <strong>{check.label}</strong>
                    <code>{check.request}</code>
                  </th>
                  <td>{check.before}</td>
                  <td>
                    <Check size={15} aria-hidden="true" /> {check.after}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

function ReceiptPanel({ review, workshop }: { review: WorkspaceReview; workshop: boolean }) {
  const [copied, setCopied] = useState(false);
  const summary = workspaceSummary(review);
  const patch = workspacePatch(review);
  const patchSha256 = useSha256(patch);
  const patchedRoutes = review.files.reduce(
    (count, file) => count + ('receipt' in file && file.receipt ? file.result.routeCount : 0),
    0,
  );
  const checks = [
    ['Source parsed', `${summary.patched} updated ${summary.patched === 1 ? 'file passed' : 'files passed'} the TypeScript syntax check.`],
    ['Review repeated', `${summary.after} of ${summary.before} findings remain across the workspace.`],
    ['Routes preserved', `${patchedRoutes} recognized route declarations in changed files retain their exact source text.`],
  ];

  async function copyPatch() {
    if (!navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(patch);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in non-secure contexts; download remains available.
    }
  }

  return (
    <section className="receipt" aria-labelledby="receipt-title">
      <div className="receipt-header">
        <div className="section-heading">
          <span className="section-icon">
            <Fingerprint size={19} aria-hidden="true" />
          </span>
          <div>
            <h2 id="receipt-title">Proof-carrying change receipt</h2>
            <p>
              Static AST re-verification · {review.budgetKb} KB body budget
              {patchSha256 && (
                <>
                  {' · '}
                  <code className="hash-pill" title={`SHA-256: ${patchSha256}`}>
                    sha256:{patchSha256.slice(0, 12)}…
                  </code>
                </>
              )}
            </p>
          </div>
        </div>
        <div className="exports">
          <button className="button secondary" type="button" onClick={() => void copyPatch()}>
            {copied ? <ClipboardCheck size={16} aria-hidden="true" /> : <ClipboardCopy size={16} aria-hidden="true" />}
            {copied ? 'Copied diff' : 'Copy patch'}
          </button>
          <button className="button secondary" type="button" onClick={() => download('aegispatch.patch', patch)}>
            <ArrowDownToLine size={16} aria-hidden="true" /> Workspace patch
          </button>
          <button
            className="button secondary"
            type="button"
            onClick={() =>
              download(
                'aegispatch.receipt.json',
                JSON.stringify(workspaceReceipt(review, patchSha256 || undefined), null, 2) + '\n',
                'application/json',
              )
            }
          >
            <ArrowDownToLine size={16} aria-hidden="true" /> JSON receipt
          </button>
          <button
            className="button secondary"
            type="button"
            onClick={() =>
              download('aegispatch.sarif.json', JSON.stringify(workspaceSarif(review), null, 2) + '\n', 'application/sarif+json')
            }
          >
            <ArrowDownToLine size={16} aria-hidden="true" /> SARIF 2.1.0
          </button>
          <button
            className="button secondary"
            type="button"
            onClick={() => download('aegispatch-review.md', workspaceBrief(review, patchSha256 || undefined), 'text/markdown')}
          >
            <ArrowDownToLine size={16} aria-hidden="true" /> PR brief
          </button>
        </div>
      </div>
      <ul className="checks">
        {checks.map(([name, detail]) => (
          <li key={name}>
            <Check size={17} aria-hidden="true" />
            <div>
              <strong>{name}</strong>
              <p>{detail}</p>
            </div>
          </li>
        ))}
      </ul>
      {(summary.manual > 0 || summary.unreadable > 0) && (
        <p className="coverage receipt-scope">
          {summary.manual} dynamic {summary.manual === 1 ? 'setting needs' : 'settings need'} manual review · {summary.unreadable}{' '}
          {summary.unreadable === 1 ? 'file' : 'files'} could not be parsed
        </p>
      )}
      {workshop && <ContractEvidence patchSha256={patchSha256} />}
    </section>
  );
}

export default function App() {
  const [scenario, setScenario] = useState<Scenario>('release');
  const [customFiles, setCustomFiles] = useState<WorkspaceFile[]>([initialDraft]);
  const [filename, setFilename] = useState(releaseFiles[0].filename);
  const [origin, setOrigin] = useState(defaultOrigin);
  const [budget, setBudget] = useState(String(defaultBudget));
  const [review, setReview] = useState<WorkspaceReview>();
  const [chosen, setChosen] = useState<Selection>({});
  const [focus, setFocus] = useState<Focus>();
  const [view, setView] = useState<ViewMode>('source');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const workerRef = useRef<Worker>(null);
  const folderRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let worker: Worker;
    try {
      worker = new Worker(new URL('./review/review.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      setBusy(false);
      setError('The review worker could not start. Reload to try again.');
      return;
    }
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<ReviewMessage>) => {
      setBusy(false);
      if ('error' in event.data) {
        setError(event.data.error);
        return;
      }
      const result = event.data.review;
      setReview(result);
      const firstPatched = result.files.find((entry) => 'receipt' in entry && entry.receipt);
      if (firstPatched) {
        setFilename((current) =>
          result.files.some((entry) => entry.filename === current && 'receipt' in entry && entry.receipt)
            ? current
            : firstPatched.filename,
        );
        setView('patch');
      } else {
        const selections: Selection = Object.fromEntries(
          result.files.flatMap((entry) => ('result' in entry ? [[entry.filename, entry.result.findings.map(({ id }) => id)]] : [])),
        );
        setChosen(selections);
        const first = result.files.find((entry) => 'result' in entry && entry.result.findings.length);
        const finding = first && 'result' in first ? first.result.findings[0] : undefined;
        if (first && finding) {
          setFilename(first.filename);
          setFocus({ filename: first.filename, line: finding.line, findingId: finding.id });
          setView('source');
        } else {
          setView('source');
        }
      }
    };
    worker.onerror = () => {
      workerRef.current = null;
      setBusy(false);
      setError('The review worker stopped. Reload to try again.');
    };
    worker.postMessage({ files: releaseFiles, origin: defaultOrigin, budgetKb: defaultBudget } satisfies WorkspaceRequest);
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const files: WorkspaceFile[] = scenario === 'custom' ? customFiles : scenarios[scenario].files;
  const file = files.find((entry) => entry.filename === filename) ?? files[0];
  const fileReview = review?.files.find((entry) => entry.filename === file?.filename);
  const result = fileReview && 'result' in fileReview ? fileReview.result : undefined;
  const filePatch = fileReview && 'receipt' in fileReview ? fileReview.receipt : undefined;
  const summary = review && workspaceSummary(review);
  const reviewed = files.filter((entry) => !entry.editable || entry.source.trim());
  const selectedCount = Object.values(chosen).reduce((total, ids) => total + ids.length, 0);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      if (!result || result.findings.length === 0) return;
      if (event.key !== '[' && event.key !== ']') return;

      event.preventDefault();
      const currentIdx = result.findings.findIndex((f) => f.id === focus?.findingId && focus?.filename === file.filename);
      const delta = event.key === ']' ? 1 : -1;
      const nextIdx =
        currentIdx === -1
          ? 0
          : (currentIdx + delta + result.findings.length) % result.findings.length;
      const nextFinding = result.findings[nextIdx];
      setFocus({ filename: file.filename, line: nextFinding.line, findingId: nextFinding.id });
      setView('source');
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [result, focus, file]);

  function startReview(nextFiles: WorkspaceFile[], selected?: Selection) {
    if (!workerRef.current) {
      setBusy(false);
      setError('The review worker is unavailable. Reload to try again.');
      return;
    }
    setError('');
    setBusy(true);
    workerRef.current.postMessage({
      files: nextFiles.map(({ filename: name, source }) => ({ filename: name, source })),
      origin,
      budgetKb: Number(budget),
      selected,
    } satisfies WorkspaceRequest);
  }

  function resetReview(nextView: ViewMode = 'source') {
    setReview(undefined);
    setChosen({});
    setFocus(undefined);
    setError('');
    setView(nextView);
  }

  function openScenario(next: Scenario) {
    if (next === scenario) return;
    const nextFiles: WorkspaceFile[] = next === 'custom' ? customFiles : scenarios[next].files;
    const firstFile = nextFiles[0];
    setScenario(next);
    setFilename(firstFile.filename);
    const defaultView: ViewMode = next === 'custom' && firstFile.editable && !firstFile.source.trim() ? 'edit' : 'source';
    resetReview(defaultView);
    if (next !== 'custom') {
      startReview(nextFiles);
    } else {
      const ready = nextFiles.filter((entry) => !entry.editable || entry.source.trim());
      if (ready.length > 0) startReview(ready);
    }
  }

  function reviewCurrent(event: FormEvent) {
    event.preventDefault();
    resetReview('source');
    startReview(reviewed);
  }

  function addSnippetTab() {
    let index = 1;
    const taken = new Set(customFiles.map((entry) => entry.filename.toLowerCase()));
    let candidate = 'pasted.ts';
    while (taken.has(candidate.toLowerCase())) {
      index++;
      candidate = `snippet-${index}.ts`;
    }
    const nextDraft: WorkspaceFile = { filename: candidate, source: '', editable: true };
    setCustomFiles([...customFiles, nextDraft]);
    setFilename(candidate);
    setView('edit');
  }

  function loadSampleIntoDraft() {
    if (!file.editable) return;
    const updated = customFiles.map((entry) =>
      entry.filename === file.filename ? { ...entry, source: cases.workshop.source } : entry,
    );
    setCustomFiles(updated);
    resetReview('source');
    startReview(updated.filter((entry) => !entry.editable || entry.source.trim()));
  }

  async function importFiles(event: ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []);
    event.target.value = '';
    if (!picked.length) return;
    setBusy(true);
    try {
      const candidates = picked.flatMap((local) => {
        const parts = local.webkitRelativePath ? local.webkitRelativePath.split('/').slice(1) : [local.name];
        const path = parts.join('/');
        return sourceExtensions.test(path) && !parts.some((part) => ignoredFolders.has(part.toLowerCase()))
          ? [{ local, filename: path }]
          : [];
      });
      if (!candidates.length) throw new Error('Choose JavaScript or TypeScript source files.');
      const retained = customFiles.filter((entry) => !entry.editable || entry.source.trim());
      if (retained.length + candidates.length > workspaceFileLimit) {
        throw new Error(`Choose up to ${workspaceFileLimit} source files.`);
      }
      if (candidates.some(({ local }) => local.size > sourceLimit * 4)) {
        throw new Error('Each file must have at most 100,000 characters.');
      }
      const taken = new Set(retained.map((entry) => entry.filename.toLowerCase()));
      for (const candidate of candidates) {
        if (taken.has(candidate.filename.toLowerCase())) {
          throw new Error(`The workspace already contains ${candidate.filename}.`);
        }
        taken.add(candidate.filename.toLowerCase());
      }
      const additions = await Promise.all(
        candidates.map(async ({ local, filename: name }) => ({ filename: name, source: await local.text() })),
      );
      const combined = [...retained, ...additions];
      if (
        additions.some(({ source }) => source.length > sourceLimit) ||
        combined.reduce((length, entry) => length + entry.source.length, 0) > workspaceSourceLimit
      ) {
        throw new Error('Use up to 100,000 characters per file and 600,000 characters in total.');
      }
      resetReview('source');
      setCustomFiles(combined);
      setFilename(additions[0].filename);
      startReview(combined);
    } catch (reason) {
      setBusy(false);
      setError(reason instanceof Error ? reason.message : 'These files could not be read.');
    }
  }

  function chooseFinding(finding: Finding) {
    setFocus({ filename: file.filename, line: finding.line, findingId: finding.id });
    setView('source');
  }

  function includeFinding(finding: Finding, included: boolean) {
    setChosen((prior) => {
      const here = prior[file.filename] ?? [];
      return { ...prior, [file.filename]: included ? [...here, finding.id] : here.filter((id) => id !== finding.id) };
    });
    if (summary?.patched) {
      setReview(
        (prior) =>
          prior && {
            ...prior,
            files: prior.files.map((entry) => ('result' in entry ? { ...entry, receipt: undefined } : entry)),
          },
      );
      setView('source');
    }
  }

  const showTextarea = Boolean(file.editable && (view === 'edit' || !file.source.trim()));

  return (
    <div className="app">
      <a className="skip" href="#workspace">
        Skip to workspace
      </a>
      <header className="topbar">
        <a className="brand" href="./">
          <span className="brand-icon">
            <ShieldCheck size={23} aria-hidden="true" />
          </span>
          Aegis<span>Patch</span>
        </a>
        <span className="top-label">
          <LockKeyhole size={14} aria-hidden="true" /> In-browser TypeScript AST · Source never leaves your device
        </span>
      </header>
      <div className="layout">
        <aside className="sidebar" aria-label="Workspaces">
          <div className="rail-heading">WORKSPACES</div>
          {Object.entries(scenarios).map(([key, entry]) => {
            const next = key as Scenario;
            const Icon =
              next === 'custom'
                ? ClipboardPenLine
                : next === 'release'
                  ? FolderOpen
                  : next === 'legacy'
                    ? GitBranch
                    : FileCode2;
            return (
              <button
                className="case"
                key={next}
                aria-pressed={scenario === next}
                disabled={busy}
                onClick={() => openScenario(next)}
              >
                <Icon size={19} aria-hidden="true" />
                <span>
                  <strong>{entry.title}</strong>
                  <small>{entry.caption}</small>
                </span>
                {scenario === next && <ChevronRight className="case-arrow" size={15} aria-hidden="true" />}
              </button>
            );
          })}
          <details className="scope">
            <summary>
              <CircleHelp size={16} aria-hidden="true" /> Review scope
            </summary>
            <p>
              Audits up to 20 ESM or CommonJS Express files across 5 middleware hardening rules (CORS, JSON, form body,
              static dotfiles, session cookies). Dynamic options are flagged with line numbers for manual or coding-agent
              follow-up.
            </p>
          </details>
        </aside>

        <main id="workspace">
          <div className="intro">
            <div className="eyebrow">
              <ScanLine size={16} aria-hidden="true" /> EXPRESS RELEASE SECURITY REVIEW
            </div>
            <h1>
              Review the patch.
              <br />
              <span>Keep the proof.</span>
            </h1>
            <p>
              Audit Express middleware across your workspace, verify selected AST fixes in a browser worker, and export a
              SHA-256 receipt, unified diff, or SARIF 2.1.0 report.
            </p>
          </div>

          <form className="review-bar" onSubmit={reviewCurrent}>
            <div className="input-group">
              <label htmlFor="origin">Allowed dashboard origin</label>
              <input
                id="origin"
                value={origin}
                spellCheck={false}
                autoComplete="off"
                type="text"
                placeholder={defaultOrigin}
                disabled={busy}
                onChange={(event) => {
                  setOrigin(event.target.value);
                  resetReview(file.editable && !file.source.trim() ? 'edit' : 'source');
                }}
              />
            </div>
            <div className="input-group budget">
              <label htmlFor="budget">Body budget (KB)</label>
              <input
                id="budget"
                type="number"
                min={16}
                max={1024}
                required
                value={budget}
                disabled={busy}
                onChange={(event) => {
                  setBudget(event.target.value);
                  resetReview(file.editable && !file.source.trim() ? 'edit' : 'source');
                }}
              />
            </div>
            <button className="button secondary" disabled={busy || !reviewed.length}>
              <ScanLine size={17} aria-hidden="true" />
              {busy ? 'Reviewing…' : 'Review workspace'}
            </button>
          </form>

          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}

          {summary && (
            <dl className="overview" aria-label="Workspace results">
              <div>
                <dt>Files reviewed</dt>
                <dd>{(review?.files.length ?? 0) - summary.unreadable}</dd>
              </div>
              <div>
                <dt>{summary.patched ? 'Findings before → after' : 'Proposed fixes'}</dt>
                <dd>
                  {summary.before}
                  {summary.patched ? ` → ${summary.after}` : ''}
                </dd>
              </div>
              <div>
                <dt>Manual review</dt>
                <dd>{summary.manual}</dd>
              </div>
              <div>
                <dt>Routes detected</dt>
                <dd>{summary.routes}</dd>
              </div>
            </dl>
          )}

          <div className="workspace-action">
            <div className="file-list" role="group" aria-label="Source files">
              {files.map((entry) => {
                const check = review?.files.find((candidate) => candidate.filename === entry.filename);
                const count = check && 'result' in check ? check.result.findings.length + check.result.unresolved : 0;
                return (
                  <button
                    type="button"
                    key={entry.filename}
                    aria-pressed={file.filename === entry.filename}
                    className="file-chip"
                    onClick={() => {
                      setFilename(entry.filename);
                      if (view === 'patch' && !(check && 'receipt' in check && check.receipt)) {
                        setView(entry.editable && !entry.source.trim() ? 'edit' : 'source');
                      } else if (entry.editable && !entry.source.trim()) {
                        setView('edit');
                      } else if (view === 'edit' && !entry.editable) {
                        setView('source');
                      }
                    }}
                  >
                    <FileCode2 size={15} aria-hidden="true" /> <span>{entry.filename}</span>
                    {check && (
                      <small aria-label={'error' in check ? 'Parse error' : `${count} findings and manual checks`}>
                        {'error' in check ? '!' : count}
                      </small>
                    )}
                  </button>
                );
              })}
            </div>
            {scenario === 'custom' && (
              <div className="import-controls">
                <button className="button secondary" type="button" onClick={addSnippetTab} disabled={busy}>
                  <FilePlus2 size={16} aria-hidden="true" /> New snippet
                </button>
                <label className="button secondary upload-button">
                  <FolderOpen size={16} aria-hidden="true" /> Add files
                  <input
                    type="file"
                    multiple
                    accept=".js,.ts,.mjs,.mts,.cjs,.cts,.jsx,.tsx"
                    aria-label="Add source files"
                    disabled={busy}
                    onChange={(event) => void importFiles(event)}
                  />
                </label>
                <button className="button secondary" type="button" onClick={() => folderRef.current?.click()} disabled={busy}>
                  Add folder
                </button>
                <input
                  ref={(element) => {
                    folderRef.current = element;
                    element?.setAttribute('webkitdirectory', '');
                  }}
                  type="file"
                  multiple
                  hidden
                  onChange={(event) => void importFiles(event)}
                />
              </div>
            )}
          </div>

          <div className="workbench" aria-busy={busy}>
            <section className="panel editor" aria-label="Source and patch">
              <div className="panel-bar">
                <div className="file-title">
                  <FileCode2 size={16} aria-hidden="true" />
                  {file.filename}
                </div>
                <div className="views" role="group" aria-label="Code view">
                  {file.editable && (
                    <button aria-pressed={showTextarea} onClick={() => setView('edit')}>
                      <PencilLine size={15} aria-hidden="true" /> Edit
                    </button>
                  )}
                  <button
                    aria-pressed={!showTextarea && view === 'source'}
                    disabled={Boolean(file.editable && !file.source.trim())}
                    onClick={() => setView('source')}
                  >
                    <Code2 size={15} aria-hidden="true" /> Source
                  </button>
                  <button aria-pressed={view === 'patch'} disabled={!filePatch} onClick={() => setView('patch')}>
                    <FileDiff size={15} aria-hidden="true" /> Patch
                  </button>
                  {scenario === 'custom' && customFiles.length > 1 && (
                    <button
                      aria-label={`Remove ${file.filename} from workspace`}
                      disabled={busy}
                      onClick={() => {
                        const remaining = customFiles.filter((entry) => entry.filename !== file.filename);
                        const nextList = remaining.length > 0 ? remaining : [initialDraft];
                        setCustomFiles(nextList);
                        setFilename(nextList[0].filename);
                        resetReview(nextList[0].editable && !nextList[0].source.trim() ? 'edit' : 'source');
                      }}
                    >
                      <X size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              {view === 'patch' && filePatch ? (
                <Code source={filePatch.patch} patch />
              ) : showTextarea ? (
                <textarea
                  className="source-input"
                  aria-label="JavaScript or TypeScript source"
                  value={file.source}
                  placeholder="Paste an Express app or router (ESM import or CommonJS require)…"
                  spellCheck={false}
                  maxLength={sourceLimit}
                  disabled={busy}
                  onChange={(event) => {
                    setCustomFiles(
                      customFiles.map((entry) =>
                        entry.filename === file.filename ? { ...entry, source: event.target.value } : entry,
                      ),
                    );
                    resetReview('edit');
                  }}
                />
              ) : (
                <Code source={file.source} highlight={focus?.filename === file.filename ? focus.line : undefined} />
              )}

              <div className="editor-footer">
                <span>
                  <Code2 size={14} aria-hidden="true" />{' '}
                  {file.source.trim() ? `${file.source.trimEnd().split(/\r?\n/).length} lines` : 'JavaScript / TypeScript'}
                </span>
                <div className="footer-actions">
                  {file.editable && !file.source.trim() && (
                    <button className="text-button" type="button" onClick={loadSampleIntoDraft} disabled={busy}>
                      <Sparkles size={14} aria-hidden="true" /> Load sample Express app
                    </button>
                  )}
                  {filePatch && (
                    <button
                      className="text-button"
                      type="button"
                      onClick={() => download(file.filename.split('/').at(-1)!, filePatch.source)}
                    >
                      <ArrowDownToLine size={14} aria-hidden="true" /> Updated file
                    </button>
                  )}
                </div>
              </div>
            </section>

            <section className="panel findings" aria-labelledby="findings-title">
              <div className="panel-bar">
                <h2 id="findings-title">
                  <ScanLine size={18} aria-hidden="true" /> File findings
                </h2>
                <div className="panel-meta">
                  {result && result.findings.length > 1 && <span className="kbd-hint">[ / ] jump</span>}
                  {result && <span className="count">{result.findings.length}</span>}
                </div>
              </div>

              <div className="findings-body">
                {fileReview && 'error' in fileReview && (
                  <p className="empty" role="alert">
                    {fileReview.error}
                  </p>
                )}
                {!fileReview && (
                  <p className="empty">
                    {busy ? 'Checking the workspace…' : 'Paste or import Express files, then select Review workspace.'}
                  </p>
                )}
                {result?.findings.length === 0 && result.unresolved === 0 && (
                  <div className="empty">
                    <ShieldCheck size={27} aria-hidden="true" />
                    <strong>{result.inspected ? 'No findings in this profile' : 'No supported settings found'}</strong>
                    <p>
                      {result.inspected
                        ? `${result.inspected} middleware settings checked in this file.`
                        : 'Looks for top-level Express or Router middleware in ESM or CommonJS.'}
                    </p>
                  </div>
                )}

                {result?.findings.map((finding) => {
                  const rule = rules[finding.rule];
                  const focused = focus?.filename === file.filename && focus.findingId === finding.id;
                  const verified = filePatch?.selected.includes(finding.id);
                  return (
                    <div className={focused ? 'finding selected' : 'finding'} key={finding.id}>
                      <button className="finding-main" type="button" onClick={() => chooseFinding(finding)} aria-pressed={focused}>
                        <span className="finding-ref">
                          {rule.label} <span className="cwe-tag">{rule.cwe}</span> <span>Line {finding.line}</span>
                          {verified && <span className="verified-label">Verified</span>}
                        </span>
                        <strong>{rule.title}</strong>
                      </button>
                      <label className="include">
                        <input
                          type="checkbox"
                          checked={chosen[file.filename]?.includes(finding.id) ?? false}
                          aria-label={`Include fix for ${rule.title} at line ${finding.line}`}
                          disabled={busy}
                          onChange={(event) => includeFinding(finding, event.target.checked)}
                        />
                      </label>
                      {focused && (
                        <div className="finding-detail">
                          <p>{rule.detail}</p>
                          <div className="change">
                            <code>{finding.before}</code>
                            <ArrowRight size={14} aria-hidden="true" />
                            <code>{finding.after}</code>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}

                {result?.manual.map((item, index) => (
                  <button
                    className="manual-item"
                    type="button"
                    key={index}
                    onClick={() => {
                      setFocus({ filename: file.filename, line: item.line });
                      setView('source');
                    }}
                  >
                    <span>
                      {rules[item.rule].label} · {rules[item.rule].cwe} · Line {item.line}
                    </span>
                    <strong>Manual review — dynamic expression</strong>
                  </button>
                ))}
              </div>

              {summary && summary.before > 0 && (
                <div className="findings-footer">
                  <span>{selectedCount} selected in workspace</span>
                  <button
                    className="button primary"
                    type="button"
                    disabled={busy || selectedCount === 0}
                    onClick={() => startReview(reviewed, chosen)}
                  >
                    <ArrowLeftRight size={16} aria-hidden="true" /> Verify selected fixes
                  </button>
                </div>
              )}
            </section>
          </div>

          <p className="sr-only" role="status">
            {busy
              ? 'Checking source.'
              : summary?.patched
                ? `Change receipt available. ${summary.after} findings remain.`
                : summary
                  ? `${summary.before} proposed fixes. ${summary.manual} settings need manual review.`
                  : ''}
          </p>

          {review && !!summary?.patched && <ReceiptPanel review={review} workshop={scenario === 'release'} />}
        </main>
      </div>
    </div>
  );
}
