export const sectionConsoleStyles = `
  .console-table {
    max-height: 300px;
  }

  .thread {
    margin: 0;
  }

  .thread summary {
    cursor: pointer;
    list-style-position: inside;
    line-height: 1.3;
  }

  .thread summary::marker {
    color: var(--vscode-descriptionForeground);
  }

  .thread-body {
    margin-top: 5px;
    padding-left: 12px;
    color: var(--vscode-descriptionForeground);
    line-height: 1.35;
  }

  .thread-items {
    display: grid;
    gap: 3px;
    margin-top: 5px;
    padding-left: 0;
  }

  .thread-item {
    display: block;
    word-break: break-word;
  }
`;

export const sectionConsoleHtml = `
  <h2>Console</h2>
  <div class="table-wrap console-table">
    <table>
      <thead>
        <tr>
          <th class="col-time">Time</th>
          <th class="col-type">Type</th>
          <th>Event</th>
        </tr>
      </thead>
      <tbody id="console"></tbody>
    </table>
  </div>
`;

export const sectionConsoleScript = `
  function renderConsole(events) {
    const container = document.getElementById('console');
    container.textContent = '';

    if (!events.length) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 3;
      cell.appendChild(empty('No events yet'));
      row.appendChild(cell);
      container.appendChild(row);
      return;
    }

    for (const event of events.slice(0, 30)) {
      const row = document.createElement('tr');

      const time = document.createElement('td');
      time.className = 'col-time';
      time.textContent = compactTime(event.time);

      const type = document.createElement('td');
      type.className = 'col-type';
      const pill = document.createElement('span');
      pill.className = 'pill ' + event.kind;
      pill.textContent = labelFor(event.kind);
      type.appendChild(pill);

      const main = document.createElement('td');
      const hasThreadContent = Boolean(event.detail || (event.items && event.items.length));

      if (hasThreadContent) {
        const thread = document.createElement('details');
        thread.className = 'thread';

        const summary = document.createElement('summary');
        summary.className = 'cell-main';
        summary.textContent = event.title;
        thread.appendChild(summary);

        const body = document.createElement('div');
        body.className = 'thread-body';

        if (event.detail) {
          const detail = document.createElement('div');
          detail.textContent = event.detail;
          body.appendChild(detail);
        }

        if (event.items && event.items.length) {
          const items = document.createElement('div');
          items.className = 'thread-items';
          for (const item of event.items) {
            const itemElement = document.createElement('code');
            itemElement.className = 'thread-item';
            itemElement.textContent = item;
            items.appendChild(itemElement);
          }
          body.appendChild(items);
        }

        thread.appendChild(body);
        main.appendChild(thread);
      } else {
        const title = document.createElement('div');
        title.className = 'cell-main';
        title.textContent = event.title;
        main.appendChild(title);
      }

      row.appendChild(time);
      row.appendChild(type);
      row.appendChild(main);
      container.appendChild(row);
    }
  }
`;
