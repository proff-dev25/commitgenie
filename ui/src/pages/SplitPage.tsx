import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, type SplitGroup, type StatusPayload } from '../api';

export function SplitPage() {
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [groups, setGroups] = useState<SplitGroup[]>([]);
  const [style, setStyle] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const [s, a] = await Promise.all([api.status(), api.analyze()]);
      setStatus(s);
      setGroups(a.split);
      setStyle(a.styleHint);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <article className="page-doc">
      <header className="page-hero">
        <p className="eyebrow">Planner</p>
        <h1>Commit Split</h1>
        <p className="lede">
          Large staged sets are hard to review. CommitGenie groups files by inferred type and scope so you
          can land several clean Conventional Commits instead of one mega-commit.
        </p>
        <div className="btn-row">
          <button type="button" className="btn primary" disabled={busy} onClick={() => void load()}>
            Refresh plan
          </button>
          <Link to="/" className="btn">
            Back to Workspace
          </Link>
        </div>
      </header>

      {error && <pre className="error-box">{error}</pre>}

      <section className="meta-row">
        <span className="pill">
          staged <strong>{status?.staged.length ?? 0}</strong>
        </span>
        <span className="pill">
          groups <strong>{groups.length}</strong>
        </span>
        {style && <span className="pill ok">{style}</span>}
      </section>

      {!groups.length && (
        <p className="body-text">
          No split plan yet. Stage a mix of files (e.g. tests + docs + source) in{' '}
          <Link to="/">Workspace</Link>, then refresh.
        </p>
      )}

      <div className="split-list">
        {groups.map((g, idx) => (
          <section key={g.id} className="card stack">
            <div className="split-head">
              <span className="step-n small">{idx + 1}</span>
              <div>
                <h2 className="mono-title">{g.suggestedSubject}</h2>
                <p className="muted">{g.rationale}</p>
              </div>
            </div>
            <ul className="path-list">
              {g.paths.map((p) => (
                <li key={p}>
                  <code>{p}</code>
                </li>
              ))}
            </ul>
            <pre className="hint-pre">{`git restore --staged .
git add -- ${g.paths.map((p) => (p.includes(' ') ? `"${p}"` : p)).join(' ')}
commitgenie commit -y`}</pre>
          </section>
        ))}
      </div>
    </article>
  );
}
