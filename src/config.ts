import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { CommitType, Settings, TeamRules } from './types.js';

const DEFAULT_RULES: TeamRules = {
  requireScope: false,
  requireTicket: false,
  // WIP markers only by default — "update"/"fix" remain soft-warns in lint,
  // not hard bans, so heuristic Suggest → Commit is not blocked out of the box.
  bannedSubjects: ['wip', 'tmp', 'temp'],
  allowedTypes: null,
  subjectPattern: null,
};

const DEFAULTS: Settings = {
  llm: 'off',
  ollamaHost: 'http://127.0.0.1:11434',
  ollamaModel: 'llama3.2',
  maxSubject: 72,
  includeBody: true,
  includeBreaking: true,
  scopeFromPaths: true,
  excludeGlobs: [
    '**/package-lock.json',
    '**/yarn.lock',
    '**/pnpm-lock.yaml',
    '**/composer.lock',
    '**/*.min.js',
    '**/*.map',
  ],
  monorepoRoots: ['packages', 'apps', 'services', 'libs', 'modules'],
  rules: { ...DEFAULT_RULES, bannedSubjects: [...DEFAULT_RULES.bannedSubjects] },
};

function parseSimpleToml(raw: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  let listKey: string | null = null;
  const list: unknown[] = [];

  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    if (listKey && trimmed.startsWith('-')) {
      const value = trimmed.slice(1).trim().replace(/^["']|["']$/g, '');
      list.push(value === 'true' ? true : value === 'false' ? false : value);
      continue;
    }

    if (listKey) {
      out[listKey] = [...list];
      list.length = 0;
      listKey = null;
    }

    const m = /^([A-Za-z0-9_]+)\s*=\s*(.*)$/.exec(trimmed);
    if (!m) continue;
    const key = m[1]!;
    let value = m[2]!.trim();
    if (value === '') {
      listKey = key;
      continue;
    }
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      out[key] = value.slice(1, -1);
      continue;
    }
    if (value === 'true' || value === 'false') {
      out[key] = value === 'true';
      continue;
    }
    if (/^\d+$/.test(value)) {
      out[key] = Number(value);
      continue;
    }
    out[key] = value;
  }

  if (listKey) out[listKey] = [...list];
  return out;
}

function applyRaw(settings: Settings, data: Record<string, unknown>): void {
  if (typeof data.llm === 'string') {
    settings.llm = data.llm === 'ollama' ? 'ollama' : 'off';
  }
  if (typeof data.ollama_host === 'string') settings.ollamaHost = data.ollama_host;
  if (typeof data.ollama_model === 'string') settings.ollamaModel = data.ollama_model;
  if (typeof data.max_subject === 'number') settings.maxSubject = data.max_subject;
  if (typeof data.include_body === 'boolean') settings.includeBody = data.include_body;
  if (typeof data.include_breaking === 'boolean') {
    settings.includeBreaking = data.include_breaking;
  }
  if (Array.isArray(data.exclude_globs)) {
    settings.excludeGlobs = data.exclude_globs.map(String);
  }
  if (Array.isArray(data.monorepo_roots)) {
    settings.monorepoRoots = data.monorepo_roots.map(String);
  }
  if (typeof data.require_scope === 'boolean') settings.rules.requireScope = data.require_scope;
  if (typeof data.require_ticket === 'boolean') settings.rules.requireTicket = data.require_ticket;
  if (Array.isArray(data.banned_subjects)) {
    settings.rules.bannedSubjects = data.banned_subjects.map(String);
  }
  if (Array.isArray(data.allowed_types)) {
    settings.rules.allowedTypes = data.allowed_types.map(String) as CommitType[];
  }
  if (typeof data.subject_pattern === 'string') {
    settings.rules.subjectPattern = data.subject_pattern;
  }
}

export function loadSettings(cwd = process.cwd()): Settings {
  const settings: Settings = {
    ...DEFAULTS,
    excludeGlobs: [...DEFAULTS.excludeGlobs],
    monorepoRoots: [...DEFAULTS.monorepoRoots],
    rules: {
      ...DEFAULT_RULES,
      bannedSubjects: [...DEFAULT_RULES.bannedSubjects],
      allowedTypes: DEFAULT_RULES.allowedTypes ? [...DEFAULT_RULES.allowedTypes] : null,
    },
  };

  const configPath = join(cwd, '.commitgenie.toml');
  if (existsSync(configPath)) {
    applyRaw(settings, parseSimpleToml(readFileSync(configPath, 'utf8')));
  }

  if (process.env.COMMITGENIE_LLM) {
    settings.llm = process.env.COMMITGENIE_LLM === 'ollama' ? 'ollama' : 'off';
  }
  if (process.env.COMMITGENIE_OLLAMA_HOST) {
    settings.ollamaHost = process.env.COMMITGENIE_OLLAMA_HOST;
  }
  if (process.env.COMMITGENIE_OLLAMA_MODEL) {
    settings.ollamaModel = process.env.COMMITGENIE_OLLAMA_MODEL;
  }

  return settings;
}
