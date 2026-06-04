export const sectionChangesStyles = '';

export const sectionChangesHtml = `
  <h2>Changes</h2>
  <div class="table-wrap">
    <table>
      <thead>
        <tr>
          <th class="col-type">Type</th>
          <th>File</th>
          <th class="col-time">Seen</th>
        </tr>
      </thead>
      <tbody id="changes"></tbody>
    </table>
  </div>
`;

export const sectionChangesScript = `
  function renderChanges(changes) {
    const container = document.getElementById('changes');
    container.textContent = '';

    if (!changes.length) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 3;
      cell.appendChild(empty('No tracked changes'));
      row.appendChild(cell);
      container.appendChild(row);
      return;
    }

    for (const change of changes) {
      const row = document.createElement('tr');
      const type = document.createElement('td');
      const file = document.createElement('td');
      const seen = document.createElement('td');
      type.className = 'col-type';
      seen.className = 'col-time';

      const pill = document.createElement('span');
      pill.className = 'pill change';
      pill.textContent = change.kind;
      type.appendChild(pill);

      file.className = 'cell-main';
      file.textContent = change.path;
      seen.textContent = compactTime(change.lastSeenAt);

      row.appendChild(type);
      row.appendChild(file);
      row.appendChild(seen);
      container.appendChild(row);
    }
  }
`;
