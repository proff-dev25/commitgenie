import { describe, expect, it } from 'vitest';
import { classify } from '../src/classify.js';
import type { DiffSummary, FileChange } from '../src/types.js';

function summary(files: FileChange[], raw = ''): DiffSummary {
  return { files, raw, staged: true };
}

function file(path: string, status = 'M'): FileChange {
  return { path, status, additions: 1, deletions: 0, languageHint: 'ts' };
}

describe('classify', () => {
  it('classifies test files as test', () => {
    const c = classify(summary([file('src/foo.test.ts'), file('tests/bar.spec.ts')]));
    expect(c.type).toBe('test');
  });

  it('classifies markdown / docs as docs', () => {
    const c = classify(summary([file('README.md'), file('docs/guide.md')]));
    expect(c.type).toBe('docs');
  });

  it('classifies CI paths as ci', () => {
    const c = classify(summary([file('.github/workflows/ci.yml')]));
    expect(c.type).toBe('ci');
  });

  it('picks fix from path/diff hints', () => {
    const c = classify(
      summary([file('src/auth/login.ts')], 'diff --git a/src/auth/login.ts\n+fix null crash on empty token\n'),
    );
    expect(c.type).toBe('fix');
  });

  it('infers scope from src/<scope>/…', () => {
    const c = classify(summary([file('src/auth/login.ts'), file('src/auth/session.ts')]));
    expect(c.scope).toBe('auth');
  });

  it('does not turn file.ext into a mangled scope', () => {
    const c = classify(summary([file('src/types.ts')]));
    expect(c.scope).toBeNull();
  });

  it('infers monorepo package scope', () => {
    const c = classify(summary([file('packages/billing/src/invoice.ts')]));
    expect(c.scope).toBe('billing');
  });

  it('detects breaking change hints', () => {
    const c = classify(summary([file('src/api.ts')], 'BREAKING CHANGE: remove public endpoint'));
    expect(c.breaking).toBe(true);
  });

  it('returns chore with zero confidence for empty summary', () => {
    const c = classify(summary([]));
    expect(c.type).toBe('chore');
    expect(c.confidence).toBe(0);
  });
});
