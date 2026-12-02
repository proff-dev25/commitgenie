import { spawnSync } from 'node:child_process';
import { ensureGitRepo } from './diff.js';

export interface WorktreeInfo {
  root: string;
  gitDir: string;
  commonDir: string;
  isLinkedWorktree: boolean;
  worktrees: Array<{ path: string; branch: string; bare: boolean }>;
  gpgSignEnabled: boolean;
}

function gitOut(args: string[], cwd: string): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) return '';
  return (r.stdout ?? '').trim();
}

export function collectWorktreeInfo(cwd = process.cwd()): WorktreeInfo {
  const root = ensureGitRepo(cwd);
  const gitDir = gitOut(['rev-parse', '--git-dir'], root);
  const commonDir = gitOut(['rev-parse', '--git-common-dir'], root) || gitDir;
  const isLinkedWorktree = Boolean(commonDir && gitDir && commonDir !== gitDir);

  const worktrees: WorktreeInfo['worktrees'] = [];
  const list = gitOut(['worktree', 'list', '--porcelain'], root);
  let current: { path?: string; branch?: string; bare?: boolean } = {};
  for (const line of list.split(/\r?\n/)) {
    if (!line.trim()) {
      if (current.path) {
        worktrees.push({
          path: current.path,
          branch: current.branch ?? 'DETACHED',
          bare: Boolean(current.bare),
        });
      }
      current = {};
      continue;
    }
    if (line.startsWith('worktree ')) current.path = line.slice('worktree '.length);
    else if (line.startsWith('branch ')) current.branch = line.slice('branch '.length).replace('refs/heads/', '');
    else if (line === 'bare') current.bare = true;
  }
  if (current.path) {
    worktrees.push({
      path: current.path,
      branch: current.branch ?? 'DETACHED',
      bare: Boolean(current.bare),
    });
  }

  const gpg = gitOut(['config', '--get', 'commit.gpgsign'], root).toLowerCase();
  return {
    root,
    gitDir,
    commonDir,
    isLinkedWorktree,
    worktrees,
    gpgSignEnabled: gpg === 'true' || gpg === '1' || gpg === 'yes',
  };
}
