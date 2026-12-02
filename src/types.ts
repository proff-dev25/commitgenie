export type CommitType =
  | 'feat'
  | 'fix'
  | 'docs'
  | 'style'
  | 'refactor'
  | 'perf'
  | 'test'
  | 'build'
  | 'ci'
  | 'chore';

export interface FileChange {
  path: string;
  status: string;
  additions: number;
  deletions: number;
  languageHint: string;
}

export interface DiffSummary {
  files: FileChange[];
  raw: string;
  staged: boolean;
}

export interface WorkspaceFile {
  path: string;
  /** Original path for renames */
  fromPath?: string;
  /** XY porcelain: index + worktree chars, e.g. "M ", " M", "??" */
  xy: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
  additions: number;
  deletions: number;
  languageHint: string;
}

export interface WorkspaceStatus {
  root: string;
  branch: string;
  ahead: number;
  behind: number;
  staged: FileChange[];
  unstaged: WorkspaceFile[];
  untracked: WorkspaceFile[];
  /** Every dirty path once, with flags — for reliable UI catch-up */
  entries: WorkspaceFile[];
  stagedAdditions: number;
  stagedDeletions: number;
  unstagedAdditions: number;
  unstagedDeletions: number;
  dirtyCount: number;
}

export interface Classification {
  type: CommitType;
  scope: string | null;
  confidence: number;
  reasons: string[];
  breaking: boolean;
}

export interface CommitMessage {
  type: CommitType;
  scope: string | null;
  subject: string;
  body: string | null;
  breaking: boolean;
  footer: string | null;
  source: string;
}

export interface TeamRules {
  requireScope: boolean;
  requireTicket: boolean;
  bannedSubjects: string[];
  allowedTypes: CommitType[] | null;
  subjectPattern: string | null;
}

export interface Settings {
  llm: 'off' | 'ollama';
  ollamaHost: string;
  ollamaModel: string;
  maxSubject: number;
  includeBody: boolean;
  includeBreaking: boolean;
  scopeFromPaths: boolean;
  excludeGlobs: string[];
  monorepoRoots: string[];
  rules: TeamRules;
}

export interface LintIssue {
  level: 'error' | 'warn' | 'info';
  code: string;
  message: string;
}

export interface RiskFlag {
  level: 'high' | 'medium' | 'low';
  code: string;
  message: string;
  paths?: string[];
}

export interface SplitGroup {
  id: string;
  type: CommitType;
  scope: string | null;
  paths: string[];
  rationale: string;
  suggestedSubject: string;
}

export interface HistoryEntry {
  hash: string;
  subject: string;
  type: string | null;
  scope: string | null;
}
