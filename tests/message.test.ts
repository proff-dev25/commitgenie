import { describe, expect, it } from 'vitest';
import { buildHeuristicMessage, parseConventional, renderMessage } from '../src/message.js';
import type { Classification, DiffSummary, Settings } from '../src/types.js';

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

const classification: Classification = {
  type: 'feat',
  scope: 'auth',
  confidence: 0.8,
  reasons: [],
  breaking: false,
};

describe('renderMessage / parseConventional', () => {
  it('renders type(scope): subject with body', () => {
    const text = renderMessage({
      type: 'feat',
      scope: 'auth',
      subject: 'add login flow',
      body: 'Files: 2',
      breaking: false,
      footer: null,
      source: 'heuristic',
    });
    expect(text).toContain('feat(auth): add login flow');
    expect(text).toContain('Files: 2');
  });

  it('renders breaking bang and footer', () => {
    const text = renderMessage({
      type: 'feat',
      scope: 'api',
      subject: 'drop v1 routes',
      body: null,
      breaking: true,
      footer: 'BREAKING CHANGE: v1 removed',
      source: 'heuristic',
    });
    expect(text.startsWith('feat(api)!: drop v1 routes')).toBe(true);
    expect(text).toContain('BREAKING CHANGE: v1 removed');
  });

  it('parses a conventional header', () => {
    const msg = parseConventional('fix(auth): handle empty token\n\nDetails here');
    expect(msg).toMatchObject({
      type: 'fix',
      scope: 'auth',
      subject: 'handle empty token',
      source: 'parsed',
    });
    expect(msg?.body).toContain('Details here');
  });

  it('returns null for non-conventional text', () => {
    expect(parseConventional('just a regular message')).toBeNull();
  });
});

describe('buildHeuristicMessage', () => {
  it('builds a single-file subject', () => {
    const summary: DiffSummary = {
      files: [
        {
          path: 'src/auth/login.ts',
          status: 'A',
          additions: 10,
          deletions: 0,
          languageHint: 'typescript',
        },
      ],
      raw: '',
      staged: true,
    };
    const msg = buildHeuristicMessage(summary, classification, settings);
    expect(msg.type).toBe('feat');
    expect(msg.scope).toBe('auth');
    expect(msg.subject).toMatch(/login/i);
    expect(msg.source).toBe('heuristic');
    expect(msg.body).toContain('src/auth/login.ts');
  });

  it('avoids default-banned subject verbs (update/fix)', () => {
    const summary: DiffSummary = {
      files: [
        {
          path: 'README.md',
          status: 'M',
          additions: 1,
          deletions: 0,
          languageHint: 'markdown',
        },
      ],
      raw: '',
      staged: true,
    };
    const docsClass: Classification = {
      type: 'docs',
      scope: 'readme',
      confidence: 1,
      reasons: [],
      breaking: false,
    };
    const msg = buildHeuristicMessage(summary, docsClass, settings);
    expect(msg.subject.toLowerCase().startsWith('update')).toBe(false);
    expect(msg.subject.toLowerCase().startsWith('fix')).toBe(false);
  });
});
