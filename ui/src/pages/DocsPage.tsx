import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <div className="step">
      <div className="step-n">{n}</div>
      <div className="stack tight">
        <h3>{title}</h3>
        <div className="body-text">{children}</div>
      </div>
    </div>
  );
}

export function DocsPage() {
  return (
    <article className="page-doc">
      <header className="page-hero">
        <p className="eyebrow">Guide</p>
        <h1>CommitGenie — what it is and what to do</h1>
        <p className="lede">
          CommitGenie turns your <strong>staged git diff</strong> into a clear{' '}
          <strong>Conventional Commit</strong> message. Use the <strong>CLI</strong> in any repo, or the{' '}
          <strong>local UI</strong> to stage files, inspect diffs, lint the message, split large changes,
          and commit — with optional <strong>Ollama</strong> (local LLM), no cloud API keys.
        </p>
      </header>

      <section className="stack">
        <h2>Why this project exists</h2>
        <ul className="doc-list">
          <li>
            <strong>Faster, consistent commits</strong> — stop writing vague messages like “update” or
            “fix stuff”. CommitGenie proposes <code>feat</code> / <code>fix</code> / <code>docs</code>…
            from paths and hunks.
          </li>
          <li>
            <strong>Works offline by default</strong> — heuristic mode needs only Git + Node. Ollama is
            opt-in when you want richer wording.
          </li>
          <li>
            <strong>Safer merges</strong> — Risk Radar flags secrets paths, huge diffs, migrations, and
            mass deletes before you commit.
          </li>
          <li>
            <strong>Better PR hygiene</strong> — split planner, message lint, branch ticket footers, and
            PR title/body pack for GitHub.
          </li>
        </ul>
      </section>

      <section className="stack">
        <h2>Heuristic vs Ollama — do I need Ollama?</h2>
        <div className="body-text">
          <p>
            <strong>No.</strong> Default mode is <strong>heuristic</strong>: CommitGenie builds the message
            from staged file paths and diff keywords. It needs only <strong>Node + Git</strong>. Leave the
            Workspace <strong>LLM</strong> dropdown on <code>off (heuristic)</code>.
          </p>
          <p>
            <strong>Ollama</strong> is optional. If you install{' '}
            <a href="https://ollama.com" target="_blank" rel="noreferrer">
              Ollama
            </a>{' '}
            locally and choose LLM → <code>ollama</code>, wording can be refined by a local model. If
            Ollama is not installed or not running, keep heuristic — or if you select ollama anyway,
            CommitGenie <strong>falls back to heuristic</strong> instead of failing the whole flow.
          </p>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Mode</th>
                <th>Need Ollama?</th>
                <th>Works offline?</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Heuristic (default)</td>
                <td>No</td>
                <td>Yes</td>
              </tr>
              <tr>
                <td>Ollama</td>
                <td>Yes (local install + model pull)</td>
                <td>Yes (still local; no cloud keys)</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="stack">
        <h2>How to connect another project (navbar Repo field)</h2>
        <div className="body-text">
          <p>
            CommitGenie is <strong>not</strong> tied to this repo. The top bar field with placeholder{' '}
            <code>/path/to/other/project</code> is where you connect a different Git project.
          </p>
          <p>
            <strong>What to input:</strong> the absolute path to that project’s folder on your Mac (the
            folder that contains <code>.git</code>). Example:{' '}
            <code>/Users/fullstackdev-aa/open-source/mockflow-api</code>
          </p>
          <p>
            <strong>Not</strong> a GitHub URL. <strong>Not</strong> a file inside the repo — the project
            root only.
          </p>
          <p>
            <strong>Where to get the path:</strong>
          </p>
          <ul className="doc-list">
            <li>
              Terminal: <code>cd</code> into the project → run <code>pwd</code> → copy the line
            </li>
            <li>
              Finder: right-click folder → hold <strong>Option</strong> → Copy as Pathname
            </li>
            <li>Cursor/VS Code: right-click project root → Copy Path</li>
          </ul>
          <p>
            Then paste into the navbar field → click <strong>Open</strong>. Or pick a recent repo from the{' '}
            <strong>Repo</strong> dropdown. Recent paths are saved in{' '}
            <code>~/.commitgenie/repos.json</code>.
          </p>
          <pre>{`# CLI alternative (same idea)
cd commitgenie && npm link
cd /Users/you/code/my-app
commitgenie suggest
# or from anywhere:
commitgenie -C /Users/you/code/my-app ui`}</pre>
          <p>
            Full write-up: <code>docs/CONNECT.md</code>. Per-project rules: copy{' '}
            <code>.commitgenie.toml.example</code> into that project as <code>.commitgenie.toml</code>.
          </p>
        </div>
      </section>

      <section className="stack">
        <h2>Where to open the app</h2>
        <div className="body-text">
          <p>
            Development UI:{' '}
            <a href="http://127.0.0.1:5177">http://127.0.0.1:5177</a> (Vite) talking to the API on{' '}
            <code>:4177</code>.
          </p>
          <p>
            Single-port mode: <code>npm run ui</code> or <code>commitgenie ui</code> →{' '}
            <a href="http://127.0.0.1:4177">http://127.0.0.1:4177</a>.
          </p>
          <p>
            Markdown docs also live in the repo under <code>docs/USAGE.md</code> and{' '}
            <code>docs/FEATURES.md</code>. VS Code: see <code>vscode/README.md</code>.
          </p>
        </div>
      </section>

      <section className="stack">
        <h2>Menu explained</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Menu</th>
                <th>What it does</th>
                <th>What you do</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>
                  <Link to="/">Workspace</Link>
                </td>
                <td>Catch every dirty file, stage/unstage, diff, suggest, lint, commit</td>
                <td>Stage pending files → Suggest → edit → Commit</td>
              </tr>
              <tr>
                <td>
                  <Link to="/split">Split</Link>
                </td>
                <td>Group staged files into multiple Conventional Commits</td>
                <td>Review groups; stage one group at a time in git</td>
              </tr>
              <tr>
                <td>
                  <Link to="/docs">Docs</Link>
                </td>
                <td>This guide — why, how, CLI, features</td>
                <td>Read only</td>
              </tr>
              <tr>
                <td>
                  <Link to="/creator">Creator</Link>
                </td>
                <td>About the open-source author</td>
                <td>Links &amp; contact (also in footer)</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="body-text">
          If Workspace shows <strong>dirty 0 / staged 0</strong>, the connected repo is clean — that is
          correct. Edit a file (or open a dirty project path), then stage → Suggest → Commit.
        </p>
      </section>

      <section className="stack">
        <h2>What to do — step by step</h2>
        <div className="steps">
          <Step n={1} title="Install and start">
            <pre>{`cd commitgenie
npm install
npm run build
npm run ui:install
npm run ui:dev`}</pre>
            <p>
              Open <a href="http://127.0.0.1:5177">http://127.0.0.1:5177</a> (API on <code>:4177</code>).
              Keep the terminal running. The UI starts even if this folder is not a git repo — paste
              another project’s absolute path in the navbar and click <strong>Open</strong>.
            </p>
          </Step>

          <Step n={2} title="Make a change and catch it in Workspace">
            <p>
              Edit a file. CommitGenie polls git status (porcelain <code>-z</code>) so renames, spaces in
              paths, staged+unstaged, and untracked files show under <strong>Changes</strong>.
            </p>
            <p>
              Click a pending file → inspect the <strong>Diff</strong> → <strong>Stage selected</strong> or
              <strong> Stage all pending</strong>.
            </p>
          </Step>

          <Step n={3} title="Suggest, lint, and commit">
            <p>
              Click <strong>Suggest message</strong>. Review type / scope / confidence, Risk Radar, and
              Lint. Edit the message if needed, then <strong>Commit</strong> — or <strong>Copy PR pack</strong>{' '}
              for GitHub.
            </p>
          </Step>

          <Step n={4} title="Optional: hook + Ollama">
            <p>
              <strong>Install hook</strong> so empty <code>git commit</code> messages get filled via{' '}
              <code>prepare-commit-msg</code>. For LLM wording:{' '}
              <code>ollama pull llama3.2</code>, set LLM to <code>ollama</code> in the UI (or{' '}
              <code>COMMITGENIE_LLM=ollama</code>).
            </p>
          </Step>

          <Step n={5} title="Same power from the CLI">
            <pre>{`git add -p
commitgenie status          # every dirty path
commitgenie suggest
commitgenie lint
commitgenie split
commitgenie pr-pack
commitgenie commit -y
commitgenie doctor`}</pre>
          </Step>
        </div>
      </section>

      <section className="stack">
        <h2>Features at a glance</h2>
        <ul className="doc-list">
          <li>
            <strong>Change catcher</strong> — <code>git status --porcelain -z</code> + numstat so spaces,
            renames, and line counts are reliable.
          </li>
          <li>
            <strong>Heuristic classifier</strong> — paths + hunk keywords → Conventional Commit type/scope.
          </li>
          <li>
            <strong>Risk Radar</strong> — secrets-like paths, migrations, lockfile-only, huge diffs.
          </li>
          <li>
            <strong>Message lint</strong> — conventional header, subject length, vague subjects, WIP markers.
          </li>
          <li>
            <strong>Commit Split</strong> — propose several commits from one big stage.
          </li>
          <li>
            <strong>Branch tickets</strong> — <code>Refs:</code> / <code>Closes:</code> from branch names
            like <code>feat/ABC-123-login</code>.
          </li>
          <li>
            <strong>Style match</strong> — recent history hint so new messages match the repo’s voice.
          </li>
          <li>
            <strong>PR pack</strong> — title + body ready for a pull request.
          </li>
          <li>
            <strong>prepare-commit-msg hook</strong> — fill empty messages on <code>git commit</code>.
          </li>
        </ul>
      </section>

      <section className="stack">
        <h2>Common mistakes</h2>
        <ul className="doc-list">
          <li>
            Running <code>suggest</code> with <strong>nothing staged</strong> — stage first (UI or{' '}
            <code>git add</code>). The CLI lists pending files when this happens.
          </li>
          <li>
            Expecting unstaged edits in the commit — only <strong>staged</strong> content is committed.
          </li>
          <li>
            Using port <code>4177</code> as the Vite UI URL — in <code>ui:dev</code>, open{' '}
            <code>5177</code> in the browser (<code>4177</code> is the API / single-port build).
          </li>
          <li>
            Pasting a GitHub URL into the navbar — use a local absolute folder path (<code>pwd</code>).
          </li>
        </ul>
      </section>

      <section className="stack">
        <h2>Quick checklist</h2>
        <ul className="doc-list">
          <li>
            UI opens on <a href="http://127.0.0.1:5177">http://127.0.0.1:5177</a>
          </li>
          <li>Navbar Open switches to another git root (absolute path)</li>
          <li>
            LLM stays on <code>off (heuristic)</code> unless Ollama is installed
          </li>
          <li>Stage pending → Suggest → lint/risk look sane → Commit</li>
          <li>
            CLI: <code>commitgenie -C /path/to/repo suggest</code>
          </li>
          <li>
            <code>commitgenie doctor</code> / <code>check --range</code> / <code>changelog</code> work
          </li>
        </ul>
      </section>

      <section className="card stack">
        <h2>More reading</h2>
        <p className="body-text">
          Repo files: <code>docs/USAGE.md</code>, <code>docs/FEATURES.md</code>,{' '}
          <code>docs/CONNECT.md</code>, <code>README.md</code>. Creator page:{' '}
          <Link to="/creator">About creator</Link>.
        </p>
      </section>

      <div className="btn-row">
        <Link to="/" className="btn primary">
          Open Workspace
        </Link>
        <Link to="/creator" className="btn">
          About creator
        </Link>
      </div>
    </article>
  );
}
