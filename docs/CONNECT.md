# Connect CommitGenie to any project

CommitGenie reads **Git**, not a framework. Use it from Laravel, Node, Flutter, monorepos, etc.

---

## Heuristic vs Ollama (read this first)

| Mode | Need Ollama? | What it does |
| --- | --- | --- |
| **Heuristic (default)** | **No** | Builds the commit from file paths + diff keywords. Works offline with only Node + Git. |
| **Ollama** | Yes, installed & running locally | Sends the staged diff to a local model for richer wording. If Ollama is down, CommitGenie **falls back to heuristic**. |

**You do not need Ollama.** Leave the Workspace **LLM** dropdown on `off (heuristic)` and everything still works (suggest, lint, split, commit, UI).

To use Ollama later (optional):

```bash
# install from https://ollama.com then:
ollama pull llama3.2
export COMMITGENIE_LLM=ollama
# or in UI: LLM → ollama
```

---

## 1. Install CommitGenie once

```bash
cd /path/to/commitgenie
npm install
npm run build
npm run ui:install
npm link          # optional: `commitgenie` on PATH
```

---

## 2. Connect via the UI navbar (Repo path field)

This is the box in the top bar with placeholder **`/path/to/other/project`**.

### What to input

The **absolute path on your computer** to the project folder that contains `.git`.

Examples on macOS:

```text
/Users/fullstackdev-aa/open-source/mockflow-api
/Users/you/code/my-laravel-app
```

- ✅ Local folder path  
- ❌ Not a GitHub URL (`https://github.com/...`)  
- ❌ Not a relative path like `../mockflow-api` (prefer absolute)  
- ❌ Not a file inside the project — the **repo root**

### Where to get that path

| Method | Steps |
| --- | --- |
| **Terminal** | `cd` into the project → run `pwd` → copy the printed line |
| **macOS Finder** | Right-click folder → hold **Option** → **Copy “…” as Pathname** |
| **Cursor / VS Code** | Right-click project root in the sidebar → **Copy Path** |

### What to do in the UI

1. Start the UI: `commitgenie ui` or `npm run ui` → open http://127.0.0.1:4177  
2. In the navbar, paste the path into **`/path/to/other/project`**  
3. Click **Open**  
4. The page reloads on that repo — **Changes** now show *that* project’s dirty files  
5. Or use the **Repo** dropdown to pick a recently opened repo (saved in `~/.commitgenie/repos.json`)

The project must already be a git repo (`git init` or cloned). If it isn’t, CommitGenie will error until you initialize git there.

---

## 3. Connect via CLI (no UI)

```bash
cd /path/to/other-project
git add -p
commitgenie suggest
commitgenie commit -y
commitgenie install-hook
```

Or from anywhere with `-C`:

```bash
commitgenie -C /Users/you/code/my-app suggest
commitgenie -C /Users/you/code/my-app ui
```

Env equivalent: `COMMITGENIE_CWD=/path/to/repo`.

---

## 4. Per-project config (optional)

```bash
cp /path/to/commitgenie/.commitgenie.toml.example /path/to/other-project/.commitgenie.toml
```

Team rules (`require_scope`, `require_ticket`, `banned_subjects`, …) apply in that project only.

---

## 5. CI

```bash
commitgenie -C "$GITHUB_WORKSPACE" check --range "origin/main..HEAD"
commitgenie check --message "$PR_TITLE"
```

---

## 6. VS Code

See [vscode/README.md](../vscode/README.md). Commands run `commitgenie -C <workspaceFolder> …`.
