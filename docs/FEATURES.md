# CommitGenie — Features

## Core

| Feature | Benefit |
| --- | --- |
| **Staged-diff Conventional Commits** | Message matches what will actually be committed |
| **Heuristic classifier** | Works offline from paths + hunk keywords |
| **Optional Ollama** | Local LLM refinement — no cloud API keys |
| **CLI + local UI** | Same engine for terminals and dashboards |
| **prepare-commit-msg hook** | Empty `git commit` gets a draft automatically |

## Works with all projects

| Feature | Benefit |
| --- | --- |
| **`-C` / `--cwd` / `COMMITGENIE_CWD`** | Run against any git root from anywhere |
| **UI repo picker** | Switch projects without restarting the server |
| **Remembered repos** | `~/.commitgenie/repos.json` |
| **VS Code extension** | Suggest / UI / lint for the open workspace |
| **Per-repo `.commitgenie.toml`** | Team rules + Ollama settings per project |

## Change catching (reliability)

| Feature | Benefit |
| --- | --- |
| **`git status --porcelain=v1 -z`** | Correct paths with spaces; rename/copy pairs |
| **Numstat line counts** | Accurate `+/-` for staged and unstaged files |
| **Unified dirty list (`entries`)** | UI/CLI never miss a dirty path |
| **Hunk stage / unstage** | Partial staging like `git add -p` |
| **Auto-watch in UI** | Polls status so external editors show up quickly |
| **Ahead / behind** | See divergence from upstream at a glance |
| **Worktree + GPG doctor** | Linked worktrees and `commit.gpgsign` visibility |

## Unique developer aids

| Feature | Benefit |
| --- | --- |
| **Risk Radar** | Secrets paths + **diff content** tokens, migrations, lockfile-only, huge diffs |
| **Team rules** | require scope/ticket, banned subjects, allowed types, subject regex |
| **Message lint / CI check** | `lint` + `check --range` for PR pipelines |
| **Changelog** | Group Conventional Commits since last tag |
| **Monorepo scopes** | `packages/foo`, `apps/web`, configurable roots |
| **Commit Split** | Groups staged files into multiple type/scope commits |
| **Undo** | Soft-reset last local commit (keeps changes staged) |
| **Branch tickets** | Adds `Refs:` / `Closes:` from names like `feat/ABC-123-…` |
| **Style match** | Hints from recent `git log` subjects |
| **PR pack** | Title + body ready to paste into GitHub |
| **Classification signals** | Transparent reasons for type/scope choices |

## UI surfaces

- **Workspace** — changes, diff, suggest, lint, risk, history, commit, hook
- **Split** — multi-commit plan with copy-paste `git add` recipes
- **Docs** — why / what to do / menu / CLI (readable in-app)
- **Creator** — author profile (footer), resume PDF

## Design goals

1. **Default to safe offline** — heuristic first.
2. **Show the truth** — only staged content drives the commit message.
3. **Teach the workflow** — docs explain why and exact next steps.
4. **Stay independent** — CommitGenie-owned creator metadata (no shared package).
