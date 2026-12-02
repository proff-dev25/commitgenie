import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { extname, join, normalize, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateChangelog, lastTag } from './changelog.js';
import { checkMessage, checkRange } from './check.js';
import { loadSettings } from './config.js';
import {
  collectStagedDiff,
  collectWorkspaceStatus,
  createCommit,
  currentBranch,
  ensureGitRepo,
  fileDiff,
  stagePaths,
  unstagePaths,
} from './diff.js';
import { suggest } from './engine.js';
import {
  applyTicketFooter,
  assessRisk,
  buildPrPack,
  extractTicketFromBranch,
  lintMessage,
  planSplit,
  recentHistory,
  styleHint,
} from './features.js';
import { listHunks, stageHunk, unstageHunk } from './hunks.js';
import { installHook, uninstallHook, HOOK_MARKER } from './hook.js';
import { pingOllama } from './llm/ollama.js';
import { renderMessage } from './message.js';
import { forgetRepo, listRememberedRepos, rememberRepo, resolveRepoCwd } from './repos.js';
import { undoLastCommit } from './undo.js';
import { collectWorktreeInfo } from './worktree.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const UI_DIST = resolve(__dirname, '../ui/dist');

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.woff2': 'font/woff2',
};

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>;
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(payload);
}

function sendText(res: ServerResponse, status: number, body: string, type = 'text/plain'): void {
  res.writeHead(status, {
    'Content-Type': type,
    'Access-Control-Allow-Origin': '*',
  });
  res.end(body);
}

function serveStatic(res: ServerResponse, urlPath: string): boolean {
  if (!existsSync(UI_DIST)) return false;
  let rel = urlPath === '/' ? '/index.html' : urlPath;
  rel = normalize(rel).replace(/^(\.\.[/\\])+/, '');
  const file = resolve(UI_DIST, `.${rel}`);
  if (file.startsWith(UI_DIST) && existsSync(file) && statSync(file).isFile()) {
    const type = MIME[extname(file)] ?? 'application/octet-stream';
    res.writeHead(200, { 'Content-Type': type });
    res.end(readFileSync(file));
    return true;
  }
  const fallback = join(UI_DIST, 'index.html');
  if (existsSync(fallback) && !urlPath.startsWith('/api')) {
    sendText(res, 200, readFileSync(fallback, 'utf8'), MIME['.html']!);
    return true;
  }
  return false;
}

export interface ServeOptions {
  port?: number;
  cwd?: string;
  open?: boolean;
}

function resolveInitialCwd(preferred?: string): string | null {
  const candidates = [preferred, process.env.COMMITGENIE_CWD, process.cwd()].filter(
    (v): v is string => Boolean(v && String(v).trim()),
  );
  for (const candidate of candidates) {
    try {
      return rememberRepo(resolveRepoCwd(candidate)).root;
    } catch {
      /* try next */
    }
  }
  const remembered = listRememberedRepos(1)[0];
  return remembered?.root ?? null;
}

export async function startServer(options: ServeOptions = {}): Promise<{ port: number; url: string }> {
  let activeCwd: string | null = resolveInitialCwd(options.cwd);
  const port = options.port ?? Number(process.env.COMMITGENIE_UI_PORT || 4177);

  const server = createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }

    try {
      if (url.pathname === '/api/health') {
        sendJson(res, 200, { ok: true, name: 'commitgenie', cwd: activeCwd });
        return;
      }

      if (url.pathname === '/api/repos' && method === 'GET') {
        sendJson(res, 200, { active: activeCwd ?? '', repos: listRememberedRepos() });
        return;
      }

      if (url.pathname === '/api/repos' && method === 'POST') {
        const body = await readJson(req);
        if (body.action === 'forget' && body.root) {
          forgetRepo(String(body.root));
          if (activeCwd === String(body.root)) activeCwd = null;
          sendJson(res, 200, { ok: true, repos: listRememberedRepos(), active: activeCwd ?? '' });
          return;
        }
        const next = resolveRepoCwd(String(body.root ?? body.cwd ?? ''));
        activeCwd = rememberRepo(next).root;
        sendJson(res, 200, { ok: true, active: activeCwd, repos: listRememberedRepos() });
        return;
      }

      if (!activeCwd) {
        sendJson(res, 400, {
          error:
            'No git repo selected. Paste an absolute path (pwd) into the navbar and click Open.',
        });
        return;
      }

      const cwd = activeCwd;

      if (url.pathname === '/api/status' && method === 'GET') {
        const settings = loadSettings(cwd);
        const root = ensureGitRepo(cwd);
        rememberRepo(root);
        const status = collectWorkspaceStatus(cwd, settings.excludeGlobs);
        const worktree = collectWorktreeInfo(cwd);
        const hookPath = join(root, '.git', 'hooks', 'prepare-commit-msg');
        let hookInstalled = false;
        if (existsSync(hookPath)) {
          hookInstalled = readFileSync(hookPath, 'utf8').includes(HOOK_MARKER);
        }
        let ollama: { ok: boolean; message: string } | null = null;
        if (settings.llm === 'ollama') {
          ollama = await pingOllama(settings.ollamaHost, settings.ollamaModel);
        }
        sendJson(res, 200, {
          ...status,
          settings: {
            llm: settings.llm,
            ollamaHost: settings.ollamaHost,
            ollamaModel: settings.ollamaModel,
            rules: settings.rules,
            monorepoRoots: settings.monorepoRoots,
          },
          hookInstalled,
          ollama,
          cwd: root,
          worktree,
          repos: listRememberedRepos(),
        });
        return;
      }

      if (url.pathname === '/api/suggest' && method === 'POST') {
        const body = await readJson(req);
        const llm =
          body.llm === 'ollama' ? 'ollama' : body.llm === 'off' ? 'off' : undefined;
        const result = await suggest({ cwd, llm });
        let text = result.text;
        if (body.ticketMode === 'closes' || body.ticketMode === 'none') {
          text = applyTicketFooter(
            renderMessage(result.message),
            result.ticket,
            body.ticketMode === 'none' ? 'none' : 'closes',
          );
        }
        sendJson(res, 200, {
          text,
          message: result.message,
          classification: result.classification,
          files: result.summary.files,
          ticket: result.ticket,
          lint: lintMessage(text, result.settings),
          risk: result.risk,
          history: result.history,
          styleHint: result.styleHint,
          split: result.split,
          pr: buildPrPack(text),
        });
        return;
      }

      if (url.pathname === '/api/lint' && method === 'POST') {
        const body = await readJson(req);
        const message = String(body.message ?? '');
        sendJson(res, 200, { issues: lintMessage(message, loadSettings(cwd)) });
        return;
      }

      if (url.pathname === '/api/analyze' && method === 'GET') {
        const settings = loadSettings(cwd);
        const summary = collectStagedDiff(cwd, settings.excludeGlobs);
        const history = recentHistory(cwd);
        sendJson(res, 200, {
          risk: assessRisk(summary),
          split: planSplit(summary, settings),
          history,
          styleHint: styleHint(history),
          ticket: extractTicketFromBranch(currentBranch(cwd)),
          branch: currentBranch(cwd),
        });
        return;
      }

      if (url.pathname === '/api/hunks' && method === 'GET') {
        const path = url.searchParams.get('path');
        if (!path) {
          sendJson(res, 400, { error: 'path required' });
          return;
        }
        const staged = url.searchParams.get('staged') === '1';
        sendJson(res, 200, { path, staged, hunks: listHunks(path, { staged, cwd }) });
        return;
      }

      if (url.pathname === '/api/hunk' && method === 'POST') {
        const body = await readJson(req);
        const path = String(body.path ?? '');
        const index = Number(body.index ?? 0);
        const action = String(body.action ?? 'stage');
        if (!path) {
          sendJson(res, 400, { error: 'path required' });
          return;
        }
        const hunk =
          action === 'unstage' ? unstageHunk(path, index, cwd) : stageHunk(path, index, cwd);
        sendJson(res, 200, { ok: true, hunk });
        return;
      }

      if (url.pathname === '/api/diff' && method === 'GET') {
        const path = url.searchParams.get('path');
        if (!path) {
          sendJson(res, 400, { error: 'path required' });
          return;
        }
        const staged = url.searchParams.get('staged') === '1';
        const diff = fileDiff(path, { staged, cwd });
        sendJson(res, 200, { path, staged, diff });
        return;
      }

      if (url.pathname === '/api/stage' && method === 'POST') {
        const body = await readJson(req);
        const paths = Array.isArray(body.paths) ? body.paths.map(String) : [];
        stagePaths(paths, cwd);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (url.pathname === '/api/unstage' && method === 'POST') {
        const body = await readJson(req);
        const paths = Array.isArray(body.paths) ? body.paths.map(String) : [];
        unstagePaths(paths, cwd);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (url.pathname === '/api/commit' && method === 'POST') {
        const body = await readJson(req);
        const message = String(body.message ?? '');
        if (!message.trim()) {
          sendJson(res, 400, { error: 'message required' });
          return;
        }
        const settings = loadSettings(cwd);
        const issues = lintMessage(message, settings);
        if (issues.some((i) => i.level === 'error') && !body.force) {
          sendJson(res, 400, { error: 'Message failed team lint rules', issues });
          return;
        }
        const out = createCommit(message, cwd);
        sendJson(res, 200, { ok: true, output: out });
        return;
      }

      if (url.pathname === '/api/undo' && method === 'POST') {
        const body = await readJson(req);
        const result = undoLastCommit({ cwd, force: Boolean(body.force) });
        sendJson(res, 200, result);
        return;
      }

      if (url.pathname === '/api/changelog' && method === 'GET') {
        const since = url.searchParams.get('since');
        const text = generateChangelog({
          cwd,
          since: since === '' ? null : since ?? undefined,
        });
        sendJson(res, 200, { text, since: since ?? lastTag(cwd) });
        return;
      }

      if (url.pathname === '/api/check' && method === 'POST') {
        const body = await readJson(req);
        if (body.range) {
          sendJson(res, 200, checkRange(String(body.range), cwd));
          return;
        }
        sendJson(res, 200, checkMessage(String(body.message ?? ''), cwd));
        return;
      }

      if (url.pathname === '/api/hook' && method === 'POST') {
        const body = await readJson(req);
        const root = ensureGitRepo(cwd);
        if (body.action === 'install') {
          const path = installHook(root, Boolean(body.force));
          sendJson(res, 200, { ok: true, path });
          return;
        }
        if (body.action === 'uninstall') {
          const removed = uninstallHook(root);
          sendJson(res, 200, { ok: true, removed });
          return;
        }
        sendJson(res, 400, { error: 'action must be install|uninstall' });
        return;
      }

      if (method === 'GET' && serveStatic(res, url.pathname)) return;

      if (method === 'GET' && url.pathname === '/') {
        sendText(
          res,
          200,
          `<!doctype html><html><body style="font-family:system-ui;padding:2rem;background:#0c1210;color:#e8f0e9">
            <h1>CommitGenie UI</h1>
            <p>UI assets not built yet. Run <code>npm run ui:build</code> then <code>npm run ui</code>.</p>
          </body></html>`,
          'text/html; charset=utf-8',
        );
        return;
      }

      sendJson(res, 404, { error: 'not found', path: url.pathname });
    } catch (err) {
      sendJson(res, 500, {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  await new Promise<void>((resolvePromise, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => resolvePromise());
  });

  return { port, url: `http://127.0.0.1:${port}` };
}

export function packageRoot(): string {
  return resolve(__dirname, '..');
}

export function relativeCwd(cwd: string): string {
  try {
    return relative(packageRoot(), cwd) || '.';
  } catch {
    return cwd;
  }
}
