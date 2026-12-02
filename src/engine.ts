import { classify } from './classify.js';
import { loadSettings } from './config.js';
import { collectStagedDiff, collectWorkspaceStatus, currentBranch } from './diff.js';
import {
  applyTicketFooter,
  assessRisk,
  extractTicketFromBranch,
  lintMessage,
  planSplit,
  recentHistory,
  styleHint,
} from './features.js';
import { generateWithOllama } from './llm/ollama.js';
import { buildHeuristicMessage, renderMessage } from './message.js';
import type {
  Classification,
  CommitMessage,
  DiffSummary,
  HistoryEntry,
  LintIssue,
  RiskFlag,
  Settings,
  SplitGroup,
} from './types.js';

export interface Suggestion {
  message: CommitMessage;
  classification: Classification;
  summary: DiffSummary;
  settings: Settings;
  text: string;
  ticket: string | null;
  lint: LintIssue[];
  risk: RiskFlag[];
  history: HistoryEntry[];
  styleHint: string | null;
  split: SplitGroup[];
}

export function emptyStagedError(cwd = process.cwd()): Error {
  const settings = loadSettings(cwd);
  try {
    const ws = collectWorkspaceStatus(cwd, settings.excludeGlobs);
    const pending = [...ws.unstaged, ...ws.untracked].slice(0, 8);
    const lines = [
      'No staged changes. Stage files with `git add` (or open the UI: `commitgenie ui`).',
    ];
    if (pending.length) {
      lines.push('');
      lines.push('Working tree has unstaged / untracked files:');
      for (const f of pending) lines.push(`  ${f.xy} ${f.path}`);
      if (ws.unstaged.length + ws.untracked.length > pending.length) {
        lines.push(
          `  … and ${ws.unstaged.length + ws.untracked.length - pending.length} more`,
        );
      }
      lines.push('');
      lines.push('Try:  git add -p   or   commitgenie ui');
    }
    return new Error(lines.join('\n'));
  } catch {
    return new Error(
      'No staged changes. Stage files with `git add` before running CommitGenie (or `commitgenie ui`).',
    );
  }
}

export async function suggest(options?: {
  cwd?: string;
  llm?: 'off' | 'ollama';
  settings?: Settings;
}): Promise<Suggestion> {
  const cwd = options?.cwd ?? process.cwd();
  const settings = options?.settings ?? loadSettings(cwd);
  if (options?.llm) settings.llm = options.llm;

  const summary = collectStagedDiff(cwd, settings.excludeGlobs);
  if (!summary.files.length) {
    throw emptyStagedError(cwd);
  }

  const classification = classify(summary, { monorepoRoots: settings.monorepoRoots });
  let message: CommitMessage;
  if (settings.llm === 'ollama') {
    message = await generateWithOllama(summary, classification, settings);
  } else {
    message = buildHeuristicMessage(summary, classification, settings);
  }

  const branch = currentBranch(cwd);
  const ticket = extractTicketFromBranch(branch);
  let text = renderMessage(message);
  text = applyTicketFooter(text, ticket, 'refs');

  const history = recentHistory(cwd);
  return {
    message,
    classification,
    summary,
    settings,
    text,
    ticket,
    lint: lintMessage(text, settings),
    risk: assessRisk(summary),
    history,
    styleHint: styleHint(history),
    split: planSplit(summary, settings),
  };
}
