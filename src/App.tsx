import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  ArrowDownToLine, ArrowLeftRight, ArrowRight, Check, ChevronRight, CircleHelp, ClipboardPenLine,
  Code2, FileCode2, FileDiff, Fingerprint, LockKeyhole, ScanLine, ShieldCheck,
} from 'lucide-react';
import { cases, type CaseId } from './review/cases.js';
import {
  defaultOrigin, rules, sourceLimit, type Receipt, type ReviewMessage, type ReviewRequest, type ReviewResult,
} from './review/model.js';

function download(name: string, content: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Code({ source, highlight }: { source: string; highlight?: number }) {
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
  }, [highlight]);
  return (
    <pre className="code-scroll" tabIndex={0} aria-label="Source code">
      <code>{source.trimEnd().split(/\r?\n/).map((line, index) => (
        <span key={index} className={highlight === index + 1 ? 'code-row highlighted' : 'code-row'}
          ref={highlight === index + 1 ? lineRef : undefined}>
          <span className="line-number" aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>
          <span className={line.startsWith('import') ? 'token-import' : line.startsWith('const') ? 'token-const' : ''}>{line || ' '}</span>
        </span>
      ))}</code>
    </pre>
  );
}

function ReceiptPanel({ receipt, filename }: { receipt: Receipt; filename: string }) {
  const checks = [
    ['Source parsed', 'The updated file passed the TypeScript syntax check.'],
    ['Review repeated', `${receipt.remaining} of ${receipt.result.findings.length} findings remain in this profile.`],
    ['Routes preserved', `${receipt.result.routeCount} recognized route declarations match the original source.`],
  ];
  return (
    <section className="receipt" aria-labelledby="receipt-title">
      <div className="receipt-header">
        <div className="section-heading">
          <span className="section-icon"><Fingerprint size={19} aria-hidden="true" /></span>
          <div><h2 id="receipt-title">Change receipt</h2><p>Static verification for {filename}</p></div>
        </div>
        <div className="exports">
          <button className="button secondary" onClick={() => download(`${filename}.patch`, receipt.patch)}><ArrowDownToLine size={16} aria-hidden="true" /> Patch</button>
          <button className="button secondary" onClick={() => download(filename, receipt.source)}><ArrowDownToLine size={16} aria-hidden="true" /> Updated file</button>
          <button className="button secondary" onClick={() => {
            const report = {
              filename, verification: 'static', ruleCoverage: Object.keys(rules),
              findingsBefore: receipt.result.findings.length, findingsAfter: receipt.remaining,
              checksInspected: receipt.result.inspected, unresolvedChecks: receipt.remainingUnresolved,
              selectedFixes: receipt.result.findings
                .filter(({ id }) => receipt.selected.includes(id))
                .map(({ rule, line, column }) => ({ rule, line, column })),
              routesUnchanged: receipt.routesUnchanged, recognizedRoutes: receipt.result.routeCount,
            };
            download(`${filename}.receipt.json`, JSON.stringify(report, null, 2) + '\n', 'application/json');
          }}><ArrowDownToLine size={16} aria-hidden="true" /> Receipt</button>
        </div>
      </div>
      <ul className="checks">
        {checks.map(([name, detail]) => (
          <li key={name}><Check size={17} aria-hidden="true" /><div><strong>{name}</strong><p>{detail}</p></div></li>
        ))}
      </ul>
    </section>
  );
}

export default function App() {
  const [current, setCurrent] = useState<CaseId>('workshop');
  const [customSource, setCustomSource] = useState('');
  const [origin, setOrigin] = useState(defaultOrigin);
  const [result, setResult] = useState<ReviewResult>();
  const [receipt, setReceipt] = useState<Receipt>();
  const [chosen, setChosen] = useState<string[]>([]);
  const [focused, setFocused] = useState<string>();
  const [view, setView] = useState<'source' | 'patch'>('source');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const workerRef = useRef<Worker>(null);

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
      const { result, receipt } = event.data;
      setResult(result);
      setReceipt(receipt);
      if (receipt) {
        setView('patch');
      } else {
        setChosen(result.findings.map((finding) => finding.id));
        setFocused(result.findings[0]?.id);
      }
    };
    worker.onerror = () => {
      workerRef.current = null;
      setBusy(false);
      setError('The review worker stopped. Reload to try again.');
    };
    worker.postMessage({ ...cases.workshop, origin: defaultOrigin } satisfies ReviewRequest);
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  const active = cases[current];
  const source = current === 'custom' ? customSource : active.source;
  const activeFinding = result?.findings.find(({ id }) => id === focused);
  const startReview = (request: ReviewRequest) => {
    if (!workerRef.current) {
      setError('The review worker is unavailable. Reload to try again.');
      return;
    }
    setError('');
    setBusy(true);
    workerRef.current.postMessage(request);
  };
  const resetResult = () => {
    setResult(undefined);
    setReceipt(undefined);
    setChosen([]);
    setFocused(undefined);
    setError('');
    setView('source');
  };
  const openCase = (id: CaseId) => {
    if (id === current) return;
    setCurrent(id);
    resetResult();
    const sample = cases[id];
    if (id !== 'custom') startReview({ source: sample.source, filename: sample.filename, origin });
  };
  const submitReview = (event: FormEvent) => {
    event.preventDefault();
    resetResult();
    startReview({ source, filename: active.filename, origin });
  };

  return (
    <div className="app">
      <a className="skip" href="#workspace">Skip to workspace</a>
      <header className="topbar">
        <a className="brand" href="./"><span className="brand-icon"><ShieldCheck size={23} aria-hidden="true" /></span>Aegis<span>Patch</span></a>
        <span className="top-label"><LockKeyhole size={14} aria-hidden="true" /> Runs in your browser</span>
      </header>
      <div className="layout">
        <aside className="sidebar" aria-label="Review files">
          <div className="rail-heading">WORKSPACE</div>
          {Object.entries(cases).map(([key, entry]) => {
            const id = key as CaseId;
            const Icon = id === 'custom' ? ClipboardPenLine : FileCode2;
            return (
              <button className="case" key={id} aria-pressed={current === id} disabled={busy} onClick={() => openCase(id)}>
                <Icon size={19} aria-hidden="true" />
                <span><strong>{entry.title}</strong><small>{entry.caption}</small></span>
                {current === id && <ChevronRight className="case-arrow" size={15} aria-hidden="true" />}
              </button>
            );
          })}
          <details className="scope">
            <summary><CircleHelp size={16} aria-hidden="true" /> Review scope</summary>
            <p>Checks three Express middleware settings with literal options in one JavaScript or TypeScript file. Dynamic options need manual review. Verification covers syntax, these rules and recognized route declarations.</p>
          </details>
        </aside>

        <main id="workspace">
          <div className="intro">
            <div className="eyebrow"><ScanLine size={16} aria-hidden="true" /> EXPRESS CONFIGURATION REVIEW</div>
            <h1>Review the patch.<br /><span>Keep the proof.</span></h1>
            <p>Find configuration changes worth reviewing, choose what to fix, and produce a receipt for every change.</p>
          </div>

          <form className="review-bar" onSubmit={submitReview}>
            <div className="input-group">
              <label htmlFor="origin">Allowed dashboard origin</label>
              <input id="origin" value={origin} spellCheck={false} autoComplete="off" type="text"
                placeholder={defaultOrigin} disabled={busy} onChange={(event) => {
                  setOrigin(event.target.value);
                  resetResult();
                }} />
            </div>
            <button className="button secondary" disabled={busy || !source.trim()}><ScanLine size={17} aria-hidden="true" />{busy ? 'Checking source…' : 'Review source'}</button>
          </form>

          {error && <p className="error" role="alert">{error}</p>}
          <div className="workbench" aria-busy={busy}>
            <section className="panel editor" aria-label="Source and patch">
              <div className="panel-bar">
                <div className="file-title"><FileCode2 size={16} aria-hidden="true" />{active.filename}</div>
                <div className="views" role="group" aria-label="Code view">
                  <button aria-pressed={view === 'source'} onClick={() => setView('source')}><Code2 size={15} aria-hidden="true" /> Source</button>
                  <button aria-pressed={view === 'patch'} disabled={!receipt} onClick={() => setView('patch')}><FileDiff size={15} aria-hidden="true" /> Patch</button>
                </div>
              </div>
              {view === 'patch' && receipt ? (
                <pre className="code-scroll diff" tabIndex={0} aria-label="Unified patch"><code>
                  {receipt.patch.trimEnd().split('\n').map((line, index) => (
                    <span className={line.startsWith('+') ? 'added' : line.startsWith('-') ? 'removed' : line.startsWith('@@') ? 'hunk' : ''}
                      key={index}>{line || ' '}</span>
                  ))}
                </code></pre>
              ) : current === 'custom' ? (
                <textarea className="source-input" aria-label="JavaScript or TypeScript source" value={customSource}
                  placeholder="Paste an Express app that uses default imports…" spellCheck={false} maxLength={sourceLimit}
                  disabled={busy} onChange={(event) => { setCustomSource(event.target.value); resetResult(); }} />
              ) : (
                <Code source={source} highlight={activeFinding?.line} />
              )}
              <div className="editor-footer">
                <span><Code2 size={14} aria-hidden="true" /> JavaScript / TypeScript</span>
                <span>{source.trim() ? `${source.trimEnd().split(/\r?\n/).length} lines` : 'Single source file'}</span>
              </div>
            </section>
            <section className="panel findings" aria-labelledby="findings-title">
              <div className="panel-bar">
                <h2 id="findings-title"><ScanLine size={18} aria-hidden="true" /> Findings</h2>
                {result && <span className="count">{result.findings.length}</span>}
              </div>
              <div className="findings-body">
                {!result && <p className="empty">{busy ? 'Reading Express configuration…' : 'Review the source to see proposed changes.'}</p>}
                {result?.findings.length === 0 && (
                  <div className="empty">
                    <ShieldCheck size={27} aria-hidden="true" />
                    <strong>{result.inspected === 0 ? 'No supported settings found' : result.unresolved === 0 ? 'No findings in this profile' : 'Some settings need manual review'}</strong>
                    <p>{result.inspected === 0 ? 'Use a top-level Express app with an inline middleware call.' : `${result.inspected} settings checked using the Express review profile.`}</p>
                  </div>
                )}
                {result?.findings.map((finding) => {
                  const rule = rules[ finding.rule ];
                  const isFocused = focused === finding.id;
                  return (
                    <div className={isFocused ? 'finding selected' : 'finding'} key={finding.id}>
                      <button className="finding-main" onClick={() => { setFocused(finding.id); setView('source'); }}
                        aria-pressed={isFocused}>
                        <span className="finding-ref">{rule.label} <span>Line {finding.line}</span></span>
                        <strong>{rule.title}</strong>
                      </button>
                      <label className="include"><input type="checkbox" checked={chosen.includes(finding.id)}
                        aria-label={`Include fix for ${rule.title} at line ${finding.line}`} disabled={busy} onChange={(event) => {
                          const included = event.target.checked;
                          setChosen((previous) => included ? [...previous, finding.id] : previous.filter((id) => id !== finding.id));
                          setReceipt(undefined);
                          setView('source');
                        }} /></label>
                      {isFocused && <div className="finding-detail">
                        <p>{rule.detail}</p>
                        <div className="change"><code>{finding.before}</code><ArrowRight size={14} aria-hidden="true" /><code>{finding.after}</code></div>
                      </div>}
                    </div>
                  );
                })}
                {result ? <p className="coverage">
                  {result.inspected} settings reviewed{result.unresolved > 0 && ` · ${result.unresolved} need manual review`}
                </p> : null}
              </div>
              {result && result.findings.length > 0 && (
                <div className="findings-footer">
                  <span>{chosen.length} selected</span>
                  <button className="button primary" disabled={busy || chosen.length === 0} onClick={() => {
                    startReview({ source, filename: active.filename, origin, selected: chosen });
                  }}>
                    <ArrowLeftRight size={16} aria-hidden="true" /> Verify selected fixes
                  </button>
                </div>
              )}
            </section>
          </div>
          <p className="sr-only" role="status">
            {busy ? 'Checking source.' : receipt ? `Change receipt available. ${receipt.remaining} findings remain.` :
              result ? `${result.findings.length} proposed fixes. ${result.unresolved} settings need manual review.` : ''}
          </p>
          {receipt && <ReceiptPanel receipt={receipt} filename={active.filename} />}
        </main>
      </div>
    </div>
  );
}
