import { describe, expect, it } from 'vitest';
import { parsePorcelainZ } from '../src/diff.js';
import {
  assessRisk,
  extractTicketFromBranch,
  lintMessage,
  planSplit,
} from '../src/features.js';
import type { DiffSummary, Settings } from '../src/types.js';

const settings: Settings = {
  llm: 'off',
  ollamaHost: 'http://127.0.0.1:11434',
  ollamaModel: 'llama3.2',
  maxSubject: 72,
  includeBody: true,
  includeBreaking: true,
  scopeFromPaths: true,
  excludeGlobs: [],
  monorepoRoots: ['packages', 'apps'],
  rules: {
    requireScope: false,
    requireTicket: false,
    bannedSubjects: [],
    allowedTypes: null,
    subjectPattern: null,
  },
};

describe('parsePorcelainZ', () => {
  it('parses normal and untracked entries', () => {
    const buf = [' M src/a.ts', '?? new file.ts', 'M  staged.ts'].join('\0') + '\0';
    const rows = parsePorcelainZ(buf);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'src/a.ts', xy: ' M' }),
        expect.objectContaining({ path: 'new file.ts', xy: '??' }),
        expect.objectContaining({ path: 'staged.ts', xy: 'M ' }),
      ]),
    );
  });

  it('parses renames with fromPath', () => {
    const buf = 'R  next.ts\0prev.ts\0';
    const rows = parsePorcelainZ(buf);
    expect(rows[0]).toMatchObject({ path: 'next.ts', fromPath: 'prev.ts', xy: 'R ' });
  });
});

describe('features', () => {
  it('extracts tickets from branch names', () => {
    expect(extractTicketFromBranch('feat/ABC-123-login')).toMatch(/ABC-123/i);
    expect(extractTicketFromBranch('fix/issue-42')).toBeTruthy();
  });

  it('lints conventional messages', () => {
    const bad = lintMessage('just messed with things');
    expect(bad.some((i) => i.code === 'conventional')).toBe(true);
    const good = lintMessage('feat(auth): add login flow\n');
    expect(good.filter((i) => i.level === 'error')).toHaveLength(0);
  });

  it('flags secret-like paths and diff content', () => {
    const summary: DiffSummary = {
      files: [
        {
          path: '.env.production',
          status: 'A',
          additions: 3,
          deletions: 0,
          languageHint: 'unknown',
        },
      ],
      raw: "+const api_key = 'sk-abcdefghijklmnopqrstuvwxyz'\n",
      staged: true,
    };
    const risk = assessRisk(summary);
    expect(risk.some((r) => r.code === 'secrets-path')).toBe(true);
    expect(risk.some((r) => r.code === 'secrets-in-diff')).toBe(true);
  });

  it('enforces require_scope team rule', () => {
    const issues = lintMessage('feat: add thing', {
      ...settings,
      rules: { ...settings.rules, requireScope: true },
    });
    expect(issues.some((i) => i.code === 'require-scope')).toBe(true);
  });

  it('plans splits across types', () => {
    const summary: DiffSummary = {
      files: [
        {
          path: 'src/auth/login.ts',
          status: 'A',
          additions: 10,
          deletions: 0,
          languageHint: 'ts',
        },
        {
          path: 'README.md',
          status: 'M',
          additions: 2,
          deletions: 0,
          languageHint: 'md',
        },
        {
          path: 'tests/auth.test.ts',
          status: 'A',
          additions: 5,
          deletions: 0,
          languageHint: 'ts',
        },
      ],
      raw: '',
      staged: true,
    };
    const groups = planSplit(summary, settings);
    expect(groups.length).toBeGreaterThan(1);
  });
});
