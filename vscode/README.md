# CommitGenie VS Code extension

Thin wrapper around the **CommitGenie CLI**. Works with **any** folder that is a git repository.

## Setup

1. Install and link the CLI:
   ```bash
   cd commitgenie
   npm install && npm run build && npm link
   ```
2. In VS Code: **Extensions → … → Install from VSIX…** after packaging, or open this `vscode/` folder and press F5 (Extension Development Host).
3. Optional setting `commitgenie.cliPath` — default `commitgenie`, or absolute path to `dist/cli.js` (runs via Node).

## Commands

- **CommitGenie: Suggest commit message** — runs `commitgenie -C <workspace> suggest --plain`
- **CommitGenie: Open UI for this workspace**
- **CommitGenie: Lint staged suggestion**

Package a VSIX (optional):

```bash
npx @vscode/vsce package --cwd vscode
```
