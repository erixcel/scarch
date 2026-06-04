export const sectionIgnoredStyles = '';

export const sectionIgnoredHtml = `
  <h2>Ignored</h2>
  <div class="section-row">
    <div class="selected-ref empty" id="ignoreFile">No ignore file selected</div>
    <button class="secondary" data-command="selectIgnoreFile">Select</button>
  </div>
`;

export const sectionIgnoredScript = `
  function renderIgnored(state) {
    renderSelectedPath('ignoreFile', state.ignoreFile || '', 'file', 'No ignore file selected');
  }
`;
