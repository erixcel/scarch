# Scarch

Scarch is a small VS Code extension that watches workspace file changes and prints the affected files after a quiet period.

## What it can do

- Watch created, changed, and deleted files in the current workspace.
- Infer that an external coding flow may have finished when there are no file changes for `scarch.idleMilliseconds`.
- Print the collected file list to the **Scarch** output channel and to the extension host console.
- Automatically ask the Antigravity agent to review the detected changes after the quiet period.
- Ignore noisy dependency, build, and cache folders before reporting or reviewing.
- Show a Scarch dashboard in the Activity Bar.
- Show a visual dashboard console with colored events for file changes, flows, reviews, and rule results.
- Print current Git-modified files with `Scarch: Print Git Modified Files`.

## Dashboard

Scarch contributes an Activity Bar item named **Scarch**. Open it to see:

- Persistent on/off switch.
- Watch status.
- JavaScript rules folder selector with loaded rule list.
- Ignore file selector.
- Tracked file changes table.
- Compact colored event table with expandable event threads.

## Project structure

- `src/core`: shared dashboard state and message contracts.
- `src/functions`: small reusable helpers.
- `src/services`: composition services, including the dashboard HTML builder.
- `src/modules/section-enabled`: enabled switch UI.
- `src/modules/section-rules`: rules folder selector and loaded rule table.
- `src/modules/section-ignored`: ignore file selector.
- `src/modules/section-changes`: changed files table.
- `src/modules/section-console`: compact event console table with expandable threads.

## Important limitation

VS Code does not expose a public API that lets a third-party extension listen to every GitHub Copilot chat prompt or receive a universal "Copilot agent finished" event. GitHub Copilot has `agentStop` hooks for Copilot CLI and Copilot cloud agent, but those hooks are not VS Code extension events.

Antigravity IDE exposes `antigravityExtensibility.sendToAgentPanel(...)`, which Scarch uses when available. If that API is not available, Scarch can optionally execute a fallback command configured in `scarch.autoReview.command`.

Scarch therefore uses file activity as the reliable trigger: after changes stop for `scarch.idleMilliseconds`, it treats the batch as a possible completed agent flow and starts a review.

## Settings

- `scarch.idleMilliseconds`: quiet period before reporting and reviewing changes.
- `scarch.enabled`: enables or disables file watching and automatic review.
- `scarch.ignore`: folders or glob-like patterns to ignore.
- `scarch.ignoreFile`: absolute file path containing ignore patterns, one per line.
- `scarch.rulesFolder`: absolute folder path containing JavaScript rule files.
- `scarch.autoReview.enabled`: enables automatic review after file changes.
- `scarch.autoReview.autoSend`: sends the Antigravity agent message immediately when true.
- `scarch.autoReview.prompt`: prompt used for the automatic review request.
- `scarch.autoReview.command`: fallback command ID to execute when Antigravity's agent-panel API is unavailable.

Default ignored patterns:

```json
[
  ".git/**",
  "node_modules/**",
  "out/**",
  "dist/**",
  "build/**",
  "coverage/**",
  ".angular/**",
  ".next/**",
  ".nuxt/**",
  ".svelte-kit/**",
  ".turbo/**",
  ".vite/**",
  ".cache/**"
]
```

Example workspace settings:

```json
{
  "scarch.ignoreFile": "/absolute/path/to/.scarchignore",
  "scarch.ignore": [
    ".angular/**",
    "tmp/**",
    "src/generated/**",
    "**/*.map"
  ]
}
```

Example `.scarchignore`:

```text
# one pattern per line
.angular/**
dist/**
src/generated/**
**/*.map
```

There are sample ignore files at `examples/.scarchignore` and `examples/scarchignore.txt`.

## JavaScript Rules

Rules live in a folder selected from the dashboard. Scarch loads every `.js` file in that folder. Each file must export a function or an object with a `check` function.

Example:

```js
module.exports = function identifyAny({ changedFiles }) {
  const findings = [];

  for (const file of changedFiles) {
    if (!file.content || !file.path.endsWith('.ts')) {
      continue;
    }

    file.content.split(/\r?\n/).forEach((line, index) => {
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
```

Rule return values can be:

- `undefined` or `[]`: no issues.
- A string: one issue message.
- An object with `message`, optional `file`, and optional `line`.
- An array of strings or issue objects.

When a rule returns findings, Scarch sends them to the Antigravity agent panel with `autoSend: true`.

There is a sample rule at `examples/rules/identify-any.js`.

## Testing automatic review

1. Open this extension folder in Antigravity IDE.
2. Press `F5` and choose `Run Scarch Extension`.
3. In the Extension Development Host window, open a project.
4. Open the **Scarch** Activity Bar item.
5. Ask the Antigravity agent to create or edit a file.
6. Wait for the quiet period.
7. Check the Scarch dashboard and **Output > Scarch**.

Expected output:

```text
Quiet period detected. Possible agent flow finished.
- created path/to/file
Running automatic review: Quiet period detected after file changes
Automatic review sent to Antigravity agent panel (auto-send).
```

## Development

```bash
npm install
npm run compile
```

Then open this folder in VS Code and press `F5` to launch the extension development host.
