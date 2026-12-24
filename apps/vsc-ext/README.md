# Molab Workflow Preview (VS Code)

Preview a molab `workflow.json` IR as an interactive DAG, reusing the same
workflow canvas the web UI ships.

## Layout

```
apps/
  web/src/components/workflow/   ← workflow preview shared with the workbench
  vsc-ext/                       ← this extension
```

The build aliases `@/` to `../web/src`, so the webview imports the *exact* UI
components that `molab serve` uses. The webview follows VS Code’s body theme
class and supplies the Fluent light, dark or Teams high-contrast theme to the
canvas. Run `npm test` in this directory to build the bundle and exercise the
four host theme kinds in Chromium.

## Scripts (repo root)

```bash
npm run build:vsc-ext   # production bundle
npm run dev:vsc-ext     # watch mode
npm run typecheck:vsc-ext
```

## Local

```bash
cd apps/vsc-ext
npm run build
# then F5 / "Run Extension" from the VS Code host
```
