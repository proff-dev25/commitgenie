const vscode = require('vscode');
const path = require('path');
const { spawn } = require('child_process');

function workspaceRoot() {
  const folder = vscode.workspace.workspaceFolders?.[0];
  if (!folder) throw new Error('Open a folder workspace first.');
  return folder.uri.fsPath;
}

function cliInvocation() {
  const configured = vscode.workspace.getConfiguration('commitgenie').get('cliPath') || 'commitgenie';
  if (configured.endsWith('.js')) {
    return { cmd: process.execPath, argsPrefix: [configured] };
  }
  return { cmd: configured, argsPrefix: [] };
}

function run(args) {
  const cwd = workspaceRoot();
  const { cmd, argsPrefix } = cliInvocation();
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, [...argsPrefix, '-C', cwd, ...args], {
      cwd,
      env: process.env,
    });
    let out = '';
    let err = '';
    child.stdout.on('data', (d) => {
      out += d.toString();
    });
    child.stderr.on('data', (d) => {
      err += d.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) resolve(out);
      else reject(new Error(err || out || `exit ${code}`));
    });
  });
}

async function suggest() {
  try {
    const text = await run(['suggest', '--plain']);
    const doc = await vscode.workspace.openTextDocument({
      content: text,
      language: 'git-commit',
    });
    await vscode.window.showTextDocument(doc, { preview: true });
    await vscode.env.clipboard.writeText(text);
    vscode.window.showInformationMessage('CommitGenie: message copied to clipboard.');
  } catch (err) {
    vscode.window.showErrorMessage(`CommitGenie: ${err.message || err}`);
  }
}

async function openUi() {
  const term = vscode.window.createTerminal({
    name: 'CommitGenie UI',
    cwd: workspaceRoot(),
  });
  const { cmd, argsPrefix } = cliInvocation();
  const line =
    cmd === process.execPath
      ? `${JSON.stringify(cmd)} ${argsPrefix.map(JSON.stringify).join(' ')} ui -C ${JSON.stringify(workspaceRoot())}`
      : `${cmd} ui -C ${JSON.stringify(workspaceRoot())}`;
  term.show();
  term.sendText(line);
}

async function lint() {
  try {
    const text = await run(['lint']);
    vscode.window.showInformationMessage(text.split('\n').slice(-5).join(' | '));
  } catch (err) {
    vscode.window.showErrorMessage(`CommitGenie lint: ${err.message || err}`);
  }
}

function activate(context) {
  context.subscriptions.push(
    vscode.commands.registerCommand('commitgenie.suggest', suggest),
    vscode.commands.registerCommand('commitgenie.ui', openUi),
    vscode.commands.registerCommand('commitgenie.lint', lint),
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
