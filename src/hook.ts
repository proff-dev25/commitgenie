import { chmodSync, existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const HOOK_MARKER = '# commitgenie-managed';

const HOOK_BODY = `#!/usr/bin/env bash
# commitgenie-managed
# prepare-commit-msg — fill message when empty / not a merge|squash commit
set -euo pipefail

MSG_FILE="\${1:-}"
SOURCE="\${2:-}"

if [[ -z "$MSG_FILE" ]]; then
  exit 0
fi

case "\${SOURCE:-}" in
  merge|squash|commit)
    exit 0
    ;;
esac

if grep -Eqv '^[[:space:]]*(#|$)' "$MSG_FILE"; then
  exit 0
fi

if command -v commitgenie >/dev/null 2>&1; then
  RUN=(commitgenie)
elif command -v node >/dev/null 2>&1; then
  # Prefer local package binary when developed via npm link / npx
  if [[ -x "./node_modules/.bin/commitgenie" ]]; then
    RUN=(./node_modules/.bin/commitgenie)
  else
    exit 0
  fi
else
  exit 0
fi

TMP="$(mktemp)"
if "\${RUN[@]}" suggest --plain >"$TMP" 2>/dev/null; then
  {
    cat "$TMP"
    echo
    grep -E '^#' "$MSG_FILE" || true
  } >"\${MSG_FILE}.commitgenie"
  mv "\${MSG_FILE}.commitgenie" "$MSG_FILE"
fi
rm -f "$TMP"
`;

function resolveHooksDir(repoRoot: string): string {
  const gitPath = join(repoRoot, '.git');
  if (existsSync(gitPath)) {
    try {
      const statContent = readFileSync(gitPath, 'utf8');
      if (statContent.startsWith('gitdir:')) {
        let target = statContent.slice('gitdir:'.length).trim();
        if (!target.startsWith('/')) target = join(repoRoot, target);
        return join(target, 'hooks');
      }
    } catch {
      // directory
    }
  }
  return join(gitPath, 'hooks');
}

export function installHook(repoRoot: string, force = false): string {
  const directory = resolveHooksDir(repoRoot);
  mkdirSync(directory, { recursive: true });
  const path = join(directory, 'prepare-commit-msg');

  if (existsSync(path) && !force) {
    const existing = readFileSync(path, 'utf8');
    if (!existing.includes(HOOK_MARKER)) {
      throw new Error(
        `Existing prepare-commit-msg at ${path} is not managed by CommitGenie. Re-run with --force to replace it.`,
      );
    }
  }

  writeFileSync(path, HOOK_BODY, 'utf8');
  chmodSync(path, 0o755);
  return path;
}

export function uninstallHook(repoRoot: string): boolean {
  const path = join(resolveHooksDir(repoRoot), 'prepare-commit-msg');
  if (!existsSync(path)) return false;
  const text = readFileSync(path, 'utf8');
  if (!text.includes(HOOK_MARKER)) {
    throw new Error(`${path} exists but is not CommitGenie-managed; refusing to delete.`);
  }
  unlinkSync(path);
  return true;
}
