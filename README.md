# CommitGenie

Context-aware **Conventional Commits** for **any Git project** — CLI, local UI, VS Code commands, optional Ollama.

## Heuristic vs Ollama

**Heuristic (default)** works with **no Ollama** — only Node + Git. Use the UI **LLM → off (heuristic)**.

**Ollama** is optional for richer local wording. If it isn’t installed, stay on heuristic (or CommitGenie falls back automatically).

## Connect to another project

**UI:** paste the other repo’s absolute path into the navbar field `/path/to/other/project` → **Open**.  
Get the path with `pwd` in that folder (or Copy Path from Finder / Cursor). Not a GitHub URL.

**CLI:**
```bash
cd commitgenie && npm install && npm run build && npm link

cd /path/to/any-git-repo
commitgenie suggest
commitgenie ui
# or from anywhere:
commitgenie -C /path/to/any-git-repo status
```

Full guide: [docs/CONNECT.md](docs/CONNECT.md) · usage: [docs/USAGE.md](docs/USAGE.md) · features: [docs/FEATURES.md](docs/FEATURES.md)

## Features

- **Multi-repo** — `-C/--cwd`, UI repo picker, remembered repos
- **Hunk staging** — stage/unstage individual hunks in the UI
- **Team rules** — `.commitgenie.toml` require scope/ticket, banned subjects, allowed types
- **CI check** — `commitgenie check --range origin/main..HEAD`
- **Changelog** — Conventional Commits since last tag
- **Monorepo scopes** — `packages/*`, `apps/*`, …
- **Secret scanning** — paths + diff content heuristics
- **Undo** — soft-reset last local commit
- **Worktree / GPG awareness** in `doctor`
- **VS Code extension** — `vscode/`
- Risk radar, split planner, PR pack, prepare-commit-msg hook, Docs + Creator pages

## Quick start

```bash
npm install && npm run build && npm run ui:install
npm run ui:dev          # http://127.0.0.1:5177
```

| Route | Purpose |
| --- | --- |
| `/` | Workspace (changes, hunks, suggest, commit) |
| `/split` | Multi-commit planner |
| `/docs` | What to do & how to connect |
| `/creator` | Creator (footer) |

## CLI

```bash
commitgenie -C ~/code/app suggest
commitgenie check --range origin/main..HEAD
commitgenie changelog
commitgenie undo -y
commitgenie repos
```

## License

MIT · Creator: Anik Paul ([/creator](http://127.0.0.1:5177/creator))
