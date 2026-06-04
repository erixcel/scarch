const fs = require('node:fs');
const path = require('node:path');

const COLOR_PREFIXES = [
  'text',
  'bg',
  'border',
  'ring',
  'fill',
  'stroke',
  'from',
  'via',
  'to',
  'outline',
  'decoration',
  'accent'
];

const TAILWIND_COLOR_NAMES = [
  'slate',
  'gray',
  'zinc',
  'neutral',
  'stone',
  'red',
  'orange',
  'amber',
  'yellow',
  'lime',
  'green',
  'emerald',
  'teal',
  'cyan',
  'sky',
  'blue',
  'indigo',
  'violet',
  'purple',
  'fuchsia',
  'pink',
  'rose'
];

module.exports = function validateHtmlThemeColors({ changedFiles, workspaceRoot }) {
  const themeVars = readThemeVariables(workspaceRoot);
  const findings = [];

  for (const file of changedFiles) {
    if (file.kind === 'deleted' || !file.content || !file.path.endsWith('.html')) {
      continue;
    }

    const lines = file.content.split(/\r?\n/);

    lines.forEach((line, index) => {
      findings.push(...findInlineStyleIssues(file.path, line, index + 1, themeVars));
      findings.push(...findClassIssues(file.path, line, index + 1, themeVars));
    });
  }

  return findings;
};

function readThemeVariables(workspaceRoot) {
  const stylesPath = findStylesheet(workspaceRoot);
  if (!stylesPath) {
    return new Set();
  }

  const content = fs.readFileSync(stylesPath, 'utf8');
  return new Set([...content.matchAll(/--[a-zA-Z0-9-_]+(?=\s*:)/g)].map((match) => match[0]));
}

function findStylesheet(workspaceRoot) {
  if (!workspaceRoot) {
    return undefined;
  }

  const candidates = [
    'src/styles.css',
    'src/style.css',
    'styles.css',
    'style.css'
  ];

  return candidates
    .map((candidate) => path.join(workspaceRoot, candidate))
    .find((candidate) => fs.existsSync(candidate));
}

function findInlineStyleIssues(filePath, line, lineNumber, themeVars) {
  const findings = [];
  const styleMatches = line.matchAll(/\bstyle\s*=\s*["']([^"']+)["']/g);

  for (const styleMatch of styleMatches) {
    const declarations = styleMatch[1].split(';');

    for (const declaration of declarations) {
      const [rawProperty, rawValue] = declaration.split(':');
      if (!rawProperty || !rawValue) {
        continue;
      }

      const property = rawProperty.trim();
      const value = rawValue.trim();

      if (!isColorProperty(property)) {
        continue;
      }

      const unknownVar = findUnknownCssVar(value, themeVars);
      if (unknownVar) {
        findings.push({
          file: filePath,
          line: lineNumber,
          message: `Unknown theme token "${unknownVar}" in inline style. Use a CSS variable defined in styles.css.`
        });
        continue;
      }

      if (hasHardcodedColor(value)) {
        findings.push({
          file: filePath,
          line: lineNumber,
          message: `Hardcoded color "${value}" in inline style. Use a theme token like var(--primary-500), var(--text-900), or var(--color-border).`
        });
      }
    }
  }

  return findings;
}

function findClassIssues(filePath, line, lineNumber, themeVars) {
  const findings = [];
  const classMatches = line.matchAll(/\bclass\s*=\s*["']([^"']+)["']/g);

  for (const classMatch of classMatches) {
    const classes = classMatch[1].split(/\s+/).filter(Boolean);

    for (const className of classes) {
      const normalized = stripTailwindVariants(className);
      const arbitraryColor = getArbitraryTailwindColor(normalized);

      if (arbitraryColor) {
        const unknownVar = findUnknownCssVar(arbitraryColor, themeVars);
        if (unknownVar) {
          findings.push({
            file: filePath,
            line: lineNumber,
            message: `Unknown theme token "${unknownVar}" in class "${className}".`
          });
          continue;
        }

        if (hasHardcodedColor(arbitraryColor)) {
          findings.push({
            file: filePath,
            line: lineNumber,
            message: `Hardcoded color in class "${className}". Use classes like text-[var(--text-900)] or bg-[var(--primary-500)].`
          });
        }

        continue;
      }

      if (isTailwindPaletteColor(normalized)) {
        findings.push({
          file: filePath,
          line: lineNumber,
          message: `Tailwind palette color "${className}" bypasses the project theme. Use a token class like text-[var(--text-900)], bg-[var(--background-50)], or border-[var(--color-border)].`
        });
      }
    }
  }

  return findings;
}

function isColorProperty(property) {
  return /(^|-)color$|^background$|^background-color$|^border-color$|^fill$|^stroke$|^outline-color$|^caret-color$|^accent-color$/.test(property);
}

function findUnknownCssVar(value, themeVars) {
  const cssVars = [...value.matchAll(/var\((--[a-zA-Z0-9-_]+)\)/g)].map((match) => match[1]);
  return cssVars.find((cssVar) => !themeVars.has(cssVar));
}

function hasHardcodedColor(value) {
  return /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(|\b(white|black|red|blue|green|yellow|orange|purple|pink|gray|grey)\b/.test(value);
}

function stripTailwindVariants(className) {
  const parts = className.split(':');
  return parts[parts.length - 1];
}

function getArbitraryTailwindColor(className) {
  const prefix = COLOR_PREFIXES.find((item) => className.startsWith(`${item}-[`));
  if (!prefix || !className.endsWith(']')) {
    return undefined;
  }

  return className.slice(prefix.length + 2, -1);
}

function isTailwindPaletteColor(className) {
  return COLOR_PREFIXES.some((prefix) =>
    TAILWIND_COLOR_NAMES.some((color) =>
      new RegExp(`^${prefix}-${color}-(50|100|200|300|400|500|600|700|800|900|950)$`).test(className)
    )
  );
}
