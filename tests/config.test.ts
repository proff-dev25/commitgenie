import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadSettings } from '../src/config.js';

const prev: Record<string, string | undefined> = {};

afterEach(() => {
  for (const key of Object.keys(prev)) {
    if (prev[key] === undefined) delete process.env[key];
    else process.env[key] = prev[key];
    delete prev[key];
  }
});

function stashEnv(key: string): void {
  prev[key] = process.env[key];
  delete process.env[key];
}

describe('loadSettings', () => {
  it('loads defaults when no config file is present', () => {
    stashEnv('COMMITGENIE_LLM');
    const dir = mkdtempSync(join(tmpdir(), 'cg-'));
    const s = loadSettings(dir);
    expect(s.llm).toBe('off');
    expect(s.maxSubject).toBe(72);
    expect(s.excludeGlobs.length).toBeGreaterThan(0);
  });

  it('reads .commitgenie.toml overrides', () => {
    stashEnv('COMMITGENIE_LLM');
    stashEnv('COMMITGENIE_OLLAMA_MODEL');
    const dir = mkdtempSync(join(tmpdir(), 'cg-'));
    writeFileSync(
      join(dir, '.commitgenie.toml'),
      [
        'llm = "ollama"',
        'ollama_model = "qwen2.5-coder"',
        'max_subject = 50',
        'include_body = false',
        'exclude_globs =',
        '  - "**/dist/**"',
      ].join('\n'),
      'utf8',
    );
    const s = loadSettings(dir);
    expect(s.llm).toBe('ollama');
    expect(s.ollamaModel).toBe('qwen2.5-coder');
    expect(s.maxSubject).toBe(50);
    expect(s.includeBody).toBe(false);
    expect(s.excludeGlobs).toEqual(['**/dist/**']);
  });

  it('lets env vars override file config', () => {
    const dir = mkdtempSync(join(tmpdir(), 'cg-'));
    writeFileSync(join(dir, '.commitgenie.toml'), 'llm = "off"\n', 'utf8');
    stashEnv('COMMITGENIE_LLM');
    process.env.COMMITGENIE_LLM = 'ollama';
    const s = loadSettings(dir);
    expect(s.llm).toBe('ollama');
  });
});
