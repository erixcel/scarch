import * as vscode from 'vscode';
import { execFile } from 'node:child_process';
import * as fsSync from 'node:fs';
import * as fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { promisify } from 'node:util';

import { DashboardWebviewMessage } from './core/dashboard-state';
import { buildDashboardHtml } from './services/dashboard-template.service';

const execFileAsync = promisify(execFile);
const localRequire = createRequire(__filename);

type ChangeKind = 'created' | 'changed' | 'deleted';

const builtInIgnorePatterns = [
  '.git/**',
  'node_modules/**',
  'out/**',
  'dist/**',
  'build/**',
  'coverage/**',
  '.angular/**',
  '.next/**',
  '.nuxt/**',
  '.svelte-kit/**',
  '.turbo/**',
  '.vite/**',
  '.cache/**',
  '**/.DS_Store'
];

interface TrackedChange {
  uri: vscode.Uri;
  kind: ChangeKind;
  firstSeenAt: number;
  lastSeenAt: number;
}

interface RuleFileContext {
  uri: vscode.Uri;
  path: string;
  absolutePath: string;
  kind: ChangeKind;
  content: string | undefined;
}

interface RuleContext {
  changedFiles: RuleFileContext[];
  workspaceRoot: string | undefined;
}

interface RuleFinding {
  rule: string;
  message: string;
  file?: string;
  line?: number;
}

type VisualEventKind = 'change' | 'flow' | 'review' | 'rule-pass' | 'rule-fail' | 'warning' | 'system';

interface VisualEvent {
  id: number;
  kind: VisualEventKind;
  time: string;
  title: string;
  detail?: string;
  items?: string[];
}

interface RuleFileSummary {
  name: string;
  type: string;
}

let output: vscode.OutputChannel;
let watcher: vscode.FileSystemWatcher | undefined;
let idleTimer: NodeJS.Timeout | undefined;
let isWatching = false;
let lastReviewedSignature = '';
let lastActivityAt: number | undefined;
let dashboardProvider: ScarchDashboardProvider | undefined;
const changes = new Map<string, TrackedChange>();
const visualEvents: VisualEvent[] = [];
let ruleFileSummaries: RuleFileSummary[] = [];
let cachedIgnorePatterns = builtInIgnorePatterns;
let visualEventId = 0;

export function activate(context: vscode.ExtensionContext) {
  output = vscode.window.createOutputChannel('Scarch');
  dashboardProvider = new ScarchDashboardProvider(context.extensionUri);
  context.subscriptions.push(output);
  refreshRuleFileSummaries();
  refreshIgnorePatterns();

  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider(ScarchDashboardProvider.viewType, dashboardProvider),
    vscode.lm.registerTool('scarch_reportChanges', new ScarchChangesTool()),
    vscode.commands.registerCommand('scarch.showChangedFiles', () => printTrackedChanges('Manual report')),
    vscode.commands.registerCommand('scarch.clearChangedFiles', clearTrackedChanges),
    vscode.commands.registerCommand('scarch.printGitModifiedFiles', printGitModifiedFiles),
    vscode.commands.registerCommand('scarch.runAutomaticReview', () => runAutomaticReview('Manual automatic-review command')),
    vscode.commands.registerCommand('scarch.startWatching', () => startWatching(context)),
    vscode.commands.registerCommand('scarch.stopWatching', stopWatching)
  );

  const enabled = vscode.workspace
    .getConfiguration('scarch')
    .get<boolean>('enabled', true);

  if (enabled) {
    startWatching(context);
  } else {
    log('Scarch activated but disabled by scarch.enabled.');
  }

  refreshDashboard();
  log('Scarch activated.');
}

export function deactivate() {
  stopWatching();
  output?.dispose();
}

function startWatching(context: vscode.ExtensionContext) {
  if (isWatching) {
    log('Scarch is already watching.');
    return;
  }

  watcher = vscode.workspace.createFileSystemWatcher('**/*', false, false, false);
  context.subscriptions.push(watcher);

  watcher.onDidCreate((uri) => trackChange(uri, 'created'), undefined, context.subscriptions);
  watcher.onDidChange((uri) => trackChange(uri, 'changed'), undefined, context.subscriptions);
  watcher.onDidDelete((uri) => trackChange(uri, 'deleted'), undefined, context.subscriptions);

  isWatching = true;
  log('Started watching workspace file changes.');
  addVisualEvent('system', 'Watcher started', 'Scarch is tracking workspace file changes.');
  refreshDashboard();
}

function stopWatching() {
  if (idleTimer) {
    clearTimeout(idleTimer);
    idleTimer = undefined;
  }

  watcher?.dispose();
  watcher = undefined;
  isWatching = false;
  log('Stopped watching workspace file changes.');
  addVisualEvent('system', 'Watcher stopped', 'Scarch is paused.');
  refreshDashboard();
}

function trackChange(uri: vscode.Uri, kind: ChangeKind) {
  if (shouldIgnore(uri)) {
    return;
  }

  const key = uri.toString();
  const now = Date.now();
  const existing = changes.get(key);
  lastActivityAt = now;

  changes.set(key, {
    uri,
    kind,
    firstSeenAt: existing?.firstSeenAt ?? now,
    lastSeenAt: now
  });

  addVisualEvent('change', `${kind} ${getWorkspaceRelativePath(uri)}`);
  scheduleIdleReport();
  refreshDashboard();
}

function scheduleIdleReport() {
  if (idleTimer) {
    clearTimeout(idleTimer);
  }

  const idleMilliseconds = vscode.workspace
    .getConfiguration('scarch')
    .get<number>('idleMilliseconds', 5000);

  idleTimer = setTimeout(async () => {
    printTrackedChanges('Quiet period detected. Possible agent flow finished.');
    await runAutomaticReview('Quiet period detected after file changes');
  }, idleMilliseconds);
}

function printTrackedChanges(reason: string) {
  const trackedChanges = [...changes.values()].sort((a, b) =>
    getWorkspaceRelativePath(a.uri).localeCompare(getWorkspaceRelativePath(b.uri))
  );

  log('');
  log(`[${new Date().toISOString()}] ${reason}`);
  addVisualEvent(
    'flow',
    reason,
    trackedChanges.length === 0 ? 'No tracked files in this batch.' : `${trackedChanges.length} tracked file${trackedChanges.length === 1 ? '' : 's'}.`,
    trackedChanges.map((change) => `${change.kind} ${getWorkspaceRelativePath(change.uri)}`)
  );

  if (trackedChanges.length === 0) {
    log('No tracked file changes yet.');
  } else {
    for (const change of trackedChanges) {
      log(`- ${change.kind.padEnd(7)} ${getWorkspaceRelativePath(change.uri)}`);
    }
  }

  const showOutput = vscode.workspace
    .getConfiguration('scarch')
    .get<boolean>('showOutputOnAgentIdle', true);

  if (showOutput) {
    output.show(true);
  }

  refreshDashboard();
}

function clearTrackedChanges() {
  changes.clear();
  lastReviewedSignature = '';
  log('Cleared tracked file changes.');
  addVisualEvent('system', 'Tracked changes cleared');
  refreshDashboard();
}

async function printGitModifiedFiles() {
  const folders = vscode.workspace.workspaceFolders;
  if (!folders?.length) {
    log('No workspace folder is open.');
    return;
  }

  for (const folder of folders) {
    const cwd = folder.uri.fsPath;
    log('');
    log(`[${new Date().toISOString()}] Git modified files in ${cwd}`);

    try {
      const { stdout } = await execFileAsync('git', ['status', '--porcelain=v1'], { cwd });
      const lines = stdout.trim().split(/\r?\n/).filter(Boolean);

      if (lines.length === 0) {
        log('No Git changes found.');
        continue;
      }

      for (const line of lines) {
        log(`- ${line}`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      log(`Could not read Git status: ${message}`);
    }
  }

  output.show(true);
}

async function runAutomaticReview(reason: string) {
  const trackedChanges = getSortedTrackedChanges();
  if (trackedChanges.length === 0) {
    log('Automatic review skipped: no tracked file changes.');
    refreshDashboard();
    return;
  }

  const config = vscode.workspace.getConfiguration('scarch');
  const autoReviewEnabled = config.get<boolean>('autoReview.enabled', true);
  if (!autoReviewEnabled) {
    log('Automatic review skipped: scarch.autoReview.enabled is false.');
    refreshDashboard();
    return;
  }

  const signature = trackedChanges
    .map((change) => `${change.kind}:${change.uri.toString()}:${change.lastSeenAt}`)
    .join('|');

  if (signature === lastReviewedSignature) {
    log('Automatic review skipped: this change batch was already reviewed.');
    refreshDashboard();
    return;
  }

  lastReviewedSignature = signature;

  log('');
  log(`[${new Date().toISOString()}] Running automatic review: ${reason}`);
  addVisualEvent('review', 'Automatic review started', reason);

  const ruleFindings = await runRuleChecks(trackedChanges);
  if (ruleFindings.length > 0) {
    await sendRuleFindingsToAntigravityAgent(ruleFindings);
    refreshDashboard();
    return;
  }

  const antigravitySent = await sendReviewToAntigravityAgent(trackedChanges);
  refreshDashboard();
  if (antigravitySent) {
    return;
  }

  const command = config.get<string>('autoReview.command', '').trim();
  if (command) {
    await vscode.commands.executeCommand(command);
    log(`Automatic review command executed: ${command}`);
    refreshDashboard();
    return;
  }

  log('Automatic review could not be sent: Antigravity agent API is unavailable and no fallback command is configured.');
  refreshDashboard();
}

async function sendReviewToAntigravityAgent(trackedChanges: TrackedChange[]) {
  const antigravity = (vscode as unknown as {
    antigravityExtensibility?: {
      sendToAgentPanel(options: {
        message?: string;
        files?: Array<{ uri: vscode.Uri; startLine?: number; endLine?: number }>;
        autoSend?: boolean;
      }): Thenable<void>;
    };
  }).antigravityExtensibility;

  if (!antigravity?.sendToAgentPanel) {
    return false;
  }

  const config = vscode.workspace.getConfiguration('scarch');
  const prompt = config.get<string>('autoReview.prompt', '');
  const autoSend = config.get<boolean>('autoReview.autoSend', true);
  const files = trackedChanges
    .filter((change) => change.kind !== 'deleted')
    .map((change) => ({ uri: change.uri }));

  const changeList = trackedChanges
    .map((change) => `- ${change.kind} ${getWorkspaceRelativePath(change.uri)}`)
    .join('\n');

  await antigravity.sendToAgentPanel({
    message: `${prompt}\n\nArchivos detectados por Scarch:\n${changeList}`,
    files,
    autoSend
  });

  log(`Automatic review sent to Antigravity agent panel (${autoSend ? 'auto-send' : 'draft only'}).`);
  addVisualEvent('review', 'Review sent to agent', autoSend ? 'Auto-sent to Antigravity.' : 'Placed in the agent panel.');
  return true;
}

async function runRuleChecks(trackedChanges: TrackedChange[]) {
  const rulesFolder = getRulesFolder();
  if (!rulesFolder) {
    return [];
  }

  const ruleFiles = await getRuleFiles(rulesFolder);
  updateRuleFileSummaries(ruleFiles);
  if (ruleFiles.length === 0) {
    log(`No JavaScript rule files found in ${rulesFolder}.`);
    return [];
  }

  const context = await createRuleContext(trackedChanges);
  const findings: RuleFinding[] = [];

  for (const ruleFile of ruleFiles) {
    const ruleName = path.basename(ruleFile);
    try {
      const rule = loadRule(ruleFile);
      const result = await rule(context);
      findings.push(...normalizeRuleResult(ruleName, result));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      findings.push({
        rule: ruleName,
        message: `Rule execution failed: ${message}`
      });
    }
  }

  if (findings.length === 0) {
    log(`Rules passed (${ruleFiles.length} rule file${ruleFiles.length === 1 ? '' : 's'}).`);
    addVisualEvent(
      'rule-pass',
      'Rules passed',
      `${ruleFiles.length} rule file${ruleFiles.length === 1 ? '' : 's'} executed.`
    );
  } else {
    log(`Rules found ${findings.length} issue${findings.length === 1 ? '' : 's'}.`);
    for (const finding of findings) {
      log(`- [${finding.rule}] ${formatFinding(finding)}`);
    }
    addVisualEvent(
      'rule-fail',
      'Rules failed',
      `${findings.length} issue${findings.length === 1 ? '' : 's'} found.`,
      findings.map((finding) => `[${finding.rule}] ${formatFinding(finding)}`)
    );
    vscode.window.showErrorMessage(`Scarch found ${findings.length} rule issue${findings.length === 1 ? '' : 's'}.`);
  }

  return findings;
}

async function sendRuleFindingsToAntigravityAgent(findings: RuleFinding[]) {
  const antigravity = getAntigravityAgentApi();
  if (!antigravity) {
    log('Rule findings could not be sent: Antigravity agent API is unavailable.');
    addVisualEvent('warning', 'Could not send rule findings', 'Antigravity agent API is unavailable.');
    output.show(true);
    return false;
  }

  const message = [
    'Scarch detecto errores de reglas en los archivos modificados.',
    '',
    'Corrige estos hallazgos:',
    ...findings.map((finding) => `- [${finding.rule}] ${formatFinding(finding)}`)
  ].join('\n');

  await antigravity.sendToAgentPanel({
    message,
    autoSend: true
  });

  log('Rule findings sent to Antigravity agent panel (auto-send).');
  addVisualEvent('review', 'Rule findings sent to agent', 'Auto-sent to Antigravity.');
  return true;
}

function getAntigravityAgentApi() {
  return (vscode as unknown as {
    antigravityExtensibility?: {
      sendToAgentPanel(options: {
        message?: string;
        files?: Array<{ uri: vscode.Uri; startLine?: number; endLine?: number }>;
        autoSend?: boolean;
      }): Thenable<void>;
    };
  }).antigravityExtensibility;
}

async function getRuleFiles(rulesFolder: string) {
  try {
    const entries = await fs.readdir(rulesFolder, { withFileTypes: true });
    return entries
      .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
      .map((entry) => path.join(rulesFolder, entry.name))
      .sort((a, b) => a.localeCompare(b));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log(`Could not read rules folder ${rulesFolder}: ${message}`);
    return [];
  }
}

function updateRuleFileSummaries(ruleFiles: string[]) {
  ruleFileSummaries = ruleFiles.map((ruleFile) => ({
    name: path.basename(ruleFile),
    type: path.extname(ruleFile).replace('.', '').toUpperCase() || 'FILE'
  }));
}

async function refreshRuleFileSummaries() {
  const rulesFolder = getRulesFolder();
  if (!rulesFolder) {
    ruleFileSummaries = [];
    return;
  }

  updateRuleFileSummaries(await getRuleFiles(rulesFolder));
}

async function createRuleContext(trackedChanges: TrackedChange[]): Promise<RuleContext> {
  const changedFiles: RuleFileContext[] = [];

  for (const change of trackedChanges) {
    let content: string | undefined;
    if (change.kind !== 'deleted') {
      try {
        content = await fs.readFile(change.uri.fsPath, 'utf8');
      } catch {
        content = undefined;
      }
    }

    changedFiles.push({
      uri: change.uri,
      path: getWorkspaceRelativePath(change.uri),
      absolutePath: change.uri.fsPath,
      kind: change.kind,
      content
    });
  }

  return {
    changedFiles,
    workspaceRoot: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath
  };
}

function loadRule(ruleFile: string) {
  const resolved = localRequire.resolve(ruleFile);
  delete localRequire.cache[resolved];
  const loaded = localRequire(resolved);
  const rule = typeof loaded === 'function' ? loaded : loaded?.check;

  if (typeof rule !== 'function') {
    throw new Error('Rule must export a function or { check }');
  }

  return rule as (context: RuleContext) => unknown | Promise<unknown>;
}

function normalizeRuleResult(rule: string, result: unknown): RuleFinding[] {
  if (!result) {
    return [];
  }

  const values = Array.isArray(result) ? result : [result];
  return values.flatMap((value) => normalizeSingleRuleFinding(rule, value));
}

function normalizeSingleRuleFinding(rule: string, value: unknown): RuleFinding[] {
  if (!value) {
    return [];
  }

  if (typeof value === 'string') {
    return [{ rule, message: value }];
  }

  if (typeof value === 'object') {
    const candidate = value as { message?: unknown; file?: unknown; path?: unknown; line?: unknown };
    const message = typeof candidate.message === 'string' ? candidate.message : JSON.stringify(candidate);
    const file = typeof candidate.file === 'string'
      ? candidate.file
      : typeof candidate.path === 'string'
        ? candidate.path
        : undefined;
    const line = typeof candidate.line === 'number' ? candidate.line : undefined;
    return [{ rule, message, file, line }];
  }

  return [{ rule, message: String(value) }];
}

function formatFinding(finding: RuleFinding) {
  const location = [
    finding.file,
    finding.line !== undefined ? `line ${finding.line}` : undefined
  ].filter(Boolean).join(':');

  return location ? `${location} - ${finding.message}` : finding.message;
}

function shouldIgnore(uri: vscode.Uri) {
  if (uri.scheme !== 'file') {
    return true;
  }

  const relativePath = getWorkspaceRelativePath(uri);
  const normalizedRelativePath = normalizePath(relativePath);
  const absolutePath = normalizePath(uri.fsPath);
  const ignorePatterns = getIgnorePatterns();

  return ignorePatterns.some((pattern) =>
    matchesIgnorePattern(normalizedRelativePath, normalizePath(pattern)) ||
    matchesIgnorePattern(absolutePath, normalizePath(pattern))
  );
}

function getWorkspaceRelativePath(uri: vscode.Uri) {
  return vscode.workspace.asRelativePath(uri, false);
}

function getSortedTrackedChanges() {
  return [...changes.values()].sort((a, b) =>
    getWorkspaceRelativePath(a.uri).localeCompare(getWorkspaceRelativePath(b.uri))
  );
}

function getIgnorePatterns() {
  return cachedIgnorePatterns;
}

function refreshIgnorePatterns() {
  const configuredPatterns = vscode.workspace
    .getConfiguration('scarch')
    .get<string[]>('ignore', builtInIgnorePatterns)
    .map((pattern) => pattern.trim())
    .filter(Boolean);

  cachedIgnorePatterns = [
    ...configuredPatterns,
    ...readIgnoreFilePatterns(getIgnoreFile())
  ];
}

function readIgnoreFilePatterns(ignoreFile: string) {
  if (!ignoreFile) {
    return [];
  }

  try {
    return fsSync
      .readFileSync(ignoreFile, 'utf8')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log(`Could not read ignore file ${ignoreFile}: ${message}`);
    return [];
  }
}

function matchesIgnorePattern(filePath: string, pattern: string) {
  if (!pattern) {
    return false;
  }

  const normalizedPattern = pattern.replace(/^\/+/, '');
  const normalizedFilePath = filePath.replace(/^\/+/, '');

  if (normalizedPattern.endsWith('/**')) {
    const folder = normalizedPattern.slice(0, -3);
    return normalizedFilePath === folder || normalizedFilePath.startsWith(`${folder}/`);
  }

  if (normalizedPattern.startsWith('**/')) {
    const suffix = normalizedPattern.slice(3);
    return normalizedFilePath === suffix || normalizedFilePath.endsWith(`/${suffix}`);
  }

  if (normalizedPattern.includes('*')) {
    return globLikeToRegExp(normalizedPattern).test(normalizedFilePath);
  }

  return normalizedFilePath === normalizedPattern || normalizedFilePath.startsWith(`${normalizedPattern}/`);
}

function globLikeToRegExp(pattern: string) {
  const escaped = pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '::DOUBLE_STAR::')
    .replace(/\*/g, '[^/]*')
    .replace(/::DOUBLE_STAR::/g, '.*');

  return new RegExp(`^${escaped}$`);
}

function normalizePath(value: string) {
  return value.split(path.sep).join('/');
}

function log(message: string) {
  output.appendLine(message);
  console.log(`[scarch] ${message}`);
}

function addVisualEvent(kind: VisualEventKind, title: string, detail?: string, items?: string[]) {
  visualEvents.unshift({
    id: ++visualEventId,
    kind,
    time: new Date().toLocaleTimeString(),
    title,
    detail,
    items
  });

  if (visualEvents.length > 80) {
    visualEvents.length = 80;
  }

  refreshDashboard();
}

function refreshDashboard() {
  dashboardProvider?.refresh();
}

function getDashboardState() {
  const trackedChanges = getSortedTrackedChanges().map((change) => ({
    kind: change.kind,
    path: getWorkspaceRelativePath(change.uri),
    firstSeenAt: new Date(change.firstSeenAt).toLocaleTimeString(),
    lastSeenAt: new Date(change.lastSeenAt).toLocaleTimeString()
  }));

  return {
    isWatching,
    lastActivityAt: lastActivityAt ? new Date(lastActivityAt).toLocaleTimeString() : undefined,
    changedCount: trackedChanges.length,
    autoReviewEnabled: vscode.workspace
      .getConfiguration('scarch')
      .get<boolean>('autoReview.enabled', true),
    idleMilliseconds: vscode.workspace
      .getConfiguration('scarch')
      .get<number>('idleMilliseconds', 5000),
    changes: trackedChanges,
    ignorePatterns: getIgnorePatterns(),
    ignoreFile: getIgnoreFile(),
    rulesFolder: getRulesFolder(),
    ruleFiles: ruleFileSummaries,
    events: visualEvents
  };
}

class ScarchDashboardProvider implements vscode.WebviewViewProvider {
  static readonly viewType = 'scarch.dashboard';

  private view: vscode.WebviewView | undefined;

  constructor(private readonly extensionUri: vscode.Uri) {}

  async resolveWebviewView(webviewView: vscode.WebviewView) {
    this.view = webviewView;

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: [this.extensionUri]
    };

    webviewView.webview.html = this.getHtml(webviewView.webview);
    webviewView.webview.onDidReceiveMessage(async (message: DashboardWebviewMessage) => {
      switch (message.command) {
        case 'runReview':
          await runAutomaticReview('Dashboard action');
          break;
        case 'clear':
          clearTrackedChanges();
          break;
        case 'showChanges':
          printTrackedChanges('Dashboard report');
          break;
        case 'printGit':
          await printGitModifiedFiles();
          break;
        case 'startWatching':
          vscode.commands.executeCommand('scarch.startWatching');
          break;
        case 'stopWatching':
          vscode.commands.executeCommand('scarch.stopWatching');
          break;
        case 'setEnabled':
          await vscode.workspace
            .getConfiguration('scarch')
            .update('enabled', message.value === true, vscode.ConfigurationTarget.Workspace);
          if (message.value === true) {
            await vscode.commands.executeCommand('scarch.startWatching');
          } else {
            await vscode.commands.executeCommand('scarch.stopWatching');
          }
          break;
        case 'selectIgnoreFile':
          await selectIgnoreFile();
          break;
        case 'selectRulesFolder':
          await selectRulesFolder();
          break;
        case 'openSettings':
          vscode.commands.executeCommand('workbench.action.openSettings', 'scarch');
          break;
      }
    });

    await refreshRuleFileSummaries();
    this.refresh();
  }

  refresh() {
    this.view?.webview.postMessage({
      type: 'state',
      state: getDashboardState()
    });
  }

  private getHtml(webview: vscode.Webview) {
    return buildDashboardHtml(webview);
  }
}

function getRulesFolder() {
  return vscode.workspace
    .getConfiguration('scarch')
    .get<string>('rulesFolder', '')
    .trim();
}

function getIgnoreFile() {
  return vscode.workspace
    .getConfiguration('scarch')
    .get<string>('ignoreFile', '')
    .trim();
}

async function selectIgnoreFile() {
  const selected = await vscode.window.showOpenDialog({
    canSelectFiles: true,
    canSelectFolders: false,
    canSelectMany: false,
    openLabel: 'Use Ignore File',
    title: 'Select Scarch ignore file'
  });

  const file = selected?.[0]?.fsPath;
  if (!file) {
    return;
  }

  await vscode.workspace
    .getConfiguration('scarch')
    .update('ignoreFile', file, vscode.ConfigurationTarget.Workspace);

  refreshIgnorePatterns();
  log(`Ignore file set to ${file}.`);
  refreshDashboard();
}

async function selectRulesFolder() {
  const selected = await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: 'Use Rules Folder',
    title: 'Select Scarch rules folder'
  });

  const folder = selected?.[0]?.fsPath;
  if (!folder) {
    return;
  }

  await vscode.workspace
    .getConfiguration('scarch')
    .update('rulesFolder', folder, vscode.ConfigurationTarget.Workspace);

  await refreshRuleFileSummaries();
  log(`Rules folder set to ${folder}.`);
  refreshDashboard();
}


class ScarchChangesTool implements vscode.LanguageModelTool<object> {
  prepareInvocation(): vscode.ProviderResult<vscode.PreparedToolInvocation> {
    return {
      invocationMessage: 'Reading Scarch tracked changes'
    };
  }

  invoke(): vscode.ProviderResult<vscode.LanguageModelToolResult> {
    const trackedChanges = [...changes.values()].map((change) => ({
      kind: change.kind,
      path: getWorkspaceRelativePath(change.uri),
      firstSeenAt: new Date(change.firstSeenAt).toISOString(),
      lastSeenAt: new Date(change.lastSeenAt).toISOString()
    }));

    const payload = {
      generatedAt: new Date().toISOString(),
      count: trackedChanges.length,
      changes: trackedChanges
    };

    return new vscode.LanguageModelToolResult([
      new vscode.LanguageModelTextPart(JSON.stringify(payload, null, 2))
    ]);
  }
}
