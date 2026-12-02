import { truncatedRaw } from '../diff.js';
import { buildHeuristicMessage, parseConventional, renderMessage } from '../message.js';
import type { Classification, CommitMessage, DiffSummary, Settings } from '../types.js';

const SYSTEM = `You write Conventional Commits messages for git.
Rules:
- Output ONLY the commit message text (no markdown fences, no commentary).
- First line: type(optional-scope): subject
- Types: feat, fix, docs, style, refactor, perf, test, build, ci, chore
- Subject: imperative mood, no trailing period, <= 72 chars
- Optional body after a blank line; keep it factual
- If breaking, use ! after type/scope and a BREAKING CHANGE: footer`;

export async function generateWithOllama(
  summary: DiffSummary,
  classification: Classification,
  settings: Settings,
): Promise<CommitMessage> {
  const heuristic = buildHeuristicMessage(summary, classification, settings);
  const fileList = summary.files
    .slice(0, 40)
    .map((f) => `- [${f.status}] ${f.path} (+${f.additions}/-${f.deletions})`)
    .join('\n');

  const prompt =
    `Heuristic suggestion (may refine):\n${renderMessage(heuristic).trim()}\n\n` +
    `Suggested type=${classification.type} scope=${classification.scope} ` +
    `confidence=${classification.confidence}\n\n` +
    `Changed files:\n${fileList}\n\n` +
    `Diff:\n${truncatedRaw(summary, 10_000)}\n`;

  const url = `${settings.ollamaHost.replace(/\/$/, '')}/api/generate`;

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: settings.ollamaModel,
        prompt,
        system: SYSTEM,
        stream: false,
        options: { temperature: 0.2, num_predict: 256 },
      }),
      signal: AbortSignal.timeout(60_000),
    });

    if (!res.ok) {
      heuristic.source = `heuristic (ollama HTTP ${res.status})`;
      return heuristic;
    }

    const data = (await res.json()) as { response?: string };
    const text = String(data.response ?? '').trim();
    const parsed = parseConventional(text);
    if (parsed) {
      parsed.source = 'ollama';
      return parsed;
    }

    const subject = text.split(/\r?\n/)[0]?.trim().replace(/\.$/, '') ?? heuristic.subject;
    return {
      type: classification.type,
      scope: settings.scopeFromPaths ? classification.scope : null,
      subject: subject.slice(0, settings.maxSubject),
      body: text.split(/\r?\n/).slice(1).join('\n').trim() || heuristic.body,
      breaking: classification.breaking,
      footer: heuristic.footer,
      source: 'ollama',
    };
  } catch (err) {
    heuristic.source = `heuristic (ollama error: ${err instanceof Error ? err.message : String(err)})`;
    return heuristic;
  }
}

export async function pingOllama(
  host: string,
  model: string,
): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await fetch(`${host.replace(/\/$/, '')}/api/tags`, {
      signal: AbortSignal.timeout(5_000),
    });
    if (!res.ok) return { ok: false, message: `Ollama HTTP ${res.status}` };
    const data = (await res.json()) as { models?: Array<{ name?: string }> };
    const models = (data.models ?? []).map((m) => m.name ?? '');
    const found = models.some((m) => m === model || m.startsWith(`${model}:`) || m.startsWith(model));
    if (!found) {
      return {
        ok: false,
        message: `Ollama up, but model ${JSON.stringify(model)} not found. Installed: ${models.slice(0, 8).join(', ') || '(none)'}`,
      };
    }
    return { ok: true, message: `Ollama reachable; model ${JSON.stringify(model)} available` };
  } catch (err) {
    return {
      ok: false,
      message: `Ollama unreachable at ${host}: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
