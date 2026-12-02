import { spawnSync } from 'node:child_process';
import { loadSettings } from './config.js';
import { ensureGitRepo } from './diff.js';
import { lintMessage } from './features.js';
import type { LintIssue } from './types.js';

export interface CheckResult {
  ok: boolean;
  checked: number;
  failures: Array<{ subject: string; issues: LintIssue[] }>;
}

export function checkMessage(text: string, cwd = process.cwd()): CheckResult {
  const settings = loadSettings(cwd);
  const issues = lintMessage(text, settings);
  const errors = issues.filter((i) => i.level === 'error');
  return {
    ok: errors.length === 0,
    checked: 1,
    failures: errors.length ? [{ subject: text.split(/\r?\n/)[0] ?? text, issues }] : [],
  };
}

export function checkRange(range: string, cwd = process.cwd()): CheckResult {
  const root = ensureGitRepo(cwd);
  const settings = loadSettings(root);
  const r = spawnSync('git', ['log', range, '--pretty=format:%s'], {
    cwd: root,
    encoding: 'utf8',
  });
  if (r.status !== 0) {
    throw new Error((r.stderr || `git log ${range} failed`).trim());
  }
  const subjects = (r.stdout ?? '').split(/\r?\n/).filter(Boolean);
  const failures: CheckResult['failures'] = [];
  for (const subject of subjects) {
    const issues = lintMessage(subject, settings);
    if (issues.some((i) => i.level === 'error')) {
      failures.push({ subject, issues });
    }
  }
  return { ok: failures.length === 0, checked: subjects.length, failures };
}
