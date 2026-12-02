import { spawnSync } from 'node:child_process';
import { basename } from 'node:path';
import { classify } from './classify.js';
import { ensureGitRepo } from './diff.js';
import { buildHeuristicMessage, parseConventional, renderMessage } from './message.js';
import type {
  CommitType,
  DiffSummary,
  FileChange,
  HistoryEntry,
  LintIssue,
  RiskFlag,
  Settings,
  SplitGroup,
} from './types.js';

const TICKET_RE =
  /\b((?:[A-Z][A-Z0-9]+-\d+)|(?:#\d+)|(?:GH-\d+)|(?:closes|fixes|refs)\s+#?\d+)\b/i;

const SECRET_PATH =
  /(^|\/)(\.env|\.env\..+|credentials|secrets|id_rsa|.*\.(pem|p12|keystore))$/i;
const MIGRATION_PATH = /(^|\/)(migrations?|db\/migrate|supabase\/migrations)\//i;
const LOCK_PATH = /(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|composer\.lock)$/i;

const SECRET_IN_DIFF =
  /(?:^|\n)\+.*(?:(?:api[_-]?key|secret|password|token|private[_-]?key)\s*[:=]\s*['"][^'"]{8,}|AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{20,}|sk-[A-Za-z0-9]{20,}|-----BEGIN (?:RSA |OPENSSH )?PRIVATE KEY-----)/i;

export function extractTicketFromBranch(branch: string): string | null {
  const m = TICKET_RE.exec(branch);
  if (!m) return null;
  const raw = m[1]!;
  if (/^#\d+$/.test(raw)) return raw;
  if (/^\d+$/.test(raw)) return `#${raw}`;
  return raw.toUpperCase().startsWith('GH-') || raw.includes('-')
    ? raw.replace(/^closes\s+|^fixes\s+|^refs\s+/i, '').trim()
    : raw;
}

export function applyTicketFooter(
  messageText: string,
  ticket: string | null,
  mode: 'closes' | 'refs' | 'none' = 'refs',
): string {
  if (!ticket || mode === 'none') return messageText;
  const label = mode === 'closes' ? 'Closes' : 'Refs';
  const ref = ticket.startsWith('#') ? ticket : ticket.includes('-') ? ticket : `#${ticket}`;
  const line = `${label}: ${ref}`;
  if (messageText.includes(line) || messageText.includes(ref)) return messageText;
  return `${messageText.replace(/\s+$/u, '')}\n\n${line}\n`;
}

export function lintMessage(text: string, settingsOrMax?: Settings | number): LintIssue[] {
  const settings = typeof settingsOrMax === 'object' ? settingsOrMax : null;
  const maxSubject = settings?.maxSubject ?? (typeof settingsOrMax === 'number' ? settingsOrMax : 72);
  const rules = settings?.rules;
  const issues: LintIssue[] = [];
  const trimmed = text.trim();
  if (!trimmed) {
    issues.push({ level: 'error', code: 'empty', message: 'Commit message is empty.' });
    return issues;
  }

  const parsed = parseConventional(trimmed);
  const first = trimmed.split(/\r?\n/)[0] ?? '';

  if (!parsed) {
    issues.push({
      level: 'error',
      code: 'conventional',
      message: 'First line must be type(scope)?: subject (Conventional Commits).',
    });
  } else {
    if (parsed.subject.length > maxSubject) {
      issues.push({
        level: 'error',
        code: 'subject-length',
        message: `Subject is ${parsed.subject.length} chars (max ${maxSubject}).`,
      });
    }
    if (parsed.subject.endsWith('.')) {
      issues.push({
        level: 'warn',
        code: 'trailing-period',
        message: 'Subject should not end with a period.',
      });
    }
    if (/^[A-Z]/.test(parsed.subject) && !/^[A-Z]{2,}/.test(parsed.subject)) {
      issues.push({
        level: 'info',
        code: 'capitalization',
        message: 'Prefer lowercase subject after the type (imperative mood).',
      });
    }
    const weak = /^(update|change|wip|fix|stuff|misc)\b/i;
    if (weak.test(parsed.subject)) {
      issues.push({
        level: 'warn',
        code: 'vague-subject',
        message: 'Subject looks vague — say what changed and why it matters.',
      });
    }
    if (rules?.requireScope && !parsed.scope) {
      issues.push({
        level: 'error',
        code: 'require-scope',
        message: 'Team rule: scope is required (type(scope): subject).',
      });
    }
    if (rules?.allowedTypes && !rules.allowedTypes.includes(parsed.type)) {
      issues.push({
        level: 'error',
        code: 'allowed-types',
        message: `Team rule: type "${parsed.type}" not in allowed list (${rules.allowedTypes.join(', ')}).`,
      });
    }
    if (rules?.bannedSubjects?.length) {
      const subj = parsed.subject.toLowerCase();
      for (const banned of rules.bannedSubjects) {
        if (subj === banned.toLowerCase() || subj.startsWith(`${banned.toLowerCase()} `)) {
          issues.push({
            level: 'error',
            code: 'banned-subject',
            message: `Team rule: subject starts with banned word "${banned}".`,
          });
          break;
        }
      }
    }
    if (rules?.subjectPattern) {
      try {
        const re = new RegExp(rules.subjectPattern);
        if (!re.test(parsed.subject)) {
          issues.push({
            level: 'error',
            code: 'subject-pattern',
            message: `Team rule: subject must match /${rules.subjectPattern}/.`,
          });
        }
      } catch {
        issues.push({
          level: 'warn',
          code: 'bad-subject-pattern',
          message: 'Team rule subject_pattern is not a valid RegExp.',
        });
      }
    }
  }

  if (rules?.requireTicket && !TICKET_RE.test(trimmed)) {
    issues.push({
      level: 'error',
      code: 'require-ticket',
      message: 'Team rule: ticket / issue reference required (e.g. ABC-123 or #42).',
    });
  }

  if (first.length > maxSubject + 20) {
    issues.push({
      level: 'warn',
      code: 'header-long',
      message: 'Header line is very long; keep type/scope/subject scannable.',
    });
  }

  if (/\b(WIP|TODO|DO NOT MERGE)\b/i.test(trimmed)) {
    issues.push({
      level: 'warn',
      code: 'wip-marker',
      message: 'Message contains a WIP / DO NOT MERGE marker.',
    });
  }

  return issues;
}

export function assessRisk(summary: DiffSummary): RiskFlag[] {
  const flags: RiskFlag[] = [];
  const paths = summary.files.map((f) => f.path);
  const secretHits = paths.filter((p) => SECRET_PATH.test(p));
  if (secretHits.length) {
    flags.push({
      level: 'high',
      code: 'secrets-path',
      message: 'Possible secrets or credential files are staged.',
      paths: secretHits,
    });
  }

  const migrations = paths.filter((p) => MIGRATION_PATH.test(p));
  if (migrations.length) {
    flags.push({
      level: 'medium',
      code: 'migrations',
      message: 'Database migration files detected — review carefully before pushing.',
      paths: migrations,
    });
  }

  const locks = paths.filter((p) => LOCK_PATH.test(p));
  if (locks.length && locks.length === paths.length) {
    flags.push({
      level: 'low',
      code: 'lockfile-only',
      message: 'Commit is only lockfile changes.',
      paths: locks,
    });
  }

  const total = summary.files.reduce((n, f) => n + f.additions + f.deletions, 0);
  if (total > 800) {
    flags.push({
      level: 'medium',
      code: 'large-diff',
      message: `Large staged diff (+/- ${total} lines). Consider splitting commits.`,
    });
  }

  if (summary.files.length > 25) {
    flags.push({
      level: 'medium',
      code: 'many-files',
      message: `${summary.files.length} files staged — split by concern if possible.`,
    });
  }

  const deleted = summary.files.filter((f) => f.status === 'D');
  if (deleted.length >= 5) {
    flags.push({
      level: 'medium',
      code: 'mass-delete',
      message: `${deleted.length} deletions staged.`,
      paths: deleted.map((f) => f.path),
    });
  }

  if (SECRET_IN_DIFF.test(summary.raw)) {
    flags.push({
      level: 'high',
      code: 'secrets-in-diff',
      message:
        'Possible secret/token value detected in staged diff content — remove before committing.',
    });
  }

  return flags;
}

export function planSplit(summary: DiffSummary, settings: Settings): SplitGroup[] {
  if (!summary.files.length) return [];

  const buckets = new Map<string, { type: CommitType; scope: string | null; files: FileChange[] }>();

  for (const file of summary.files) {
    const mini: DiffSummary = {
      files: [file],
      raw: summary.raw,
      staged: true,
    };
    const c = classify(mini, { monorepoRoots: settings.monorepoRoots });
    const key = `${c.type}::${c.scope ?? '_'}`;
    const bucket = buckets.get(key) ?? { type: c.type, scope: c.scope, files: [] };
    bucket.files.push(file);
    buckets.set(key, bucket);
  }

  const groups: SplitGroup[] = [];
  let i = 0;
  for (const bucket of buckets.values()) {
    const mini: DiffSummary = { files: bucket.files, raw: summary.raw, staged: true };
    const c = classify(mini, { monorepoRoots: settings.monorepoRoots });
    const msg = buildHeuristicMessage(mini, c, { ...settings, includeBody: false });
    groups.push({
      id: `g${++i}`,
      type: bucket.type,
      scope: bucket.scope,
      paths: bucket.files.map((f) => f.path),
      rationale: `Grouped ${bucket.files.length} file(s) as ${bucket.type}${bucket.scope ? `(${bucket.scope})` : ''}`,
      suggestedSubject: `${msg.type}${msg.scope ? `(${msg.scope})` : ''}: ${msg.subject}`,
    });
  }

  return groups.sort((a, b) => b.paths.length - a.paths.length);
}

export function recentHistory(cwd = process.cwd(), limit = 12): HistoryEntry[] {
  const root = ensureGitRepo(cwd);
  const result = spawnSync(
    'git',
    ['log', `-n${limit}`, '--pretty=format:%h%x09%s'],
    { cwd: root, encoding: 'utf8' },
  );
  if (result.status !== 0) return [];
  const lines = (result.stdout || '').split(/\r?\n/).filter(Boolean);
  return lines.map((line) => {
    const [hash, ...rest] = line.split('\t');
    const subject = rest.join('\t');
    const parsed = parseConventional(subject);
    return {
      hash: hash ?? '',
      subject,
      type: parsed?.type ?? null,
      scope: parsed?.scope ?? null,
    };
  });
}

export function buildPrPack(messageText: string): { title: string; body: string } {
  const lines = messageText.trim().split(/\r?\n/);
  const title = lines[0] ?? '';
  const body = lines.slice(1).join('\n').trim();
  return {
    title,
    body: body || '## Summary\n\n-\n\n## Test plan\n\n- [ ] ',
  };
}

export function styleHint(history: HistoryEntry[]): string | null {
  const typed = history.filter((h) => h.type);
  if (typed.length < 3) return null;
  const counts = new Map<string, number>();
  for (const h of typed) counts.set(h.type!, (counts.get(h.type!) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!top) return null;
  const scoped = typed.filter((h) => h.scope).length;
  return `Recent history leans ${top[0]} (${top[1]}/${typed.length}). ${
    scoped > typed.length / 2 ? 'Scopes are used often — keep them.' : 'Scopes are rare in recent commits.'
  }`;
}

export function renderSplitPreview(group: SplitGroup, settings: Settings, summary: DiffSummary): string {
  const files = summary.files.filter((f) => group.paths.includes(f.path));
  const mini: DiffSummary = { files, raw: summary.raw, staged: true };
  const c = classify(mini);
  const msg = buildHeuristicMessage(mini, c, settings);
  return renderMessage(msg);
}

export function shortName(path: string): string {
  return basename(path);
}
