import { spawnSync } from 'node:child_process';
import { ensureGitRepo } from './diff.js';

export interface UndoResult {
  undone: boolean;
  hash: string;
  subject: string;
  mode: 'soft';
  message: string;
}

function git(args: string[], cwd: string): { status: number; stdout: string; stderr: string } {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  return { status: r.status ?? 1, stdout: r.stdout ?? '', stderr: r.stderr ?? '' };
}

export function undoLastCommit(opts: {
  cwd?: string;
  force?: boolean;
}): UndoResult {
  const root = ensureGitRepo(opts.cwd);
  const head = git(['rev-parse', 'HEAD'], root);
  if (head.status !== 0) throw new Error('No HEAD commit to undo.');
  const hash = head.stdout.trim();
  const subject = git(['log', '-1', '--pretty=format:%s'], root).stdout.trim();

  const ahead = git(['rev-list', '--count', '@{upstream}..HEAD'], root);
  const aheadCount = ahead.status === 0 ? Number(ahead.stdout.trim() || 0) : 1;
  if (aheadCount < 1 && !opts.force) {
    throw new Error(
      'HEAD does not appear to be ahead of upstream (already pushed?). Re-run with --force for a local soft reset only.',
    );
  }

  const reset = git(['reset', '--soft', 'HEAD~1'], root);
  if (reset.status !== 0) {
    throw new Error((reset.stderr || 'git reset --soft HEAD~1 failed').trim());
  }

  return {
    undone: true,
    hash,
    subject,
    mode: 'soft',
    message: `Soft-reset ${hash.slice(0, 7)} — changes remain staged. Previous subject: ${subject}`,
  };
}
