export interface FileChange {
  path: string;
  status: string;
  additions: number;
  deletions: number;
  languageHint: string;
}

export interface WorkspaceFile {
  path: string;
  fromPath?: string;
  xy: string;
  staged: boolean;
  unstaged: boolean;
  untracked: boolean;
  additions: number;
  deletions: number;
  languageHint: string;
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
  type: string;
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

export interface RememberedRepo {
  root: string;
  name: string;
  lastUsed: number;
}

export interface DiffHunk {
  id: string;
  path: string;
  staged: boolean;
  header: string;
  additions: number;
  deletions: number;
  preview: string;
}

export interface StatusPayload {
  root: string;
  branch: string;
  ahead: number;
  behind: number;
  cwd: string;
  staged: FileChange[];
  unstaged: WorkspaceFile[];
  untracked: WorkspaceFile[];
  entries: WorkspaceFile[];
  stagedAdditions: number;
  stagedDeletions: number;
  unstagedAdditions: number;
  unstagedDeletions: number;
  dirtyCount: number;
  hookInstalled: boolean;
  settings: {
    llm: string;
    ollamaHost: string;
    ollamaModel: string;
    rules?: Record<string, unknown>;
    monorepoRoots?: string[];
  };
  ollama: { ok: boolean; message: string } | null;
  repos?: RememberedRepo[];
  worktree?: {
    isLinkedWorktree: boolean;
    gpgSignEnabled: boolean;
    worktrees: Array<{ path: string; branch: string }>;
  };
}

export interface SuggestPayload {
  text: string;
  message: {
    type: string;
    scope: string | null;
    subject: string;
    body: string | null;
    breaking: boolean;
    source: string;
  };
  classification: {
    type: string;
    scope: string | null;
    confidence: number;
    reasons: string[];
    breaking: boolean;
  };
  files: FileChange[];
  ticket: string | null;
  lint: LintIssue[];
  risk: RiskFlag[];
  history: HistoryEntry[];
  styleHint: string | null;
  split: SplitGroup[];
  pr: { title: string; body: string };
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || res.statusText);
  return data;
}

export const api = {
  status: () => req<StatusPayload>('/api/status'),
  repos: () => req<{ active: string; repos: RememberedRepo[] }>('/api/repos'),
  switchRepo: (root: string) =>
    req<{ ok: boolean; active: string; repos: RememberedRepo[] }>('/api/repos', {
      method: 'POST',
      body: JSON.stringify({ root }),
    }),
  suggest: (llm?: string, ticketMode?: string) =>
    req<SuggestPayload>('/api/suggest', {
      method: 'POST',
      body: JSON.stringify({ ...(llm ? { llm } : {}), ...(ticketMode ? { ticketMode } : {}) }),
    }),
  lint: (message: string) =>
    req<{ issues: LintIssue[] }>('/api/lint', {
      method: 'POST',
      body: JSON.stringify({ message }),
    }),
  analyze: () =>
    req<{
      risk: RiskFlag[];
      split: SplitGroup[];
      history: HistoryEntry[];
      styleHint: string | null;
      ticket: string | null;
      branch: string;
    }>('/api/analyze'),
  hunks: (path: string, staged: boolean) =>
    req<{ hunks: DiffHunk[] }>(
      `/api/hunks?path=${encodeURIComponent(path)}&staged=${staged ? '1' : '0'}`,
    ),
  hunk: (path: string, index: number, action: 'stage' | 'unstage') =>
    req<{ ok: boolean }>('/api/hunk', {
      method: 'POST',
      body: JSON.stringify({ path, index, action }),
    }),
  diff: (path: string, staged: boolean) =>
    req<{ path: string; diff: string }>(
      `/api/diff?path=${encodeURIComponent(path)}&staged=${staged ? '1' : '0'}`,
    ),
  stage: (paths: string[]) =>
    req<{ ok: boolean }>('/api/stage', {
      method: 'POST',
      body: JSON.stringify({ paths }),
    }),
  unstage: (paths: string[]) =>
    req<{ ok: boolean }>('/api/unstage', {
      method: 'POST',
      body: JSON.stringify({ paths }),
    }),
  commit: (message: string, force = false) =>
    req<{ ok: boolean; output: string }>('/api/commit', {
      method: 'POST',
      body: JSON.stringify({ message, force }),
    }),
  undo: (force = false) =>
    req<{ message: string }>('/api/undo', {
      method: 'POST',
      body: JSON.stringify({ force }),
    }),
  changelog: () => req<{ text: string; since: string | null }>('/api/changelog'),
  hook: (action: 'install' | 'uninstall', force = false) =>
    req<{ ok: boolean }>('/api/hook', {
      method: 'POST',
      body: JSON.stringify({ action, force }),
    }),
};
