import { spawnSync } from 'node:child_process';
import { ensureGitRepo } from './diff.js';
import { parseConventional } from './message.js';
import type { CommitType } from './types.js';

const ORDER: CommitType[] = [
  'feat',
  'fix',
  'perf',
  'refactor',
  'docs',
  'test',
  'build',
  'ci',
  'style',
  'chore',
];

export function lastTag(cwd = process.cwd()): string | null {
  const root = ensureGitRepo(cwd);
  const r = spawnSync('git', ['describe', '--tags', '--abbrev=0'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (r.status !== 0) return null;
  return (r.stdout ?? '').trim() || null;
}

export function generateChangelog(opts: {
  cwd?: string;
  since?: string | null;
  until?: string;
}): string {
  const root = ensureGitRepo(opts.cwd);
  const since = opts.since === undefined ? lastTag(root) : opts.since;
  const range = since ? `${since}..${opts.until ?? 'HEAD'}` : opts.until ?? 'HEAD';
  const r = spawnSync(
    'git',
    ['log', range, '--pretty=format:%s'],
    { cwd: root, encoding: 'utf8' },
  );
  if (r.status !== 0) {
    throw new Error((r.stderr || 'git log failed').trim());
  }

  const buckets = new Map<string, string[]>();
  for (const line of (r.stdout ?? '').split(/\r?\n/)) {
    if (!line.trim()) continue;
    const parsed = parseConventional(line);
    const key = parsed?.type ?? 'other';
    const label = parsed
      ? `${parsed.scope ? `**${parsed.scope}:** ` : ''}${parsed.subject}`
      : line;
    const list = buckets.get(key) ?? [];
    list.push(`- ${label}`);
    buckets.set(key, list);
  }

  const titleSince = since ?? 'beginning';
  const lines = [`# Changelog`, '', `Changes since \`${titleSince}\`.`, ''];
  for (const type of [...ORDER, 'other']) {
    const items = buckets.get(type);
    if (!items?.length) continue;
    lines.push(`## ${type}`, '', ...items, '');
  }
  if (lines.length <= 4) lines.push('_No conventional commits in range._', '');
  return lines.join('\n');
}
