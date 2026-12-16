import * as fs from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { MarkdownLiveServer } from './server';
import type { TocOptions } from './template';
import type { ScanOptions } from './tree';

type ServerState = 'stopped' | 'starting' | 'started' | 'stopping';

let liveServer: MarkdownLiveServer | undefined;
let liveRootPath: string | undefined;
let livePort: number | undefined;
let serverState: ServerState = 'stopped';
let statusBarItem: vscode.StatusBarItem;
let fileWatcher: vscode.FileSystemWatcher | undefined;
let debounceTimer: ReturnType<typeof setTimeout> | undefined;
let watcherDisposables: vscode.Disposable[] = [];

export function activate(context: vscode.ExtensionContext): void {
  statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusBarItem.command = 'md-live-server.toggle';
  context.subscriptions.push(statusBarItem);

  context.subscriptions.push(
    vscode.commands.registerCommand('md-live-server.start', startServer),
    vscode.commands.registerCommand('md-live-server.stop', stopServer),
    vscode.commands.registerCommand('md-live-server.toggle', toggleServer),
    vscode.window.onDidChangeActiveTextEditor(updateStatusBar),
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (liveRootPath && isInsideRoot(event.document.uri.fsPath, liveRootPath) && event.document.languageId === 'markdown') {
        liveServer?.broadcastChange(event.document.uri.fsPath, event.document.getText());
      }
    }),
    vscode.workspace.onDidSaveTextDocument((document) => {
      if (liveRootPath && isInsideRoot(document.uri.fsPath, liveRootPath)) {
        liveServer?.broadcastChange(document.uri.fsPath);
      }
    })
  );

  updateStatusBar();
}

export async function deactivate(): Promise<void> {
  await stopServer();
}

async function toggleServer(): Promise<void> {
  if (serverState === 'starting' || serverState === 'stopping') {
    return;
  }

  if (liveServer) {
    await stopServer();
    return;
  }

  await startServer();
}

async function startServer(resource?: vscode.Uri): Promise<void> {
  if (serverState === 'starting' || serverState === 'stopping') {
    return;
  }

  const entryPath = getEntryPath(resource);
  if (!entryPath) {
    vscode.window.showWarningMessage('Open a file or folder first.');
    return;
  }

  const rootPath = getRootPath(entryPath);

  if (liveServer && liveRootPath && isInsideRoot(entryPath, liveRootPath)) {
    liveServer.setEntryPath(entryPath);
    updateStatusBar();
    try {
      await vscode.env.openExternal(vscode.Uri.parse(liveServer.entryUrl()));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      vscode.window.showWarningMessage(`Could not open browser: ${message}`);
    }
    return;
  }

  if (liveServer) {
    await stopServer();
  }

  liveRootPath = rootPath;
  const siteMenuOptions = getSiteMenuOptions();
  liveServer = new MarkdownLiveServer({ rootPath, entryPath, siteMenu: siteMenuOptions, toc: getTocOptions(), port: getPreferredPort() });
  serverState = 'starting';
  updateStatusBar();

  try {
    livePort = await liveServer.start();
    serverState = 'started';
    updateStatusBar();

    fileWatcher = vscode.workspace.createFileSystemWatcher('**/*');
    watcherDisposables = [
      fileWatcher.onDidCreate((uri) => {
        if (liveRootPath && isInsideRoot(uri.fsPath, liveRootPath)) {
          debouncedRebuildTree();
        }
      }),
      fileWatcher.onDidDelete((uri) => {
        if (liveRootPath && isInsideRoot(uri.fsPath, liveRootPath)) {
          debouncedRebuildTree();
        }
      }),
      fileWatcher.onDidChange((uri) => {
        if (liveRootPath && isInsideRoot(uri.fsPath, liveRootPath)) {
          debouncedRebuildTree();
        }
      }),
    ];
  } catch (error) {
    await liveServer?.stop();
    liveServer = undefined;
    liveRootPath = undefined;
    livePort = undefined;
    serverState = 'stopped';
    updateStatusBar();
    const message = error instanceof Error ? error.message : String(error);
    vscode.window.showErrorMessage(`Markdown Live Server failed: ${message}`);
    return;
  }

  try {
    await vscode.env.openExternal(vscode.Uri.parse(liveServer.entryUrl()));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    vscode.window.showWarningMessage(`Could not open browser: ${message}`);
  }
}

async function stopServer(): Promise<void> {
  if (serverState === 'starting' || serverState === 'stopping') {
    return;
  }

  if (!liveServer) {
    serverState = 'stopped';
    updateStatusBar();
    return;
  }

  serverState = 'stopping';
  updateStatusBar();

  if (debounceTimer) {
    clearTimeout(debounceTimer);
    debounceTimer = undefined;
  }
  watcherDisposables.forEach(d => d.dispose());
  watcherDisposables = [];
  if (fileWatcher) {
    fileWatcher.dispose();
    fileWatcher = undefined;
  }

  await liveServer.stop();

  liveServer = undefined;
  liveRootPath = undefined;
  livePort = undefined;
  serverState = 'stopped';
  updateStatusBar();
}

function getPreferredPort(): number {
  const port = vscode.workspace.getConfiguration('mdLiveServer').get('port', 4400);
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : 4400;
}

function getSiteMenuOptions(): ScanOptions | undefined {
  const config = vscode.workspace.getConfiguration('mdLiveServer.siteMenu');
  const enabled = config.get('enabled', true);
  if (!enabled) {
    return undefined;
  }
  const include = config.get('include', ['*']);
  const exclude = config.get('exclude', ['.*', 'node_modules']);
  return {
    include: Array.isArray(include) ? include.filter((item): item is string => typeof item === 'string') : ['*'],
    exclude: Array.isArray(exclude) ? exclude.filter((item): item is string => typeof item === 'string') : ['.*', 'node_modules'],
  };
}

function getTocOptions(): TocOptions {
  const config = vscode.workspace.getConfiguration('mdLiveServer.toc');
  const enabled = config.get<boolean>('enabled', true);
  const levels = config.get<number>('levels', 6);
  const clamped = Number.isFinite(levels) ? Math.min(6, Math.max(1, Math.floor(levels))) : 6;
  return { enabled: enabled !== false, levels: clamped };
}

function debouncedRebuildTree() {
  if (debounceTimer) {
    clearTimeout(debounceTimer);
  }
  debounceTimer = setTimeout(() => {
    if (liveServer && liveRootPath) {
      liveServer.rebuildSiteTree();
      liveServer.broadcastTreeUpdate();
    }
  }, 300);
}

function isSupportedFile(filePath: string): boolean {
  const ext = path.extname(filePath).toLowerCase();
  return ext === '.md' || ext === '.html';
}

function getEntryPath(resource?: vscode.Uri): string | undefined {
  if (resource?.scheme === 'file') {
    if (isSupportedFile(resource.fsPath)) {
      return resource.fsPath;
    }
    try {
      const stat = fs.statSync(resource.fsPath);
      if (stat.isDirectory()) {
        return resource.fsPath;
      }
    } catch {
      // fall through to parent directory
    }
    return path.dirname(resource.fsPath);
  }

  const activeDocument = vscode.window.activeTextEditor?.document;
  if (activeDocument?.uri.scheme === 'file') {
    if (isSupportedFile(activeDocument.uri.fsPath)) {
      return activeDocument.uri.fsPath;
    }
    return path.dirname(activeDocument.uri.fsPath);
  }

  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
}

function getRootPath(entryPath: string): string {
  const workspaceFolder = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(entryPath));
  if (workspaceFolder) {
    return workspaceFolder.uri.fsPath;
  }

  const stat = fs.statSync(entryPath);
  if (stat.isDirectory()) {
    return entryPath;
  }
  return path.dirname(entryPath);
}

function isInsideRoot(filePath: string, rootPath: string): boolean {
  const relativePath = path.relative(rootPath, filePath);
  return relativePath === '' || (!relativePath.startsWith('..') && !path.isAbsolute(relativePath));
}

function updateStatusBar(): void {
  if (serverState === 'starting') {
    statusBarItem.text = '$(sync~spin) Starting MD Live Server';
    statusBarItem.tooltip = 'Markdown Live Server is starting';
    statusBarItem.show();
    return;
  }

  if (serverState === 'stopping') {
    statusBarItem.text = '$(sync~spin) Stopping MD Live Server';
    statusBarItem.tooltip = 'Markdown Live Server is stopping';
    statusBarItem.show();
    return;
  }

  if (liveServer) {
    statusBarItem.text = `$(circle-slash) Port: ${livePort ?? liveServer.currentPort()}`;
    const lanUrl = liveServer.lanUrl();
    statusBarItem.tooltip = lanUrl
      ? `Local: ${liveServer.entryUrl()}\nLAN: ${lanUrl}\nClick to stop`
      : 'Stop Markdown Live Server';
    statusBarItem.show();
    return;
  }

  statusBarItem.text = '$(broadcast) Start MD Live Server';
  statusBarItem.tooltip = 'Start Markdown Live Server';
  statusBarItem.show();
}
