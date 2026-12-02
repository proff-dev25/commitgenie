import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { ensureGitRepo } from './diff.js';

export interface RememberedRepo {
  root: string;
  name: string;
  lastUsed: number;
}

function storePath(): string {
  const dir = join(homedir(), '.commitgenie');
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return join(dir, 'repos.json');
}

export function listRememberedRepos(limit = 20): RememberedRepo[] {
  try {
    const raw = readFileSync(storePath(), 'utf8');
    const data = JSON.parse(raw) as { repos?: RememberedRepo[] };
    return (data.repos ?? [])
      .filter((r) => r.root && existsSync(r.root))
      .sort((a, b) => b.lastUsed - a.lastUsed)
      .slice(0, limit);
  } catch {
    return [];
  }
}

export function rememberRepo(root: string): RememberedRepo {
  const abs = resolve(root);
  const entry: RememberedRepo = {
    root: abs,
    name: basename(abs),
    lastUsed: Date.now(),
  };
  const existing = listRememberedRepos(50).filter((r) => r.root !== abs);
  const repos = [entry, ...existing].slice(0, 30);
  writeFileSync(storePath(), JSON.stringify({ repos }, null, 2), 'utf8');
  return entry;
}

export function resolveRepoCwd(flag?: string | null): string {
  const raw = flag || process.env.COMMITGENIE_CWD || process.cwd();
  const abs = resolve(raw);
  const root = ensureGitRepo(abs);
  rememberRepo(root);
  return root;
}

export function forgetRepo(root: string): void {
  const abs = resolve(root);
  const repos = listRememberedRepos(50).filter((r) => r.root !== abs);
  writeFileSync(storePath(), JSON.stringify({ repos }, null, 2), 'utf8');
}
