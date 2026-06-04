module.exports = function identifyAny({ changedFiles }) {
  const findings = [];

  for (const file of changedFiles) {
    if (file.kind === 'deleted' || !file.content) {
      continue;
    }

    if (!/\.(ts|tsx|js|jsx)$/.test(file.path)) {
      continue;
    }

    const lines = file.content.split(/\r?\n/);
    lines.forEach((line, index) => {
      if (/\bany\b/.test(line)) {
        findings.push({
          file: file.path,
          line: index + 1,
          message: 'Avoid using "any"; use a specific type instead.'
        });
      }
    });
  }

  return findings;
};
