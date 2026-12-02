import { basename } from 'node:path';
import type { Classification, CommitType, DiffSummary, FileChange } from './types.js';

const COMMIT_TYPES: CommitType[] = [
  'feat',
  'fix',
  'docs',
  'style',
  'refactor',
  'perf',
  'test',
  'build',
  'ci',
  'chore',
];

const DOC_PATHS = /(^|\/)(docs?|documentation|readme|changelog|contributing)(\/|\.|$)/i;
const TEST_PATHS = /(^|\/)(tests?|__tests__|spec|e2e)(\/|$)|(\.|_)(test|spec)\.[^.]+$/i;
const CI_PATHS = /(^|\/)\.github\/|(^|\/)\.gitlab-ci|(^|\/)(\.circleci|azure-pipelines)|(^|\/)ci(\/|$)/i;
const BUILD_PATHS =
  /(^|\/)(Dockerfile|docker-compose|Makefile|package\.json|composer\.json|pyproject\.toml|Cargo\.toml|go\.mod|tsconfig)(\/|$|\.)/i;
const STYLE_PATHS = /\.(css|scss|sass|less)$|(^|\/)(\.prettierrc|\.eslintrc|stylelint)/i;
const FIX_HINTS = /\b(fix|bug|hotfix|patch|regression|broken|error|crash|issue[#-]?\d*)\b/i;
const FEAT_HINTS = /\b(feat|feature|add|implement|introduce|support|enable)\b/i;
const REFACTOR_HINTS = /\b(refactor|rename|cleanup|restructure|extract|simplify)\b/i;
const PERF_HINTS = /\b(perf|performance|optimiz|cache|speed|latency)\b/i;
const BREAKING_HINTS = /\b(breaking|BREAKING CHANGE|remove\s+public|drop\s+support)\b/i;

function votesForFile(fc: FileChange, rawSlice: string): Map<CommitType, number> {
  const votes = new Map<CommitType, number>();
  const bump = (t: CommitType, n: number) => votes.set(t, (votes.get(t) ?? 0) + n);
  const path = fc.path.replace(/\\/g, '/');

  if (DOC_PATHS.test(path) || path.toLowerCase().endsWith('.md')) bump('docs', 3);
  if (TEST_PATHS.test(path)) bump('test', 3);
  if (CI_PATHS.test(path)) bump('ci', 3);
  if (BUILD_PATHS.test(path)) bump('build', 2);
  if (STYLE_PATHS.test(path) && !TEST_PATHS.test(path)) bump('style', 2);

  const name = basename(path).toLowerCase();
  if (['.gitignore', '.editorconfig', '.gitattributes'].includes(name)) bump('chore', 2);
  if (name.endsWith('.lock') || ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml'].includes(name)) {
    bump('chore', 2);
  }

  if (fc.status === 'A' && !TEST_PATHS.test(path) && !DOC_PATHS.test(path)) bump('feat', 1);
  if (fc.status === 'D') bump('chore', 1);

  const blob = `${path}\n${rawSlice}`;
  if (FIX_HINTS.test(blob)) bump('fix', 2);
  if (FEAT_HINTS.test(blob)) bump('feat', 2);
  if (REFACTOR_HINTS.test(blob)) bump('refactor', 2);
  if (PERF_HINTS.test(blob)) bump('perf', 2);

  if (votes.size === 0) bump('chore', 1);
  return votes;
}

function topType(votes: Map<CommitType, number>): [CommitType, number] {
  let best: CommitType = 'chore';
  let score = -1;
  for (const [t, n] of votes) {
    if (n > score) {
      best = t;
      score = n;
    }
  }
  return [best, score];
}

const MONOREPO_ROOTS = new Set([
  'packages',
  'apps',
  'services',
  'libs',
  'modules',
  'workspaces',
]);

function inferScope(paths: string[], monorepoRoots: string[] = []): string | null {
  if (!paths.length) return null;
  const candidates: string[] = [];
  const mono = new Set([...MONOREPO_ROOTS, ...monorepoRoots.map((r) => r.replace(/\/$/, ''))]);
  const roots = new Set([
    'src',
    'lib',
    'app',
    'packages',
    'services',
    'apps',
    'server',
    'client',
    'web',
    'api',
    ...mono,
  ]);

  for (const p of paths) {
    const parts = p.replace(/\\/g, '/').split('/');
    // packages/foo/... or apps/web/... → scope = foo / web
    if (parts.length >= 2 && mono.has(parts[0]!)) {
      candidates.push(basename(parts[1]!, extnameSafe(parts[1]!)));
      continue;
    }
    if (parts.length >= 2 && roots.has(parts[0]!)) {
      candidates.push(basename(parts[1]!, extnameSafe(parts[1]!)));
    } else if (parts.length >= 2) {
      candidates.push(parts[0]!);
    } else {
      const stem = basename(parts[0]!, extnameSafe(parts[0]!));
      if (stem && !['index', 'main', 'app'].includes(stem)) candidates.push(stem);
    }
  }

  if (!candidates.length) return null;
  const counts = new Map<string, number>();
  for (const c of candidates) {
    const cleaned = c.replace(/[^a-zA-Z0-9_-]+/g, '').toLowerCase();
    if (!cleaned || ['index', 'main', 'app', 'types'].includes(cleaned)) continue;
    counts.set(cleaned, (counts.get(cleaned) ?? 0) + 1);
  }
  if (!counts.size) return null;
  const scope = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]![0];
  if (!scope || scope.length > 32) return null;
  return scope;
}

function extnameSafe(name: string): string {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(i) : '';
}

export function classify(
  summary: DiffSummary,
  options?: { monorepoRoots?: string[] },
): Classification {
  if (!summary.files.length) {
    return {
      type: 'chore',
      scope: null,
      confidence: 0,
      reasons: ['no staged files'],
      breaking: false,
    };
  }

  const total = new Map<CommitType, number>();
  const reasons: string[] = [];
  const raw = summary.raw;

  for (const fc of summary.files) {
    const votes = votesForFile(fc, raw);
    for (const [t, n] of votes) total.set(t, (total.get(t) ?? 0) + n);
    const [top, score] = topType(votes);
    reasons.push(`${fc.path} → ${top} (${score})`);
  }

  const ranked = [...total.entries()].sort((a, b) => b[1] - a[1]);
  let [bestType, bestScore] = ranked[0]!;
  const second = ranked[1]?.[1] ?? 0;
  if (bestScore === second) {
    for (const preferred of COMMIT_TYPES) {
      if ((total.get(preferred) ?? 0) === bestScore) {
        bestType = preferred;
        break;
      }
    }
  }

  const sum = [...total.values()].reduce((a, b) => a + b, 0);
  const confidence = Math.round(Math.min(bestScore / Math.max(sum, 1), 1) * 100) / 100;

  return {
    type: bestType,
    scope: inferScope(summary.files.map((f) => f.path), options?.monorepoRoots),
    confidence,
    reasons: reasons.slice(0, 12),
    breaking: BREAKING_HINTS.test(raw),
  };
}
