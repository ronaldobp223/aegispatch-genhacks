import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  ArrowDownToLine, ArrowLeftRight, ArrowRight, Check, ChevronRight, CircleHelp, ClipboardPenLine,
  Code2, FileCode2, FileDiff, Fingerprint, FolderOpen, LockKeyhole, ScanLine, ShieldCheck, X,
} from 'lucide-react';
import evidence from '../examples/workshop-notes/contract-evidence.json';
import { cases } from './review/cases.js';
import {
  defaultBudget, defaultOrigin, rules, sourceLimit, workspaceFileLimit, workspaceSourceLimit,
  type Finding, type ReviewMessage, type SourceFile, type WorkspaceRequest, type WorkspaceReview,
} from './review/model.js';
import { workspacePatch, workspaceReceipt, workspaceSummary } from './review/receipt.js';
import { releaseFiles } from './review/releaseCase.js';

const scenarios = {
  release: { title: 'Workshop Notes', caption: 'Two-file release case', files: releaseFiles },
  configured: { title: 'Configured API', caption: 'Compare explicit defaults', files: [cases.configured] },
  custom: { title: 'Your workspace', caption: 'Import files or paste source', files: [] },
};
type Scenario = keyof typeof scenarios;
type WorkspaceFile = SourceFile & { editable?: boolean };
type Selection = Record<string, string[]>;
type Focus = { filename: string; line: number; findingId?: string };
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
      <code>{source.trimEnd().split(/\r?\n/).map((line, index) => {
        if (patch) {
          const style = line.startsWith('+') ? 'added' : line.startsWith('-') ? 'removed' : line.startsWith('@@') ? 'hunk' : '';
          return <span className={style} key={index}>{line || ' '}</span>;
        }
        return (
          <span key={index} className={highlight === index + 1 ? 'code-row highlighted' : 'code-row'}
            ref={highlight === index + 1 ? lineRef : undefined}>
            <span className="line-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
            <span className={line.startsWith('import') ? 'token-import' : line.startsWith('const') ? 'token-const' : ''}>{line || ' '}</span>
          </span>
        );
      })}</code>
    </pre>
  );
}

function ContractEvidence({ patch }: { patch: string }) {
  const [verified, setVerified] = useState(false);
  useEffect(() => {
    if (!globalThis.crypto?.subtle) return;
    let isCurrent = true;
    const bytes = new TextEncoder().encode(patch.replace(/\r\n/g, '\n'));
    void crypto.subtle.digest('SHA-256', bytes).then((digest) => {
      const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
      if (isCurrent) setVerified(hex === evidence.patchSha256);
    }).catch(() => {});
    return () => { isCurrent = false; };
  }, [patch]);
  if (!verified) return null;

  return (
    <section className="contract" aria-labelledby="contracts-title">
      <div className="section-heading">
        <span className="section-icon"><ShieldCheck size={19} aria-hidden="true" /></span>
        <div><h2 id="contracts-title">Tested against a running API</h2><p>Recorded for this exact Workshop Notes patch. Reproduce with <code>npm run test:contracts</code>.</p></div>
        <span className="contract-score">{evidence.checks.length}/{evidence.checks.length} passed</span>
      </div>
      <table>
        <thead><tr><th scope="col">Legitimate request</th><th scope="col">Before</th><th scope="col">After</th></tr></thead>
        <tbody>{evidence.checks.map((check) => (
          <tr key={check.label}><th scope="row"><strong>{check.label}</strong><code>{check.request}</code></th>
            <td>{check.before}</td><td><Check size={15} aria-hidden="true" /> {check.after}</td></tr>
        ))}</tbody>
      </table>
    </section>
  );
}

function ReceiptPanel({ review, workshop }: { review: WorkspaceReview; workshop: boolean }) {
  const summary = workspaceSummary(review);
  const patch = workspacePatch(review);
  const patchedRoutes = review.files.reduce((count, file) => count + ('receipt' in file && file.receipt ? file.result.routeCount : 0), 0);
  const checks = [
    ['Source parsed', `${summary.patched} updated ${summary.patched === 1 ? 'file passed' : 'files passed'} the TypeScript syntax check.`],
    ['Review repeated', `${summary.after} of ${summary.before} findings remain across the workspace.`],
    ['Routes preserved', `${patchedRoutes} recognized route declarations in changed files retain their original text.`],
  ];
  return (
    <section className="receipt" aria-labelledby="receipt-title">
      <div className="receipt-header">
        <div className="section-heading">
          <span className="section-icon"><Fingerprint size={19} aria-hidden="true" /></span>
          <div><h2 id="receipt-title">Change receipt</h2><p>Static verification · {review.budgetKb} KB JSON budget</p></div>
        </div>
        <div className="exports">
          <button className="button secondary" onClick={() => download('aegispatch.patch', patch)}><ArrowDownToLine size={16} aria-hidden="true" /> Workspace patch</button>
          <button className="button secondary" onClick={() => {
            download('aegispatch.receipt.json', JSON.stringify(workspaceReceipt(review), null, 2) + '\n', 'application/json');
          }}><ArrowDownToLine size={16} aria-hidden="true" /> JSON receipt</button>
        </div>
      </div>
      <ul className="checks">
        {checks.map(([name, detail]) => (
          <li key={name}><Check size={17} aria-hidden="true" /><div><strong>{name}</strong><p>{detail}</p></div></li>
        ))}
      </ul>
      {(summary.manual > 0 || summary.unreadable > 0) && (
        <p className="coverage receipt-scope">{summary.manual} settings need manual review · {summary.unreadable} files could not be parsed</p>
      )}
      {workshop && <ContractEvidence key={patch} patch={patch} />}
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
  const [view, setView] = useState<'source' | 'patch'>('source');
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
      const firstPatched = result.files.find((file) => 'receipt' in file && file.receipt);
      if (firstPatched) {
        setFilename((current) => result.files.some((file) => file.filename === current && 'receipt' in file && file.receipt)
          ? current : firstPatched.filename);
        setView('patch');
      } else {
        const selections: Selection = Object.fromEntries(result.files.flatMap((file) => 'result' in file
          ? [[file.filename, file.result.findings.map(({ id }) => id)]] : []));
        setChosen(selections);
        const first = result.files.find((file) => 'result' in file && file.result.findings.length);
        const finding = first && 'result' in first ? first.result.findings[0] : undefined;
        if (first && finding) setFocus({ filename: first.filename, line: finding.line, findingId: finding.id });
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

  function startReview(nextFiles: WorkspaceFile[], selected?: Selection) {
    if (!workerRef.current) {
      setBusy(false);
      setError('The review worker is unavailable. Reload to try again.');
      return;
    }
    setError('');
    setBusy(true);
    workerRef.current.postMessage({
      files: nextFiles.map(({ filename: name, source }) => ({ filename: name, source })), origin,
      budgetKb: Number(budget), selected,
    } satisfies WorkspaceRequest);
  }

  function resetReview() {
    setReview(undefined);
    setChosen({});
    setFocus(undefined);
    setError('');
    setView('source');
  }

  function openScenario(next: Scenario) {
    if (next === scenario) return;
    const nextFiles = next === 'custom' ? customFiles : scenarios[next].files;
    setScenario(next);
    setFilename(nextFiles[0].filename);
    resetReview();
    if (next !== 'custom') startReview(nextFiles);
  }

  function reviewCurrent(event: FormEvent) {
    event.preventDefault();
    resetReview();
    startReview(reviewed);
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
          ? [{ local, filename: path }] : [];
      });
      if (!candidates.length) throw new Error('Choose JavaScript or TypeScript source files.');
      const existing = customFiles.filter((entry) => !entry.editable || entry.source.trim());
      if (existing.length + candidates.length > workspaceFileLimit) throw new Error(`Choose up to ${workspaceFileLimit} source files.`);
      if (candidates.some(({ local }) => local.size > sourceLimit * 4)) throw new Error('Each file must have at most 100,000 characters.');
      const taken = new Set(customFiles.map((entry) => entry.filename.toLowerCase()));
      for (const candidate of candidates) {
        if (taken.has(candidate.filename.toLowerCase())) throw new Error(`The workspace already contains ${candidate.filename}.`);
        taken.add(candidate.filename.toLowerCase());
      }
      const additions = await Promise.all(candidates.map(async ({ local, filename: name }) => ({ filename: name, source: await local.text() })));
      if (additions.some(({ source }) => source.length > sourceLimit) ||
          [...existing, ...additions].reduce((length, entry) => length + entry.source.length, 0) > workspaceSourceLimit) {
        throw new Error('Use up to 100,000 characters per file and 600,000 characters in total.');
      }
      resetReview();
      setCustomFiles([...customFiles, ...additions]);
      setFilename(additions[0].filename);
      startReview([...existing, ...additions]);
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
      setReview((prior) => prior && { ...prior, files: prior.files.map((entry) => 'result' in entry ? { ...entry, receipt: undefined } : entry) });
      setView('source');
    }
  }

  return (
    <div className="app">
      <a className="skip" href="#workspace">Skip to workspace</a>
      <header className="topbar">
        <a className="brand" href="./"><span className="brand-icon"><ShieldCheck size={23} aria-hidden="true" /></span>Aegis<span>Patch</span></a>
        <span className="top-label"><LockKeyhole size={14} aria-hidden="true" /> Source stays in your browser</span>
      </header>
      <div className="layout">
        <aside className="sidebar" aria-label="Workspaces">
          <div className="rail-heading">WORKSPACES</div>
          {Object.entries(scenarios).map(([key, entry]) => {
            const next = key as Scenario;
            const Icon = next === 'custom' ? ClipboardPenLine : next === 'release' ? FolderOpen : FileCode2;
            return (
              <button className="case" key={next} aria-pressed={scenario === next} disabled={busy} onClick={() => openScenario(next)}>
                <Icon size={19} aria-hidden="true" /><span><strong>{entry.title}</strong><small>{entry.caption}</small></span>
                {scenario === next && <ChevronRight className="case-arrow" size={15} aria-hidden="true" />}
              </button>
            );
          })}
          <details className="scope">
            <summary><CircleHelp size={16} aria-hidden="true" /> Review scope</summary>
            <p>Review up to 20 files independently. Three rules check top-level Express middleware. Dynamic settings need manual review. Runtime results are recorded for the verified Workshop Notes patch.</p>
          </details>
        </aside>

        <main id="workspace">
          <div className="intro">
            <div className="eyebrow"><ScanLine size={16} aria-hidden="true" /> EXPRESS RELEASE REVIEW</div>
            <h1>Review the patch.<br /><span>Keep the proof.</span></h1>
            <p>Review configuration across your Express workspace and verify selected changes before you merge.</p>
          </div>
          <form className="review-bar" onSubmit={reviewCurrent}>
            <div className="input-group">
              <label htmlFor="origin">Allowed dashboard origin</label>
              <input id="origin" value={origin} spellCheck={false} autoComplete="off" type="text" placeholder={defaultOrigin}
                disabled={busy} onChange={(event) => { setOrigin(event.target.value); resetReview(); }} />
            </div>
            <div className="input-group budget">
              <label htmlFor="budget">JSON budget (KB)</label>
              <input id="budget" type="number" min={16} max={1024} required value={budget} disabled={busy}
                onChange={(event) => { setBudget(event.target.value); resetReview(); }} />
            </div>
            <button className="button secondary" disabled={busy || !reviewed.length}><ScanLine size={17} aria-hidden="true" />{busy ? 'Reviewing…' : 'Review workspace'}</button>
          </form>
          {error && <p className="error" role="alert">{error}</p>}
          {summary && (
            <dl className="overview" aria-label="Workspace results">
              <div><dt>Files reviewed</dt><dd>{(review?.files.length ?? 0) - summary.unreadable}</dd></div>
              <div><dt>{summary.patched ? 'Findings before → after' : 'Proposed fixes'}</dt><dd>{summary.before}{summary.patched ? ` → ${summary.after}` : ''}</dd></div>
              <div><dt>Manual review</dt><dd>{summary.manual}</dd></div>
              <div><dt>Routes detected</dt><dd>{summary.routes}</dd></div>
            </dl>
          )}
          <div className="workspace-action">
            <div className="file-list" role="group" aria-label="Source files">
              {files.map((entry) => {
                const check = review?.files.find((candidate) => candidate.filename === entry.filename);
                const count = check && 'result' in check ? check.result.findings.length + check.result.unresolved : 0;
                return (
                  <button type="button" key={entry.filename} aria-pressed={file.filename === entry.filename}
                    className="file-chip" onClick={() => {
                      setFilename(entry.filename);
                      if (view === 'patch' && !(check && 'receipt' in check && check.receipt)) setView('source');
                    }}>
                    <FileCode2 size={15} aria-hidden="true" /> <span>{entry.filename}</span>
                    {check && <small aria-label={'error' in check ? 'Parse error' : `${count} findings and manual checks`}>{'error' in check ? '!' : count}</small>}
                  </button>
                );
              })}
            </div>
            {scenario === 'custom' && (
              <div className="import-controls">
                <label className="button secondary upload-button"><FolderOpen size={16} aria-hidden="true" /> Add files
                  <input type="file" multiple accept=".js,.ts,.mjs,.mts,.cjs,.cts,.jsx,.tsx" aria-label="Add source files" disabled={busy}
                    onChange={(event) => void importFiles(event)} />
                </label>
                <button className="button secondary" type="button" onClick={() => folderRef.current?.click()} disabled={busy}>Add folder</button>
                <input ref={(element) => { folderRef.current = element; element?.setAttribute('webkitdirectory', ''); }}
                  type="file" multiple hidden onChange={(event) => void importFiles(event)} />
              </div>
            )}
          </div>
          <div className="workbench" aria-busy={busy}>
            <section className="panel editor" aria-label="Source and patch">
              <div className="panel-bar">
                <div className="file-title"><FileCode2 size={16} aria-hidden="true" />{file.filename}</div>
                <div className="views" role="group" aria-label="Code view">
                  <button aria-pressed={view === 'source'} onClick={() => setView('source')}><Code2 size={15} aria-hidden="true" /> Source</button>
                  <button aria-pressed={view === 'patch'} disabled={!filePatch} onClick={() => setView('patch')}><FileDiff size={15} aria-hidden="true" /> Patch</button>
                  {scenario === 'custom' && !file.editable && (
                    <button aria-label={`Remove ${file.filename} from workspace`} disabled={busy} onClick={() => {
                      setCustomFiles(customFiles.filter((entry) => entry.filename !== file.filename));
                      setFilename(initialDraft.filename);
                      resetReview();
                    }}><X size={16} aria-hidden="true" /></button>
                  )}
                </div>
              </div>
              {view === 'patch' && filePatch ? <Code source={filePatch.patch} patch /> : file.editable ? (
                <textarea className="source-input" aria-label="JavaScript or TypeScript source" value={file.source}
                  placeholder="Paste an Express app that uses default imports…" spellCheck={false} maxLength={sourceLimit}
                  disabled={busy} onChange={(event) => {
                    setCustomFiles(customFiles.map((entry) => entry.filename === file.filename ? { ...entry, source: event.target.value } : entry));
                    resetReview();
                  }} />
              ) : <Code source={file.source} highlight={focus?.filename === file.filename ? focus.line : undefined} />}
              <div className="editor-footer">
                <span><Code2 size={14} aria-hidden="true" /> {file.source.trim() ? `${file.source.trimEnd().split(/\r?\n/).length} lines` : 'JavaScript / TypeScript'}</span>
                {filePatch && <button className="text-button" onClick={() => download(file.filename.split('/').at(-1)!, filePatch.source)}><ArrowDownToLine size={14} aria-hidden="true" /> Updated file</button>}
              </div>
            </section>
            <section className="panel findings" aria-labelledby="findings-title">
              <div className="panel-bar">
                <h2 id="findings-title"><ScanLine size={18} aria-hidden="true" /> File findings</h2>
                {result && <span className="count">{result.findings.length}</span>}
              </div>
              <div className="findings-body">
                {fileReview && 'error' in fileReview && <p className="empty" role="alert">{fileReview.error}</p>}
                {!fileReview && <p className="empty">{busy ? 'Checking the workspace…' : 'Review the workspace to see changes for this file.'}</p>}
                {result?.findings.length === 0 && result.unresolved === 0 && (
                  <div className="empty"><ShieldCheck size={27} aria-hidden="true" />
                    <strong>{result.inspected ? 'No findings in this profile' : 'No supported settings found'}</strong>
                    <p>{result.inspected ? `${result.inspected} settings checked in this file.` : 'Look for standalone Express middleware with inline options.'}</p>
                  </div>
                )}
                {result?.findings.map((finding) => {
                  const rule = rules[finding.rule];
                  const focused = focus?.filename === file.filename && focus.findingId === finding.id;
                  const verified = filePatch?.selected.includes(finding.id);
                  return (
                    <div className={focused ? 'finding selected' : 'finding'} key={finding.id}>
                      <button className="finding-main" onClick={() => chooseFinding(finding)} aria-pressed={focused}>
                        <span className="finding-ref">{rule.label} <span>Line {finding.line}</span>{verified && <span className="verified-label">Verified</span>}</span>
                        <strong>{rule.title}</strong>
                      </button>
                      <label className="include"><input type="checkbox" checked={chosen[file.filename]?.includes(finding.id) ?? false}
                        aria-label={`Include fix for ${rule.title} at line ${finding.line}`} disabled={busy}
                        onChange={(event) => includeFinding(finding, event.target.checked)} /></label>
                      {focused && <div className="finding-detail">
                        <p>{rule.detail}</p>
                        <div className="change"><code>{finding.before}</code><ArrowRight size={14} aria-hidden="true" /><code>{finding.after}</code></div>
                      </div>}
                    </div>
                  );
                })}
                {result?.manual.map((item, index) => (
                  <button className="manual-item" key={index} onClick={() => { setFocus({ filename: file.filename, line: item.line }); setView('source'); }}>
                    <span>{rules[item.rule].label} · Line {item.line}</span><strong>Manual review</strong>
                  </button>
                ))}
              </div>
              {summary && summary.before > 0 && (
                <div className="findings-footer">
                  <span>{selectedCount} selected in workspace</span>
                  <button className="button primary" disabled={busy || selectedCount === 0} onClick={() => startReview(reviewed, chosen)}>
                    <ArrowLeftRight size={16} aria-hidden="true" /> Verify selected fixes
                  </button>
                </div>
              )}
            </section>
          </div>
          <p className="sr-only" role="status">
            {busy ? 'Checking source.' : summary?.patched ? `Change receipt available. ${summary.after} findings remain.` :
              summary ? `${summary.before} proposed fixes. ${summary.manual} settings need manual review.` : ''}
          </p>
          {review && !!summary?.patched && <ReceiptPanel review={review} workshop={scenario === 'release'} />}
        </main>
      </div>
    </div>
  );
}
