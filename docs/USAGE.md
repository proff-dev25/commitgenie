# CommitGenie — Usage Guide

## Why this project

CommitGenie helps developers write **clear Conventional Commits** from the **staged git diff**, without pasting secrets into a cloud LLM.

Use it when you want:

- Consistent `feat` / `fix` / `docs` / … messages across a team
- A local dashboard to stage, inspect diffs, lint, and commit
- Safety checks (secrets-like paths, huge diffs, migrations) before you hit enter
- Optional local Ollama wording — **heuristic mode works with zero extras**

## Heuristic vs Ollama

| Mode | Need Ollama? | Notes |
| --- | --- | --- |
| **Heuristic** (default, LLM = off) | **No** | Message from paths + diff keywords. Fully offline. |
| **Ollama** | Yes | Optional richer wording. If Ollama is missing/down, falls back to heuristic. |

Leave **LLM → off (heuristic)** unless you have [Ollama](https://ollama.com) installed and a model pulled (`ollama pull llama3.2`).

## How to connect another project (UI navbar)

The top-bar field **`/path/to/other/project`** expects a **local absolute folder path** to a git repo root
(the directory that contains `.git`).

1. Get the path: in Terminal, `cd` into the other project and run `pwd` (or Copy Path from Finder / Cursor).
2. Paste it into the navbar field (example: `/Users/you/code/my-app`).
3. Click **Open** — the UI reloads against that repo.

Do **not** paste a GitHub URL. Details: [CONNECT.md](CONNECT.md).

## Install

```bash
cd commitgenie
npm install
npm run build
npm run ui:install
```

Optional global CLI:

```bash
npm link
# now: commitgenie …  or  cg …
```

## Run the UI

```bash
# Dev: Vite UI :5177 + API :4177
npm run ui:dev
# open http://127.0.0.1:5177

# Single process (built UI on :4177)
npm run ui
# or: node dist/cli.js ui
```

| Page | Purpose |
| --- | --- |
| **Workspace** `/` | Catch changes, stage/unstage, diff, suggest, lint, commit |
| **Split** `/split` | Plan multiple commits from one big stage |
| **Docs** `/docs` | This guide in the app |
| **Creator** `/creator` | About the author (footer link, not navbar) |

## What to do (first successful commit)

1. Open the UI from a **git repository** (this repo or any other).
2. Edit a file — **Auto-watch** refreshes status every few seconds.
3. In **Pending**, select a file → confirm the **Diff** → **Stage selected** (or Stage all pending).
4. Click **Suggest message** → read Risk Radar + Message lint → edit if needed.
5. Click **Commit** (or Copy message / Copy PR pack).

CLI equivalent:

```bash
git add -p
commitgenie suggest
commitgenie commit -y
```

## CLI reference

| Command | What it does |
| --- | --- |
| `status` | List every dirty path (porcelain `-z`) with staged/unstaged/untracked flags |
| `suggest` | Print Conventional Commit from staged diff |
| `commit` | Suggest + `git commit` |
| `lint` | Lint message (stdin or fresh suggestion) |
| `split` | Group staged files into multiple commit suggestions |
| `history` | Recent subjects for style matching |
| `pr-pack` | PR title + body from suggestion |
| `doctor` | Repo / staged / Ollama / hook health |
| `ui` | Local dashboard |
| `install-hook` / `uninstall-hook` | `prepare-commit-msg` |

### Empty stage behavior

If nothing is staged, `suggest` exits with a helpful error that **lists pending files** and points you to `git add` or `commitgenie ui`.

## Configuration

Optional `.commitgenie.toml` (see `.commitgenie.toml.example`):

- `llm = "off" | "ollama"`
- `ollama_host`, `ollama_model`
- `max_subject`, `include_body`, `exclude_globs`

Env overrides: `COMMITGENIE_LLM`, `COMMITGENIE_OLLAMA_HOST`, `COMMITGENIE_OLLAMA_MODEL`, `COMMITGENIE_UI_PORT`.

## Hook

```bash
commitgenie install-hook
```

Fills an empty commit message file on `git commit` (skips merge/squash and non-empty drafts).

## Tests

```bash
npm test
npm run typecheck
```
