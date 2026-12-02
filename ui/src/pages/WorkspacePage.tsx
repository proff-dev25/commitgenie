import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  api,
  type DiffHunk,
  type LintIssue,
  type RiskFlag,
  type StatusPayload,
  type SuggestPayload,
} from '../api';

type Selection = { path: string; staged: boolean } | null;

function DiffView({ text }: { text: string }) {
  if (!text.trim()) return <p className="empty">No diff for this file.</p>;
  return (
    <pre className="diff">
      {text.split('\n').map((line, i) => {
        let cls = '';
        if (line.startsWith('+') && !line.startsWith('+++')) cls = 'add';
        else if (line.startsWith('-') && !line.startsWith('---')) cls = 'del';
        else if (line.startsWith('@@') || line.startsWith('diff ')) cls = 'meta';
        return (
          <span key={i} className={cls}>
            {line}
            {'\n'}
          </span>
        );
      })}
    </pre>
  );
}

function FlagList({ title, items }: { title: string; items: Array<RiskFlag | LintIssue> }) {
  if (!items.length) return null;
  return (
    <div className="flag-block">
      <p className="section-label">{title}</p>
      <ul className="flag-list">
        {items.map((item) => (
          <li key={`${item.code}-${item.message}`} className={`flag ${item.level}`}>
            <strong>{item.level}</strong> {item.message}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function WorkspacePage() {
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [suggest, setSuggest] = useState<SuggestPayload | null>(null);
  const [message, setMessage] = useState('');
  const [lint, setLint] = useState<LintIssue[]>([]);
  const [llm, setLlm] = useState<'off' | 'ollama'>('off');
  const [watch, setWatch] = useState(true);
  const [selection, setSelection] = useState<Selection>(null);
  const [diff, setDiff] = useState('');
  const [hunks, setHunks] = useState<DiffHunk[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const s = await api.status();
    setStatus(s);
    return s;
  }, []);

  const loadSuggest = useCallback(
    async (mode?: 'off' | 'ollama') => {
      setBusy(true);
      setError(null);
      setToast(null);
      try {
        const result = await api.suggest(mode ?? llm);
        setSuggest(result);
        setMessage(result.text);
        setLint(result.lint);
      } catch (err) {
        setSuggest(null);
        setMessage('');
        setLint([]);
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setBusy(false);
      }
    },
    [llm],
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const s = await api.status();
        if (cancelled) return;
        setStatus(s);
        const mode = s.settings.llm === 'ollama' ? 'ollama' : 'off';
        setLlm(mode);
        if (s.staged.length) {
          const result = await api.suggest(mode);
          if (cancelled) return;
          setSuggest(result);
          setMessage(result.text);
          setLint(result.lint);
        }
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!watch) return;
    const id = window.setInterval(() => {
      void refresh().catch(() => undefined);
    }, 2500);
    return () => window.clearInterval(id);
  }, [watch, refresh]);

  useEffect(() => {
    if (!selection) {
      setDiff('');
      setHunks([]);
      return;
    }
    void (async () => {
      try {
        const [diffRes, hunkRes] = await Promise.all([
          api.diff(selection.path, selection.staged),
          api.hunks(selection.path, selection.staged),
        ]);
        setDiff(diffRes.diff);
        setHunks(hunkRes.hunks);
      } catch (err) {
        setDiff(err instanceof Error ? err.message : String(err));
        setHunks([]);
      }
    })();
  }, [selection]);

  useEffect(() => {
    if (!message.trim()) {
      setLint([]);
      return;
    }
    const t = window.setTimeout(() => {
      void api.lint(message).then((r) => setLint(r.issues)).catch(() => undefined);
    }, 350);
    return () => window.clearTimeout(t);
  }, [message]);

  const pending = useMemo(() => {
    if (!status) return [];
    return [...status.unstaged, ...status.untracked];
  }, [status]);

  async function onStage(paths: string[]) {
    setBusy(true);
    setError(null);
    try {
      await api.stage(paths);
      await refresh();
      await loadSuggest();
      setToast(`Staged ${paths.length} path(s)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onUnstage(paths: string[]) {
    setBusy(true);
    setError(null);
    try {
      await api.unstage(paths);
      const s = await refresh();
      if (s.staged.length) await loadSuggest();
      else {
        setSuggest(null);
        setMessage('');
        setLint([]);
      }
      setToast(`Unstaged ${paths.length} path(s)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onCommit() {
    if (!message.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.commit(message);
      setToast(res.output || 'Commit created');
      setSuggest(null);
      setMessage('');
      setLint([]);
      setSelection(null);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function onHook(action: 'install' | 'uninstall') {
    setBusy(true);
    setError(null);
    try {
      await api.hook(action, action === 'install');
      await refresh();
      setToast(action === 'install' ? 'Hook installed' : 'Hook removed');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  async function copyText(label: string, text: string) {
    await navigator.clipboard.writeText(text);
    setToast(`Copied ${label}`);
  }

  return (
    <div className="workspace">
      <header className="page-hero compact">
        <p className="eyebrow">Workspace</p>
        <h1>
          Commit<span className="accent">Genie</span>
        </h1>
        <p className="lede">
          Catch every dirty path, stage what belongs together, and ship a Conventional Commit — with risk
          checks and live lint. Same engine as the CLI.
        </p>
        <div className="meta-row">
          {status ? (
            <>
              <span className="pill">
                branch <strong>{status.branch}</strong>
              </span>
              <span className="pill">
                dirty <strong>{status.dirtyCount}</strong>
              </span>
              <span className="pill">
                staged{' '}
                <strong>
                  {status.staged.length} (+{status.stagedAdditions}/-{status.stagedDeletions})
                </strong>
              </span>
              <span className="pill">
                pending{' '}
                <strong>
                  {pending.length} (+{status.unstagedAdditions}/-{status.unstagedDeletions})
                </strong>
              </span>
              {(status.ahead > 0 || status.behind > 0) && (
                <span className="pill warn">
                  ↑{status.ahead} ↓{status.behind}
                </span>
              )}
              <span className={`pill ${status.hookInstalled ? 'ok' : 'warn'}`}>
                hook {status.hookInstalled ? 'on' : 'off'}
              </span>
            </>
          ) : (
            <span className="pill">loading repo…</span>
          )}
        </div>
      </header>

      <div className="toolbar">
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => void refresh().then(() => undefined)}
        >
          Refresh
        </button>
        <label className="watch">
          <input type="checkbox" checked={watch} onChange={(e) => setWatch(e.target.checked)} />
          Auto-watch
        </label>
        <button
          type="button"
          className="btn"
          disabled={busy || !pending.length}
          onClick={() => void onStage(pending.map((f) => f.path))}
        >
          Stage all pending
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={busy || !(status?.staged.length)}
          onClick={() => void loadSuggest()}
        >
          Suggest message
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy || !message.trim()}
          onClick={() => void copyText('message', message)}
        >
          Copy message
        </button>
        <button
          type="button"
          className="btn"
          disabled={busy || !suggest?.pr}
          onClick={() =>
            void copyText(
              'PR pack',
              suggest ? `TITLE: ${suggest.pr.title}\n\n${suggest.pr.body}` : '',
            )
          }
        >
          Copy PR pack
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={busy || !message.trim()}
          onClick={() => void onCommit()}
        >
          Commit
        </button>
        <Link to="/split" className="btn">
          Split planner
        </Link>
        <button
          type="button"
          className="btn ghost"
          disabled={busy}
          onClick={() => void onHook(status?.hookInstalled ? 'uninstall' : 'install')}
        >
          {status?.hookInstalled ? 'Uninstall hook' : 'Install hook'}
        </button>
        <button
          type="button"
          className="btn ghost"
          disabled={busy}
          onClick={() => {
            void (async () => {
              setBusy(true);
              try {
                const r = await api.undo(false);
                setToast(r.message);
                await refresh();
              } catch (err) {
                setError(err instanceof Error ? err.message : String(err));
              } finally {
                setBusy(false);
              }
            })();
          }}
        >
          Undo last commit
        </button>
        <button
          type="button"
          className="btn ghost"
          disabled={busy}
          onClick={() => {
            void (async () => {
              try {
                const r = await api.changelog();
                await navigator.clipboard.writeText(r.text);
                setToast(`Changelog copied (since ${r.since ?? 'start'})`);
              } catch (err) {
                setError(err instanceof Error ? err.message : String(err));
              }
            })();
          }}
        >
          Copy changelog
        </button>
      </div>

      {error && <pre className="error-box">{error}</pre>}
      {toast && <p className="toast">{toast}</p>}

      {status && status.dirtyCount === 0 && (
        <p className="toast ok-hint" role="status">
          Repo open: <code>{status.cwd || status.root}</code> — working tree is clean (nothing to
          stage). Edit a file in that project (or open a dirty repo), then Refresh — Pending will list
          changes.
        </p>
      )}

      <div className="layout-3">
        <section className="panel">
          <div className="panel-head">
            Changes
            <small>caught via porcelain -z</small>
          </div>
          <div className="panel-body">
            <p className="section-label">Staged ({status?.staged.length ?? 0})</p>
            {!status?.staged.length && (
              <p className="empty">
                {status && status.dirtyCount === 0
                  ? 'Working tree clean — no staged files yet.'
                  : 'Nothing staged. Stage from Pending, then Suggest.'}
              </p>
            )}
            {status?.staged.map((f) => (
              <button
                key={`s-${f.path}`}
                type="button"
                className={`file ${selection?.path === f.path && selection.staged ? 'active' : ''}`}
                onClick={() => setSelection({ path: f.path, staged: true })}
              >
                <span className="xy">{f.status}</span>
                <span className="path" title={f.path}>
                  {f.path}
                </span>
                <span className="counts">
                  <span className="add">+{f.additions}</span>{' '}
                  <span className="del">-{f.deletions}</span>
                </span>
              </button>
            ))}
            {!!status?.staged.length && (
              <div className="file-actions">
                <button
                  type="button"
                  className="btn ghost"
                  disabled={busy}
                  onClick={() => void onUnstage(status.staged.map((f) => f.path))}
                >
                  Unstage all
                </button>
                {selection?.staged && (
                  <button
                    type="button"
                    className="btn ghost"
                    disabled={busy}
                    onClick={() => void onUnstage([selection.path])}
                  >
                    Unstage selected
                  </button>
                )}
              </div>
            )}

            <p className="section-label">Pending ({pending.length})</p>
            {!pending.length && (
              <p className="empty">
                {status && status.dirtyCount === 0
                  ? 'No local changes in this repo. Make an edit, then it appears here.'
                  : 'No unstaged or untracked files.'}
              </p>
            )}
            {pending.map((f) => (
              <button
                key={`p-${f.path}`}
                type="button"
                className={`file ${selection?.path === f.path && !selection.staged ? 'active' : ''}`}
                onClick={() => setSelection({ path: f.path, staged: false })}
              >
                <span className="xy">{f.xy}</span>
                <span className="path" title={f.path}>
                  {f.path}
                  {f.fromPath ? ` ← ${f.fromPath}` : ''}
                </span>
                <span className="counts">
                  {f.untracked ? (
                    'new'
                  ) : (
                    <>
                      <span className="add">+{f.additions}</span>{' '}
                      <span className="del">-{f.deletions}</span>
                    </>
                  )}
                </span>
              </button>
            ))}
            {selection && !selection.staged && (
              <div className="file-actions">
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => void onStage([selection.path])}
                >
                  Stage selected
                </button>
              </div>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            Diff & hunks
            <small>{selection ? selection.path : 'select a file'}</small>
          </div>
          <div className="panel-body">
            {!selection ? (
              <p className="empty">Select a staged or pending file to inspect its diff and stage hunks.</p>
            ) : (
              <>
                {!!hunks.length && (
                  <div className="hunk-list">
                    <p className="section-label">
                      Hunks ({selection.staged ? 'staged → unstage' : 'unstaged → stage'})
                    </p>
                    {hunks.map((h, index) => (
                      <div key={h.id} className="hunk">
                        <div className="hunk-meta">
                          <span>
                            {h.header} (+{h.additions}/-{h.deletions})
                          </span>
                          <button
                            type="button"
                            className="btn ghost"
                            disabled={busy}
                            onClick={() => {
                              void (async () => {
                                setBusy(true);
                                setError(null);
                                try {
                                  await api.hunk(
                                    selection.path,
                                    index,
                                    selection.staged ? 'unstage' : 'stage',
                                  );
                                  await refresh();
                                  if (!selection.staged) await loadSuggest();
                                  const next = await api.hunks(selection.path, selection.staged);
                                  setHunks(next.hunks);
                                  const d = await api.diff(selection.path, selection.staged);
                                  setDiff(d.diff);
                                  setToast(
                                    selection.staged
                                      ? `Unstaged hunk #${index}`
                                      : `Staged hunk #${index}`,
                                  );
                                } catch (err) {
                                  setError(err instanceof Error ? err.message : String(err));
                                } finally {
                                  setBusy(false);
                                }
                              })();
                            }}
                          >
                            {selection.staged ? 'Unstage hunk' : 'Stage hunk'}
                          </button>
                        </div>
                        <pre>{h.preview}</pre>
                      </div>
                    ))}
                  </div>
                )}
                <DiffView text={diff} />
              </>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            Commit
            <small>{suggest?.message.source ?? 'draft'}</small>
          </div>
          <div className="llm-row">
            <label htmlFor="llm">LLM</label>
            <select
              id="llm"
              value={llm}
              onChange={(e) => setLlm(e.target.value as 'off' | 'ollama')}
            >
              <option value="off">off (heuristic)</option>
              <option value="ollama">ollama</option>
            </select>
            {suggest?.ticket && (
              <span className="pill ok">ticket {suggest.ticket}</span>
            )}
          </div>

          {suggest && (
            <div className="stats">
              <div className="stat">
                <label>Type</label>
                <b>{suggest.classification.type}</b>
              </div>
              <div className="stat">
                <label>Scope</label>
                <b>{suggest.classification.scope ?? '—'}</b>
              </div>
              <div className="stat">
                <label>Confidence</label>
                <b>{Math.round(suggest.classification.confidence * 100)}%</b>
              </div>
              <div className="stat">
                <label>Breaking</label>
                <b>{suggest.classification.breaking ? 'yes' : 'no'}</b>
              </div>
            </div>
          )}

          <FlagList title="Risk radar" items={suggest?.risk ?? []} />
          <FlagList title="Message lint" items={lint} />

          {suggest?.styleHint && <p className="style-hint">{suggest.styleHint}</p>}

          <div className="panel-body grow">
            <textarea
              className="message-box"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                status?.staged.length
                  ? 'Click Suggest message…'
                  : 'Stage files first, then Suggest message'
              }
            />
          </div>

          {!!suggest?.classification.reasons.length && (
            <>
              <p className="section-label pad">Signals</p>
              <ul className="reasons">
                {suggest.classification.reasons.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
            </>
          )}

          {!!suggest?.history.length && (
            <>
              <p className="section-label pad">Recent style</p>
              <ul className="history">
                {suggest.history.slice(0, 6).map((h) => (
                  <li key={h.hash}>
                    <code>{h.hash}</code> {h.subject}
                  </li>
                ))}
              </ul>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
