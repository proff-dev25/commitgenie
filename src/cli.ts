#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Command } from 'commander';
import { generateChangelog, lastTag } from './changelog.js';
import { checkMessage, checkRange } from './check.js';
import { loadSettings } from './config.js';
import {
  collectStagedDiff,
  collectWorkspaceStatus,
  ensureGitRepo,
  totalAdditions,
  totalDeletions,
} from './diff.js';
import { suggest } from './engine.js';
import { buildPrPack, lintMessage, planSplit, recentHistory } from './features.js';
import { installHook, uninstallHook } from './hook.js';
import { pingOllama } from './llm/ollama.js';
import { listRememberedRepos, resolveRepoCwd } from './repos.js';
import { undoLastCommit } from './undo.js';
import { collectWorktreeInfo } from './worktree.js';

const pkgPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json');
const { version } = JSON.parse(readFileSync(pkgPath, 'utf8')) as { version: string };

const program = new Command();

program
  .name('commitgenie')
  .description('Context-aware Conventional Commits from your staged git diff — works in any git repo.')
  .version(version)
  .option('-C, --cwd <path>', 'Git repository to use (any project). Also: COMMITGENIE_CWD');

function activeCwd(): string {
  const opts = program.opts<{ cwd?: string }>();
  return resolveRepoCwd(opts.cwd);
}

program
  .command('suggest')
  .description('Generate a Conventional Commit message from staged changes')
  .option('-p, --plain', 'Print only the commit message')
  .option('--llm <mode>', 'off | ollama')
  .option('--meta', 'Show classification signals')
  .action(async (opts: { plain?: boolean; llm?: string; meta?: boolean }) => {
    try {
      const cwd = activeCwd();
      const llm = opts.llm === 'ollama' ? 'ollama' : opts.llm === 'off' ? 'off' : undefined;
      const result = await suggest({ cwd, llm });
      const text = result.text;
      if (opts.plain) {
        process.stdout.write(text);
        return;
      }
      console.log('--- suggested commit ---');
      console.log(text.trimEnd());
      console.log('------------------------');
      console.error(
        `repo=${cwd}  source=${result.message.source}  type=${result.classification.type}  ` +
          `scope=${result.classification.scope ?? '—'}  ` +
          `confidence=${result.classification.confidence}  files=${result.summary.files.length}` +
          (result.ticket ? `  ticket=${result.ticket}` : ''),
      );
      if (result.risk.length) {
        console.error('\nrisk:');
        for (const r of result.risk) console.error(`  [${r.level}] ${r.message}`);
      }
      if (result.lint.length) {
        console.error('\nlint:');
        for (const i of result.lint) console.error(`  [${i.level}] ${i.message}`);
      }
      if (opts.meta) {
        console.error('\nclassification signals:');
        for (const reason of result.classification.reasons) console.error(`  ${reason}`);
        if (result.styleHint) console.error(`\nstyle: ${result.styleHint}`);
      }
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  });

program
  .command('commit')
  .description('Suggest a message and create a git commit')
  .option('--llm <mode>', 'off | ollama')
  .option('-y, --yes', 'Skip confirmation')
  .option('-e, --edit', 'Open the draft in the editor via git commit -e')
  .option('--force', 'Commit even if team lint has errors')
  .action(async (opts: { llm?: string; yes?: boolean; edit?: boolean; force?: boolean }) => {
    try {
      const cwd = activeCwd();
      const llm = opts.llm === 'ollama' ? 'ollama' : opts.llm === 'off' ? 'off' : undefined;
      const result = await suggest({ cwd, llm });
      const text = result.text;
      console.log('--- commit message ---');
      console.log(text.trimEnd());
      console.log('----------------------');

      const errors = result.lint.filter((i) => i.level === 'error');
      if (errors.length && !opts.force) {
        console.error('Team lint errors (use --force to override):');
        for (const i of errors) console.error(`  ${i.message}`);
        process.exitCode = 1;
        return;
      }

      if (!opts.yes && !opts.edit) {
        const ok = await confirm('Create commit with this message? [Y/n] ');
        if (!ok) return;
      }

      const root = ensureGitRepo(cwd);
      if (opts.edit) {
        const msgPath = join(root, '.git', 'COMMIT_EDITMSG_COMMITGENIE');
        writeFileSync(msgPath, text, 'utf8');
        const proc = spawnSync('git', ['commit', '-e', '-F', msgPath], {
          cwd: root,
          stdio: 'inherit',
        });
        process.exitCode = proc.status ?? 1;
        return;
      }

      const proc = spawnSync('git', ['commit', '-F', '-'], {
        cwd: root,
        input: text,
        encoding: 'utf8',
        stdio: ['pipe', 'inherit', 'inherit'],
      });
      process.exitCode = proc.status ?? 1;
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  });

program
  .command('install-hook')
  .description('Install prepare-commit-msg hook in the target repo')
  .option('--force', 'Replace an existing unmanaged hook')
  .action((opts: { force?: boolean }) => {
    try {
      const root = activeCwd();
      const path = installHook(root, Boolean(opts.force));
      console.log(`Installed ${path}`);
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  });

program
  .command('uninstall-hook')
  .description('Remove CommitGenie-managed prepare-commit-msg hook')
  .action(() => {
    try {
      const root = activeCwd();
      const removed = uninstallHook(root);
      console.log(removed ? 'Removed CommitGenie prepare-commit-msg hook' : 'No CommitGenie hook present');
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  });

program
  .command('status')
  .description('Show staged, unstaged, and untracked changes')
  .action(() => {
    try {
      const cwd = activeCwd();
      const settings = loadSettings(cwd);
      const ws = collectWorkspaceStatus(cwd, settings.excludeGlobs);
      console.log(`repo ${ws.root}`);
      console.log(`branch ${ws.branch}  ahead ${ws.ahead}  behind ${ws.behind}`);
      console.log(
        `dirty ${ws.dirtyCount}  staged ${ws.staged.length} (+${ws.stagedAdditions}/-${ws.stagedDeletions})  ` +
          `unstaged ${ws.unstaged.length}  untracked ${ws.untracked.length}`,
      );
      for (const e of ws.entries) {
        const flags = [
          e.staged ? 'staged' : null,
          e.unstaged ? 'unstaged' : null,
          e.untracked ? 'untracked' : null,
        ]
          .filter(Boolean)
          .join(',');
        console.log(`  ${e.xy} ${e.path}${e.fromPath ? ` (from ${e.fromPath})` : ''}  [${flags}]`);
      }
      if (!ws.entries.length) console.log('  (clean)');
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  });

program
  .command('repos')
  .description('List remembered repositories (for UI picker / multi-project)')
  .action(() => {
    const repos = listRememberedRepos();
    if (!repos.length) {
      console.log('No remembered repos yet. Run any command with -C <path> or from a git repo.');
      return;
    }
    for (const r of repos) {
      console.log(`${new Date(r.lastUsed).toISOString()}  ${r.root}`);
    }
  });

program
  .command('lint')
  .description('Lint a Conventional Commit message (stdin or staged suggestion)')
  .option('--llm <mode>', 'off | ollama')
  .action(async (opts: { llm?: string }) => {
    try {
      const cwd = activeCwd();
      let text = '';
      if (!process.stdin.isTTY) {
        text = await new Promise<string>((resolve) => {
          const chunks: Buffer[] = [];
          process.stdin.on('data', (c) => chunks.push(Buffer.from(c)));
          process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        });
      }
      if (!text.trim()) {
        const llm = opts.llm === 'ollama' ? 'ollama' : opts.llm === 'off' ? 'off' : undefined;
        text = (await suggest({ cwd, llm })).text;
      }
      const issues = lintMessage(text, loadSettings(cwd));
      console.log(text.trimEnd());
      console.log('--- lint ---');
      if (!issues.length) console.log('ok');
      for (const i of issues) {
        console.log(`[${i.level}] ${i.code}: ${i.message}`);
        if (i.level === 'error') process.exitCode = 1;
      }
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  });

program
  .command('check')
  .description('CI helper: lint a message or all commits in a git range')
  .option('--message <text>', 'Lint a single message / PR title')
  .option('--range <rev>', 'Lint subjects in range (e.g. origin/main..HEAD)')
  .action((opts: { message?: string; range?: string }) => {
    try {
      const cwd = activeCwd();
      const result = opts.range
        ? checkRange(opts.range, cwd)
        : checkMessage(opts.message ?? '', cwd);
      console.log(`checked=${result.checked} ok=${result.ok}`);
      for (const f of result.failures) {
        console.log(`FAIL  ${f.subject}`);
        for (const i of f.issues.filter((x) => x.level === 'error')) {
          console.log(`  - ${i.message}`);
        }
      }
      if (!result.ok) process.exitCode = 1;
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  });

program
  .command('split')
  .description('Suggest splitting staged files into multiple Conventional Commits')
  .action(() => {
    try {
      const cwd = activeCwd();
      const settings = loadSettings(cwd);
      const summary = collectStagedDiff(cwd, settings.excludeGlobs);
      if (!summary.files.length) throw new Error('No staged changes to split.');
      const groups = planSplit(summary, settings);
      console.log(`Suggested ${groups.length} commit(s):\n`);
      for (const g of groups) {
        console.log(`## ${g.suggestedSubject}`);
        console.log(`   ${g.rationale}`);
        for (const p of g.paths) console.log(`   - ${p}`);
        console.log('');
      }
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  });

program
  .command('history')
  .description('Show recent commit subjects (style reference)')
  .option('-n, --limit <n>', 'How many', '12')
  .action((opts: { limit?: string }) => {
    try {
      const entries = recentHistory(activeCwd(), Number(opts.limit || 12));
      for (const e of entries) console.log(`${e.hash}  ${e.subject}`);
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  });

program
  .command('changelog')
  .description('Generate Conventional Commits changelog since a tag / revision')
  .option('--since <rev>', 'Start revision (default: latest tag)')
  .option('--from-start', 'Ignore tags; use full history')
  .action((opts: { since?: string; fromStart?: boolean }) => {
    try {
      const cwd = activeCwd();
      const since = opts.fromStart ? null : opts.since ?? lastTag(cwd);
      const text = generateChangelog({ cwd, since });
      process.stdout.write(text);
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  });

program
  .command('pr-pack')
  .description('Print PR title + body from staged suggestion')
  .option('--llm <mode>', 'off | ollama')
  .action(async (opts: { llm?: string }) => {
    try {
      const cwd = activeCwd();
      const llm = opts.llm === 'ollama' ? 'ollama' : opts.llm === 'off' ? 'off' : undefined;
      const pack = buildPrPack((await suggest({ cwd, llm })).text);
      console.log(`TITLE: ${pack.title}`);
      console.log('--- BODY ---');
      console.log(pack.body);
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  });

program
  .command('undo')
  .description('Soft-reset the last local commit (keeps changes staged)')
  .option('--force', 'Allow even if not ahead of upstream')
  .option('-y, --yes', 'Skip confirmation')
  .action(async (opts: { force?: boolean; yes?: boolean }) => {
    try {
      const cwd = activeCwd();
      if (!opts.yes) {
        process.stdout.write('Soft-reset HEAD~1 (changes stay staged)? [y/N] ');
        const ok = await new Promise<boolean>((resolve) => {
          process.stdin.setEncoding('utf8');
          process.stdin.once('data', (data) => {
            const v = String(data).trim().toLowerCase();
            resolve(v === 'y' || v === 'yes');
          });
        });
        if (!ok) return;
      }
      const result = undoLastCommit({ cwd, force: Boolean(opts.force) });
      console.log(result.message);
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  });

program
  .command('ui')
  .description('Open the local CommitGenie dashboard for this (or -C) repo')
  .option('-p, --port <number>', 'Port', '4177')
  .option('--no-open', 'Do not open a browser tab')
  .action(async (opts: { port?: string; open?: boolean }) => {
    try {
      let cwd: string | undefined;
      try {
        cwd = activeCwd();
      } catch {
        cwd = undefined;
      }
      const { startServer } = await import('./serve.js');
      const port = Number(opts.port || 4177);
      const { url } = await startServer({ port, cwd });
      console.log(`CommitGenie UI  ${url}`);
      console.log(
        cwd
          ? `Active repo     ${cwd}`
          : 'Active repo     (none — paste an absolute git path in the UI navbar)',
      );
      console.log('Switch repos in the UI picker, or restart with -C /other/project');
      console.log('Stop with Ctrl+C');
      if (opts.open !== false) {
        const opener =
          process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'start' : 'xdg-open';
        spawnSync(opener, [url], { stdio: 'ignore', shell: process.platform === 'win32' });
      }
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  });

program
  .command('doctor')
  .description('Check git repo, worktree, staged changes, and optional Ollama')
  .action(async () => {
    const cwd = (() => {
      try {
        return activeCwd();
      } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        process.exitCode = 1;
        return null;
      }
    })();
    if (!cwd) return;
    const settings = loadSettings(cwd);
    console.log(`CommitGenie ${version}`);
    try {
      const root = ensureGitRepo(cwd);
      const wt = collectWorktreeInfo(root);
      console.log(`git repository          ok (${root})`);
      console.log(
        `worktree                ${wt.isLinkedWorktree ? 'linked' : 'primary'}  common=${wt.commonDir}`,
      );
      console.log(`gpg commit.gpgsign      ${wt.gpgSignEnabled ? 'enabled' : 'off'}`);
      console.log(`worktrees               ${wt.worktrees.length}`);
      const summary = collectStagedDiff(root, settings.excludeGlobs);
      console.log(
        `staged files            ${summary.files.length} (+${totalAdditions(summary)}/-${totalDeletions(summary)})`,
      );
      console.log(`llm setting             ${settings.llm}`);
      console.log(
        `team rules              scope=${settings.rules.requireScope} ticket=${settings.rules.requireTicket}`,
      );
      if (settings.llm === 'ollama') {
        const ping = await pingOllama(settings.ollamaHost, settings.ollamaModel);
        console.log(`ollama                  ${ping.ok ? ping.message : `FAIL — ${ping.message}`}`);
      } else {
        console.log('ollama                  skipped (llm=off)');
      }
      const hookPath = join(root, '.git', 'hooks', 'prepare-commit-msg');
      if (existsSync(hookPath) && readFileSync(hookPath, 'utf8').includes('commitgenie-managed')) {
        console.log(`prepare-commit-msg hook installed (${hookPath})`);
      } else {
        console.log('prepare-commit-msg hook not installed');
      }
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
  });

async function confirm(prompt: string): Promise<boolean> {
  process.stdout.write(prompt);
  return await new Promise((resolve) => {
    process.stdin.setEncoding('utf8');
    process.stdin.once('data', (data) => {
      const v = String(data).trim().toLowerCase();
      resolve(v === '' || v === 'y' || v === 'yes');
    });
  });
}

program.parseAsync(process.argv).catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});

export { program };
