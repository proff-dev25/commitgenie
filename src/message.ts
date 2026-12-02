import { basename } from 'node:path';
import { totalAdditions, totalDeletions } from './diff.js';
import type { Classification, CommitMessage, DiffSummary, Settings } from './types.js';

const VERBS: Record<string, string> = {
  feat: 'add',
  fix: 'resolve',
  docs: 'document',
  style: 'adjust',
  refactor: 'refactor',
  perf: 'improve',
  test: 'add',
  build: 'adjust',
  ci: 'adjust',
  chore: 'adjust',
};

function truncate(text: string, maxLen: number): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}

function subjectFromFiles(summary: DiffSummary, classification: Classification): string {
  const files = summary.files;
  const verb = VERBS[classification.type] ?? 'adjust';

  if (files.length === 1) {
    const name = basename(files[0]!.path);
    const stem = name.replace(/\.[^.]+$/, '').replace(/[_-]/g, ' ');
    const action: Record<string, string> = {
      A: 'add',
      D: 'remove',
      M: verb,
      R: 'rename',
    };
    return truncate(`${action[files[0]!.status] ?? verb} ${stem}`, 72);
  }

  if (classification.scope) return truncate(`${verb} ${classification.scope} module`, 72);

  const dirs = files.slice(0, 5).map((f) => {
    const parts = f.path.split('/');
    return parts.length > 1 ? parts[0]! : parts[0]!;
  });
  const unique = [...new Set(dirs)];
  if (unique.length === 1) return truncate(`${verb} ${unique[0]}`, 72);
  return truncate(`${verb} ${files.length} files`, 72);
}

function bodyFromSummary(summary: DiffSummary): string {
  const lines = [
    `Files: ${summary.files.length}  +${totalAdditions(summary)}/-${totalDeletions(summary)}`,
    '',
  ];
  for (const fc of summary.files.slice(0, 20)) {
    lines.push(`- [${fc.status}] ${fc.path} (+${fc.additions}/-${fc.deletions})`);
  }
  if (summary.files.length > 20) {
    lines.push(`- … and ${summary.files.length - 20} more`);
  }
  return lines.join('\n');
}

export function renderMessage(msg: CommitMessage): string {
  const scope = msg.scope ? `(${msg.scope})` : '';
  const bang = msg.breaking ? '!' : '';
  const header = `${msg.type}${scope}${bang}: ${msg.subject}`;
  const parts = [header];
  if (msg.body) {
    parts.push('');
    parts.push(msg.body.replace(/\s+$/u, ''));
  }
  if (msg.footer) {
    parts.push('');
    parts.push(msg.footer.replace(/\s+$/u, ''));
  }
  return `${parts.join('\n').replace(/\s+$/u, '')}\n`;
}

export function buildHeuristicMessage(
  summary: DiffSummary,
  classification: Classification,
  settings: Settings,
): CommitMessage {
  let subject = subjectFromFiles(summary, classification);
  subject = truncate(subject, settings.maxSubject).replace(/\.$/, '');

  return {
    type: classification.type,
    scope: settings.scopeFromPaths ? classification.scope : null,
    subject,
    body: settings.includeBody ? bodyFromSummary(summary) : null,
    breaking: classification.breaking,
    footer:
      classification.breaking && settings.includeBreaking
        ? 'BREAKING CHANGE: this commit includes API or behavior changes detected in the diff.'
        : null,
    source: 'heuristic',
  };
}

export function parseConventional(text: string): CommitMessage | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const [first, ...rest] = trimmed.split(/\r?\n/);
  const m =
    /^(?<type>feat|fix|docs|style|refactor|perf|test|build|ci|chore)(?:\((?<scope>[^)]+)\))?(?<bang>!)?:\s*(?<subject>.+)$/.exec(
      first!.trim(),
    );
  if (!m?.groups) return null;

  let footer: string | null = null;
  const bodyLines: string[] = [];
  for (const line of rest) {
    if (line.startsWith('BREAKING CHANGE:')) footer = line;
    else bodyLines.push(line);
  }
  const body = bodyLines.join('\n').trim() || null;

  return {
    type: m.groups.type as CommitMessage['type'],
    scope: m.groups.scope ?? null,
    subject: m.groups.subject!.trim().replace(/\.$/, ''),
    body,
    breaking: Boolean(m.groups.bang) || Boolean(footer),
    footer,
    source: 'parsed',
  };
}
