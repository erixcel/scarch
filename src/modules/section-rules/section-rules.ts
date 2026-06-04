export const sectionRulesStyles = `
  .rules-table {
    max-height: 120px;
    margin-bottom: 8px;
  }
`;

export const sectionRulesHtml = `
  <h2>Rules</h2>
  <div class="section-row">
    <div class="selected-ref empty" id="rulesFolder">No rules folder selected</div>
    <button class="secondary" data-command="selectRulesFolder">Select</button>
  </div>
  <div class="table-wrap rules-table">
    <table>
      <thead>
        <tr>
          <th>Name</th>
          <th class="col-type">Type</th>
        </tr>
      </thead>
      <tbody id="rulesList"></tbody>
    </table>
  </div>
`;

export const sectionRulesScript = `
  function renderRules(state) {
    renderSelectedPath('rulesFolder', state.rulesFolder || '', 'folder', 'No rules folder selected');
    renderRulesList(state.ruleFiles || []);
  }

  function renderRulesList(ruleFiles) {
    const container = document.getElementById('rulesList');
    container.textContent = '';

    if (!ruleFiles.length) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 2;
      cell.appendChild(empty('No rules loaded'));
      row.appendChild(cell);
      container.appendChild(row);
      return;
    }

    for (const rule of ruleFiles) {
      const row = document.createElement('tr');
      const name = document.createElement('td');
      const type = document.createElement('td');
      type.className = 'col-type';
      name.textContent = rule.name;
      type.textContent = rule.type;
      row.appendChild(name);
      row.appendChild(type);
      container.appendChild(row);
    }
  }
`;
