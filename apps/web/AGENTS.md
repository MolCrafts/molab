# AGENTS.md

You are an expert in JavaScript, Rsbuild, and web application development. You write maintainable, performant, and accessible code.

## Commands

**From repo root** (molvis-style `verb:package`):

| Script | What |
|--------|------|
| `molab serve --dev` | Daily checkout: API + Dev UI (`:5173`). Do not `uv pip` to pick up UI edits. |
| `npm run dev:web` | Web UI with **MSW mock** + seeded showcase (offline; not a real API) |
| `npm run dev:api` | Web UI against a real API (`/api` proxy; start API separately or use `molab serve --dev`) |
| `npm run build:web` | Production build → `src/molab/dist/` (editable: no reinstall; wheel: `-C build-web=true`) |
| `npm run build:molwasm` | Build `@molcrafts/molwasm` from the sibling `../molpy` into `../molpy/molwasm/pkg` with molvis's build command. The web app depends on that package (`file:`); run it before `npm install` and after the molpy checkout moves. CI builds it at the version `[partners]` in `.github/ci.toml` names |
| `npm run build:rsdoctor` | Production build with Rsdoctor brief JSON (`RSDOCTOR=true`) |
| `npm run preview:web` | Preview the production build |
| `npm run typecheck:web` / `test:web` / `lint` / `lint:fix` / `format` | Checks |
| `npm run generate:api` | Regenerate OpenAPI client |

**From `apps/web/`** (leaf verbs):

`dev` (mock) · `dev:api` (real proxy) · `build` · `build:rsdoctor` · `preview` · `typecheck` · `test` · `test:watch` · `lint` · `lint:fix` · `format` · `generate:api`

## Web UI

Compose Fluent UI v9 controls in the feature that owns the task. Shared Molab compositions belong in `src/components`. Import Griffel styles and tokens from `@fluentui/react-components` and icons from `@fluentui/react-icons`. The root provider reads `src/lib/ui-theme.ts` and `src/lib/ui-scale.ts`. The product brand ramp lives in `src/lib/brand.ts`.

Use `renderWorkbench` from `src/__fixtures__/renderWorkbench.tsx` for component tests in `*.dom.test.tsx`. Query by role and accessible name. Run `npm run check:ui` here for static conformance. Run `npm run test:browser` here for Chromium tests of the real workbench with MSW. Playwright builds the MSW-enabled app and serves it with Rsbuild preview on loopback port 4173. The root `check:ui` also checks the SDK, DSH and VS Code. Set `MOLAB_BROWSER_PORT` to choose another port.

## Docs

- Rsbuild: https://rsbuild.rs/llms.txt
- Rspack: https://rspack.rs/llms.txt
