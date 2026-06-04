import * as vscode from 'vscode';

import { getNonce } from '../functions/get-nonce';
import { sectionChangesHtml, sectionChangesScript, sectionChangesStyles } from '../modules/section-changes/section-changes';
import { sectionConsoleHtml, sectionConsoleScript, sectionConsoleStyles } from '../modules/section-console/section-console';
import { sectionEnabledHtml, sectionEnabledScript, sectionEnabledStyles } from '../modules/section-enabled/section-enabled';
import { sectionIgnoredHtml, sectionIgnoredScript, sectionIgnoredStyles } from '../modules/section-ignored/section-ignored';
import { sectionRulesHtml, sectionRulesScript, sectionRulesStyles } from '../modules/section-rules/section-rules';

export function buildDashboardHtml(webview: vscode.Webview) {
  const nonce = getNonce();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${webview.cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Scarch</title>
  <style>
    ${baseStyles}
    ${sectionEnabledStyles}
    ${sectionRulesStyles}
    ${sectionIgnoredStyles}
    ${sectionChangesStyles}
    ${sectionConsoleStyles}
  </style>
</head>
<body>
  <div class="header">
    <div class="title">Scarch</div>
    <span class="badge" id="watching">Loading</span>
  </div>

  ${sectionEnabledHtml}
  ${sectionRulesHtml}
  ${sectionIgnoredHtml}
  ${sectionChangesHtml}
  ${sectionConsoleHtml}

  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();

    document.querySelectorAll('button[data-command]').forEach((button) => {
      button.addEventListener('click', () => {
        vscode.postMessage({ command: button.dataset.command });
      });
    });

    window.addEventListener('message', (event) => {
      if (event.data.type !== 'state') {
        return;
      }

      render(event.data.state);
    });

    function render(state) {
      renderEnabled(state);
      renderRules(state);
      renderIgnored(state);
      renderChanges(state.changes || []);
      renderConsole(state.events || []);
    }

    ${sharedScript}
    ${sectionEnabledScript}
    ${sectionRulesScript}
    ${sectionIgnoredScript}
    ${sectionChangesScript}
    ${sectionConsoleScript}
  </script>
</body>
</html>`;
}

const baseStyles = `
  :root {
    color-scheme: light dark;
  }

  body {
    color: var(--vscode-foreground);
    background: var(--vscode-sideBar-background);
    font-family: var(--vscode-font-family);
    font-size: var(--vscode-font-size);
    margin: 0;
    padding: 12px;
  }

  .header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-bottom: 12px;
  }

  .title {
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0;
  }

  .muted {
    color: var(--vscode-descriptionForeground);
  }

  .badge {
    border-radius: 999px;
    padding: 2px 8px;
    font-size: 11px;
    background: var(--vscode-badge-background);
    color: var(--vscode-badge-foreground);
    white-space: nowrap;
  }

  .section-row {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 8px;
  }

  button {
    min-height: 30px;
    border: 1px solid var(--vscode-button-border, transparent);
    border-radius: 4px;
    color: var(--vscode-button-foreground);
    background: var(--vscode-button-background);
    cursor: pointer;
    font: inherit;
    padding: 4px 8px;
  }

  button.secondary {
    color: var(--vscode-button-secondaryForeground);
    background: var(--vscode-button-secondaryBackground);
  }

  button:hover {
    background: var(--vscode-button-hoverBackground);
  }

  h2 {
    font-size: 11px;
    line-height: 1.3;
    margin: 14px 0 8px;
    color: var(--vscode-descriptionForeground);
    text-transform: uppercase;
    letter-spacing: 0;
  }

  .empty {
    color: var(--vscode-descriptionForeground);
    border: 1px dashed var(--vscode-panel-border);
    border-radius: 6px;
    padding: 12px;
    text-align: center;
  }

  .selected-ref {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 4px 0;
    min-height: 28px;
    color: var(--vscode-foreground);
    flex: 1;
    min-width: 0;
  }

  .selected-icon {
    flex: 0 0 auto;
    position: relative;
    width: 15px;
    height: 12px;
    border: 1px solid var(--vscode-descriptionForeground);
    border-radius: 2px;
    box-sizing: border-box;
    opacity: 0.9;
  }

  .selected-icon.folder::before {
    content: "";
    position: absolute;
    left: 1px;
    top: -4px;
    width: 7px;
    height: 4px;
    border: 1px solid var(--vscode-descriptionForeground);
    border-bottom: 0;
    border-radius: 2px 2px 0 0;
    background: var(--vscode-sideBar-background);
    box-sizing: border-box;
  }

  .selected-icon.file {
    height: 15px;
    border-radius: 1px;
  }

  .selected-icon.file::before {
    content: "";
    position: absolute;
    right: -1px;
    top: -1px;
    width: 5px;
    height: 5px;
    border-left: 1px solid var(--vscode-descriptionForeground);
    border-bottom: 1px solid var(--vscode-descriptionForeground);
    background: var(--vscode-sideBar-background);
  }

  .selected-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .selected-ref.empty {
    border: 0;
    border-radius: 0;
    padding: 4px 0;
    text-align: left;
    color: var(--vscode-descriptionForeground);
  }

  .table-wrap {
    border: 1px solid var(--vscode-panel-border);
    border-radius: 6px;
    max-height: 260px;
    overflow: auto;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 11px;
  }

  th, td {
    padding: 5px 6px;
    border-bottom: 1px solid var(--vscode-panel-border);
    vertical-align: top;
    text-align: left;
  }

  th {
    position: sticky;
    top: 0;
    z-index: 1;
    color: var(--vscode-descriptionForeground);
    background: var(--vscode-sideBar-background);
    font-weight: 700;
  }

  tr:last-child td {
    border-bottom: 0;
  }

  .col-time {
    width: 56px;
    color: var(--vscode-descriptionForeground);
    white-space: nowrap;
  }

  .col-type {
    width: 44px;
  }

  .cell-main {
    line-height: 1.3;
    word-break: break-word;
  }

  .cell-detail {
    color: var(--vscode-descriptionForeground);
    margin-top: 2px;
  }

  .pill {
    border-radius: 999px;
    padding: 1px 7px;
    font-size: 10px;
    text-transform: uppercase;
    white-space: nowrap;
    color: #ffffff;
    display: inline-block;
  }

  .pill.change { background: #006ab1; }
  .pill.flow { background: #8a6d00; }
  .pill.review { background: #7c3f9d; }
  .pill.rule-pass { background: #2d7d46; }
  .pill.rule-fail { background: #b71c1c; }
  .pill.warning { background: #8a6d00; }
  .pill.system { background: #555555; }
`;

const sharedScript = `
  function renderSelectedPath(id, value, type, emptyText) {
    const element = document.getElementById(id);
    element.textContent = '';
    element.title = value || '';

    if (!value) {
      element.className = 'selected-ref empty';
      element.textContent = emptyText;
      return;
    }

    const icon = document.createElement('span');
    const name = document.createElement('span');
    icon.className = 'selected-icon ' + type;
    name.className = 'selected-name';
    name.textContent = value.split(/[\\\\/]/).filter(Boolean).pop();
    element.className = 'selected-ref';
    element.appendChild(icon);
    element.appendChild(name);
  }

  function compactTime(time) {
    return String(time).replace(/:\\d{2}\\s/, ' ');
  }

  function compactDetail(event) {
    if (event.items && event.items.length) {
      return event.items.slice(0, 2).join(' | ');
    }
    return event.detail || '';
  }

  function labelFor(kind) {
    return {
      change: 'file',
      flow: 'flow',
      review: 'review',
      'rule-pass': 'pass',
      'rule-fail': 'fail',
      warning: 'warn',
      system: 'system'
    }[kind] || kind;
  }

  function empty(text) {
    const element = document.createElement('div');
    element.className = 'empty';
    element.textContent = text;
    return element;
  }
`;
