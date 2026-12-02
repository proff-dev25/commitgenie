import { spawnSync } from 'node:child_process';
import { basename, extname } from 'node:path';
import type { DiffSummary, FileChange } from './types.js';

function runGit(args: string[], cwd?: string): string {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  if (result.status !== 0) {
    const err = (result.stderr || result.stdout || 'git command failed').trim();
    throw new Error(err);
  }
  return result.stdout ?? '';
}

export function ensureGitRepo(cwd = process.cwd()): string {
  const root = runGit(['rev-parse', '--show-toplevel'], cwd).trim();
  if (!root) throw new Error('Not inside a git repository');
  return root;
}

function languageHint(path: string): string {
  const ext = extname(path).toLowerCase();
  const map: Record<string, string> = {
    '.py': 'python',
    '.js': 'javascript',
    '.jsx': 'javascript',
    '.ts': 'typescript',
    '.tsx': 'typescript',
    '.php': 'php',
    '.go': 'go',
    '.rs': 'rust',
    '.java': 'java',
    '.md': 'markdown',
    '.yml': 'yaml',
    '.yaml': 'yaml',
    '.json': 'json',
    '.css': 'css',
    '.sql': 'sql',
    '.sh': 'shell',
  };
  return map[ext] ?? (ext.replace(/^\./, '') || 'unknown');
}

function matchGlob(path: string, pattern: string): boolean {
  // minimal glob: ** / * support
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '::DS::')
    .replace(/\*/g, '[^/]*')
    .replace(/::DS::/g, '.*');
  return new RegExp(`^${escaped}$`, 'i').test(path) || new RegExp(`^${escaped}$`, 'i').test(basename(path));
}

function excluded(path: string, patterns: string[]): boolean {
  return patterns.some((p) => matchGlob(path, p));
}

export function parseNameStatus(output: string): FileChange[] {
  const files: FileChange[] = [];
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const rename = /^R\d*\t(.+)\t(.+)$/.exec(line);
    if (rename) {
      files.push({
        path: rename[2]!,
        status: 'R',
        additions: 0,
        deletions: 0,
        languageHint: languageHint(rename[2]!),
      });
      continue;
    }
    const m = /^([AMDCRT]|R\d*|C\d*)\t(.+)$/.exec(line);
    if (!m) continue;
    const status = m[1]![0]!;
    const path = m[2]!;
    files.push({
      path,
      status,
      additions: 0,
      deletions: 0,
      languageHint: languageHint(path),
    });
  }
  return files;
}

export function countHunks(diffText: string): Record<string, { additions: number; deletions: number }> {
  const counts: Record<string, { additions: number; deletions: number }> = {};
  let current: string | null = null;
  let adds = 0;
  let dels = 0;

  const flush = () => {
    if (current) {
      const prev = counts[current] ?? { additions: 0, deletions: 0 };
      counts[current] = {
        additions: prev.additions + adds,
        deletions: prev.deletions + dels,
      };
    }
    adds = 0;
    dels = 0;
  };

  for (const line of diffText.split(/\r?\n/)) {
    if (line.startsWith('diff --git ')) {
      flush();
      const parts = line.split(' ');
      if (parts.length >= 4) {
        const b = parts[3]!;
        current = b.startsWith('b/') ? b.slice(2) : b;
      }
      continue;
    }
    if (line.startsWith('+++ b/')) {
      current = line.slice(6);
      continue;
    }
    if (!current) continue;
    if (/^\+(?!\+\+)/.test(line)) adds += 1;
    else if (/^-(?!--)/.test(line)) dels += 1;
  }
  flush();
  return counts;
}

function parseNumstat(output: string): Record<string, { additions: number; deletions: number }> {
  const counts: Record<string, { additions: number; deletions: number }> = {};
  for (const line of output.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parts = line.split('\t');
    if (parts.length < 3) continue;
    const adds = parts[0] === '-' ? 0 : Number(parts[0]);
    const dels = parts[1] === '-' ? 0 : Number(parts[1]);
    let path = parts.slice(2).join('\t');
    if (path.includes(' => ')) {
      // rename: {old => new} or old => new
      const m = /=>\s*([^}]+)\}?$/.exec(path);
      path = (m?.[1] ?? path.split('=>').pop() ?? path).trim();
    }
    counts[path] = {
      additions: Number.isFinite(adds) ? adds : 0,
      deletions: Number.isFinite(dels) ? dels : 0,
    };
  }
  return counts;
}

export function collectStagedDiff(
  cwd = process.cwd(),
  excludeGlobs: string[] = [],
): DiffSummary {
  const root = ensureGitRepo(cwd);
  const nameStatus = runGit(['diff', '--cached', '--name-status', '-M', '-C'], root);
  const raw = runGit(['diff', '--cached', '-M', '-C', '--unified=3'], root);
  const numstat = parseNumstat(runGit(['diff', '--cached', '--numstat', '-M', '-C'], root));

  if (!nameStatus.trim() && !raw.trim()) {
    return { files: [], raw: '', staged: true };
  }

  const files = parseNameStatus(nameStatus);
  const hunkCounts = countHunks(raw);
  const filtered: FileChange[] = [];

  for (const fc of files) {
    if (excluded(fc.path, excludeGlobs)) continue;
    const c = numstat[fc.path] ?? hunkCounts[fc.path] ?? { additions: 0, deletions: 0 };
    filtered.push({ ...fc, additions: c.additions, deletions: c.deletions });
  }

  return { files: filtered, raw, staged: true };
}

export function totalAdditions(summary: DiffSummary): number {
  return summary.files.reduce((n, f) => n + f.additions, 0);
}

export function totalDeletions(summary: DiffSummary): number {
  return summary.files.reduce((n, f) => n + f.deletions, 0);
}

export function truncatedRaw(summary: DiffSummary, maxChars = 12_000): string {
  if (summary.raw.length <= maxChars) return summary.raw;
  return `${summary.raw.slice(0, maxChars)}\n… [diff truncated]`;
}

export function currentBranch(cwd = process.cwd()): string {
  const root = ensureGitRepo(cwd);
  try {
    return runGit(['rev-parse', '--abbrev-ref', 'HEAD'], root).trim() || 'HEAD';
  } catch {
    return 'HEAD';
  }
}

/** Parse `git status --porcelain=v1 -z` (handles spaces, renames, copies). */
export function parsePorcelainZ(buf: string): Array<{
  xy: string;
  path: string;
  fromPath?: string;
}> {
  const entries: Array<{ xy: string; path: string; fromPath?: string }> = [];
  const parts = buf.split('\0').filter((p) => p.length > 0);
  let i = 0;
  while (i < parts.length) {
    const chunk = parts[i]!;
    if (chunk.length < 3) {
      i += 1;
      continue;
    }
    const xy = chunk.slice(0, 2);
    const rest = chunk.slice(3);
    const x = xy[0]!;
    // Rename / copy in index or worktree: next record is the "from" path
    if (x === 'R' || x === 'C') {
      const fromPath = parts[i + 1];
      entries.push({ xy, path: rest, fromPath });
      i += 2;
      continue;
    }
    entries.push({ xy, path: rest });
    i += 1;
  }
  return entries;
}

function gitOut(args: string[], cwd: string): string {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    maxBuffer: 20 * 1024 * 1024,
  });
  return result.stdout ?? '';
}

function aheadBehind(root: string): { ahead: number; behind: number } {
  try {
    const out = runGit(['rev-list', '--left-right', '--count', 'HEAD...@{upstream}'], root).trim();
    const [ahead, behind] = out.split(/\s+/).map((n) => Number(n) || 0);
    return { ahead: ahead ?? 0, behind: behind ?? 0 };
  } catch {
    return { ahead: 0, behind: 0 };
  }
}

export function collectWorkspaceStatus(
  cwd = process.cwd(),
  excludeGlobs: string[] = [],
): import('./types.js').WorkspaceStatus {
  const root = ensureGitRepo(cwd);
  const branch = currentBranch(root);
  const { ahead, behind } = aheadBehind(root);
  const stagedSummary = collectStagedDiff(root, excludeGlobs);

  const porcelainZ = gitOut(['status', '--porcelain=v1', '-z', '-uall'], root);
  const unstagedNum = parseNumstat(gitOut(['diff', '--numstat', '-M'], root));

  const entries: import('./types.js').WorkspaceFile[] = [];
  const unstaged: import('./types.js').WorkspaceFile[] = [];
  const untracked: import('./types.js').WorkspaceFile[] = [];
  const seen = new Set<string>();

  for (const row of parsePorcelainZ(porcelainZ)) {
    if (excluded(row.path, excludeGlobs)) continue;
    const x = row.xy[0] ?? ' ';
    const y = row.xy[1] ?? ' ';
    const counts = unstagedNum[row.path] ?? { additions: 0, deletions: 0 };
    const base: import('./types.js').WorkspaceFile = {
      path: row.path,
      fromPath: row.fromPath,
      xy: row.xy,
      languageHint: languageHint(row.path),
      staged: x !== ' ' && x !== '?',
      unstaged: y !== ' ' && y !== '?',
      untracked: row.xy === '??' || row.xy === '!!',
      additions: counts.additions,
      deletions: counts.deletions,
    };
    if (seen.has(base.path)) continue;
    seen.add(base.path);
    entries.push(base);
    if (base.untracked) untracked.push(base);
    else if (base.unstaged) unstaged.push(base);
  }

  // Catch staged-only paths that porcelain already covered via stagedSummary
  for (const fc of stagedSummary.files) {
    if (seen.has(fc.path) || excluded(fc.path, excludeGlobs)) continue;
    entries.push({
      path: fc.path,
      xy: `${fc.status} `,
      languageHint: fc.languageHint,
      staged: true,
      unstaged: false,
      untracked: false,
      additions: fc.additions,
      deletions: fc.deletions,
    });
    seen.add(fc.path);
  }

  const unstagedAdditions = unstaged.reduce((n, f) => n + f.additions, 0);
  const unstagedDeletions = unstaged.reduce((n, f) => n + f.deletions, 0);

  return {
    root,
    branch,
    ahead,
    behind,
    staged: stagedSummary.files,
    unstaged,
    untracked,
    entries,
    stagedAdditions: totalAdditions(stagedSummary),
    stagedDeletions: totalDeletions(stagedSummary),
    unstagedAdditions,
    unstagedDeletions,
    dirtyCount: entries.length,
  };
}

export function stagePaths(paths: string[], cwd = process.cwd()): void {
  const root = ensureGitRepo(cwd);
  if (!paths.length) throw new Error('No paths to stage');
  runGit(['add', '--', ...paths], root);
}

export function unstagePaths(paths: string[], cwd = process.cwd()): void {
  const root = ensureGitRepo(cwd);
  if (!paths.length) throw new Error('No paths to unstage');
  runGit(['restore', '--staged', '--', ...paths], root);
}

export function fileDiff(
  path: string,
  opts: { staged?: boolean; cwd?: string } = {},
): string {
  const root = ensureGitRepo(opts.cwd);
  const cached = opts.staged
    ? gitOut(['diff', '--cached', '--', path], root)
    : gitOut(['diff', '--', path], root);
  if (cached.trim()) return cached;
  // Untracked / new: git diff --no-index exits 1 when content differs
  return gitOut(['diff', '--no-index', '--', '/dev/null', path], root);
}

export function createCommit(message: string, cwd = process.cwd()): string {
  const root = ensureGitRepo(cwd);
  const result = spawnSync('git', ['commit', '-F', '-'], {
    cwd: root,
    input: message.endsWith('\n') ? message : `${message}\n`,
    encoding: 'utf8',
    maxBuffer: 5 * 1024 * 1024,
  });
  if (result.status !== 0) {
    throw new Error((result.stderr || result.stdout || 'git commit failed').trim());
  }
  return (result.stdout || '').trim();
}
