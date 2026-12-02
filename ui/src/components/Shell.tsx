import type { ReactNode } from 'react';
import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { api, type RememberedRepo } from '../api';
import { creator } from '../lib/creator';

export function Shell({ children }: { children: ReactNode }) {
  const [active, setActive] = useState('');
  const [repos, setRepos] = useState<RememberedRepo[]>([]);
  const [customPath, setCustomPath] = useState('');

  async function loadRepos() {
    try {
      const data = await api.repos();
      setActive(data.active);
      setRepos(data.repos);
    } catch {
      /* API may be starting */
    }
  }

  useEffect(() => {
    void loadRepos();
  }, []);

  async function onSwitch(root: string) {
    if (!root || root === active) return;
    await api.switchRepo(root);
    window.location.reload();
  }

  return (
    <div className="shell">
      <div className="shell-glow" aria-hidden />
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="brand-link">
            <span className="brand-name">
              Commit<span>Genie</span>
            </span>
            <span className="brand-mark">commits</span>
          </Link>
          <div className="repo-picker">
            <label htmlFor="repo-select">Repo</label>
            <select
              id="repo-select"
              value={active}
              onChange={(e) => void onSwitch(e.target.value)}
              title={active || 'Select a git repo'}
            >
              {!active && <option value="">Select a git repo…</option>}
              {active && !repos.some((r) => r.root === active) && (
                <option value={active}>{active}</option>
              )}
              {repos.map((r) => (
                <option key={r.root} value={r.root}>
                  {r.name} — {r.root}
                </option>
              ))}
            </select>
            <form
              className="repo-add"
              onSubmit={(e) => {
                e.preventDefault();
                if (customPath.trim()) void onSwitch(customPath.trim());
              }}
            >
              <input
                value={customPath}
                onChange={(e) => setCustomPath(e.target.value)}
                placeholder="/Users/you/code/my-app"
                title="Absolute path to another git repo root (run pwd there). See Docs → How to connect."
                aria-label="Absolute path to another git repo root"
              />
              <button type="submit" className="btn ghost">
                Open
              </button>
            </form>
          </div>
          <nav className="nav">
            <NavLink to="/" end className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>
              Workspace
            </NavLink>
            <NavLink to="/split" className={({ isActive }) => (isActive ? 'nav-link active' : 'nav-link')}>
              Split
            </NavLink>
            <NavLink to="/docs" className={({ isActive }) => (isActive ? 'nav-link docs active' : 'nav-link docs')}>
              Docs
            </NavLink>
          </nav>
        </div>
      </header>

      <main className="main">{children}</main>

      <footer className="site-footer">
        <div className="site-footer-inner">
          <div className="site-footer-copy">
            <p>
              Context-aware Conventional Commits from your staged git diff — CLI and local UI, optional
              Ollama, no cloud keys required.
            </p>
            <p>
              Created by{' '}
              <Link to="/creator" className="accent-link">
                {creator.name}
              </Link>{' '}
              — {creator.title}
            </p>
            <div className="site-footer-links">
              <Link to="/creator">About creator</Link>
              <Link to="/docs">Docs</Link>
              <a href={creator.links.portfolio} target="_blank" rel="noreferrer">
                Portfolio
              </a>
              <a
                href={creator.githubAccounts[0]?.href ?? '/creator'}
                target="_blank"
                rel="noreferrer"
              >
                GitHub
              </a>
              <a href={creator.links.linkedin} target="_blank" rel="noreferrer">
                LinkedIn
              </a>
              <a href={creator.links.blog} target="_blank" rel="noreferrer">
                Blog
              </a>
              <a href={creator.resumePath} target="_blank" rel="noreferrer">
                Resume
              </a>
            </div>
          </div>
          <p className="site-footer-meta">v0.1.0 · MIT · CommitGenie</p>
        </div>
      </footer>
    </div>
  );
}
