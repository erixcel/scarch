export const sectionEnabledStyles = `
  .switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    border: 1px solid var(--vscode-panel-border);
    border-radius: 6px;
    padding: 10px;
    margin-bottom: 12px;
  }

  .switch {
    position: relative;
    width: 40px;
    height: 22px;
    flex: 0 0 auto;
  }

  .switch input {
    opacity: 0;
    width: 0;
    height: 0;
  }

  .slider {
    position: absolute;
    cursor: pointer;
    inset: 0;
    border-radius: 999px;
    background: var(--vscode-input-background);
    border: 1px solid var(--vscode-panel-border);
  }

  .slider::before {
    content: "";
    position: absolute;
    width: 16px;
    height: 16px;
    left: 2px;
    top: 2px;
    border-radius: 999px;
    background: var(--vscode-descriptionForeground);
    transition: transform 120ms ease, background 120ms ease;
  }

  .switch input:checked + .slider {
    background: var(--vscode-button-background);
    border-color: var(--vscode-button-background);
  }

  .switch input:checked + .slider::before {
    transform: translateX(18px);
    background: var(--vscode-button-foreground);
  }
`;

export const sectionEnabledHtml = `
  <section class="switch-row">
    <strong id="enabledLabel">Enabled</strong>
    <label class="switch" title="Turn Scarch on or off">
      <input id="enabledSwitch" type="checkbox">
      <span class="slider"></span>
    </label>
  </section>
`;

export const sectionEnabledScript = `
  document.getElementById('enabledSwitch').addEventListener('change', (event) => {
    vscode.postMessage({ command: 'setEnabled', value: event.target.checked });
  });

  function renderEnabled(state) {
    const isWatching = Boolean(state.isWatching);
    document.getElementById('watching').textContent = isWatching ? 'Watching' : 'Stopped';
    document.getElementById('enabledLabel').textContent = isWatching ? 'Enabled' : 'Disabled';
    document.getElementById('enabledSwitch').checked = isWatching;
  }
`;
