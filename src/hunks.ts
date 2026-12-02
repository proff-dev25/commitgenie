import { spawnSync } from 'node:child_process';
import { ensureGitRepo } from './diff.js';

export interface DiffHunk {
  id: string;
  path: string;
  staged: boolean;
  header: string;
  /** Full patch for this single hunk (with diff --git headers) */
  patch: string;
  additions: number;
  deletions: number;
  preview: string;
}

function git(args: string[], cwd: string, input?: string): { status: number; stdout: string; stderr: string } {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    input,
    maxBuffer: 20 * 1024 * 1024,
  });
  return {
    status: result.status ?? 1,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

function splitFilePatches(diffText: string): Array<{ path: string; body: string }> {
  const files: Array<{ path: string; body: string }> = [];
  const chunks = diffText.split(/(?=^diff --git )/m).filter((c) => c.trim());
  for (const chunk of chunks) {
    const m = /^diff --git a\/(.+?) b\/(.+)$/m.exec(chunk);
    const path = m?.[2] ?? m?.[1];
    if (!path) continue;
    files.push({ path, body: chunk });
  }
  return files;
}

function extractHunks(filePatch: string, path: string, staged: boolean): DiffHunk[] {
  const lines = filePatch.split(/\r?\n/);
  const preamble: string[] = [];
  let i = 0;
  while (i < lines.length && !lines[i]!.startsWith('@@')) {
    preamble.push(lines[i]!);
    i += 1;
  }

  const hunks: DiffHunk[] = [];
  let index = 0;
  while (i < lines.length) {
    if (!lines[i]!.startsWith('@@')) {
      i += 1;
      continue;
    }
    const header = lines[i]!;
    const body: string[] = [header];
    i += 1;
    while (i < lines.length && !lines[i]!.startsWith('@@') && !lines[i]!.startsWith('diff --git ')) {
      body.push(lines[i]!);
      i += 1;
    }
    let additions = 0;
    let deletions = 0;
    for (const line of body) {
      if (line.startsWith('+') && !line.startsWith('+++')) additions += 1;
      if (line.startsWith('-') && !line.startsWith('---')) deletions += 1;
    }
    const patch = [...preamble, ...body, ''].join('\n');
    const preview = body.slice(0, 12).join('\n');
    hunks.push({
      id: `${staged ? 's' : 'u'}:${path}:${index}`,
      path,
      staged,
      header,
      patch,
      additions,
      deletions,
      preview,
    });
    index += 1;
  }
  return hunks;
}

export function listHunks(
  path: string,
  opts: { staged?: boolean; cwd?: string } = {},
): DiffHunk[] {
  const root = ensureGitRepo(opts.cwd);
  const staged = Boolean(opts.staged);
  const args = staged
    ? ['diff', '--cached', '--', path]
    : ['diff', '--', path];
  const { stdout } = git(args, root);
  if (!stdout.trim()) {
    // Untracked: treat whole file as one synthetic hunk via no-index
    if (!staged) {
      const fresh = git(['diff', '--no-index', '--', '/dev/null', path], root);
      if (!fresh.stdout.trim()) return [];
      return extractHunks(fresh.stdout, path, false).map((h, i) => ({
        ...h,
        id: `u:${path}:${i}`,
      }));
    }
    return [];
  }
  const files = splitFilePatches(stdout);
  const target = files.find((f) => f.path === path) ?? files[0];
  if (!target) return [];
  return extractHunks(target.body, path, staged);
}

export function applyHunkPatch(
  patch: string,
  opts: { reverse?: boolean; cwd?: string } = {},
): void {
  const root = ensureGitRepo(opts.cwd);
  const args = ['apply', '--cached', '--unidiff-zero'];
  if (opts.reverse) args.push('--reverse');
  const result = git(args, root, patch.endsWith('\n') ? patch : `${patch}\n`);
  if (result.status !== 0) {
    // retry without --unidiff-zero
    const args2 = ['apply', '--cached'];
    if (opts.reverse) args2.push('--reverse');
    const retry = git(args2, root, patch.endsWith('\n') ? patch : `${patch}\n`);
    if (retry.status !== 0) {
      throw new Error((retry.stderr || result.stderr || 'git apply --cached failed').trim());
    }
  }
}

export function stageHunk(path: string, hunkIndex: number, cwd?: string): DiffHunk {
  const hunks = listHunks(path, { staged: false, cwd });
  const hunk = hunks[hunkIndex];
  if (!hunk) throw new Error(`No unstaged hunk #${hunkIndex} for ${path}`);
  applyHunkPatch(hunk.patch, { cwd });
  return hunk;
}

export function unstageHunk(path: string, hunkIndex: number, cwd?: string): DiffHunk {
  const hunks = listHunks(path, { staged: true, cwd });
  const hunk = hunks[hunkIndex];
  if (!hunk) throw new Error(`No staged hunk #${hunkIndex} for ${path}`);
  applyHunkPatch(hunk.patch, { reverse: true, cwd });
  return hunk;
}
