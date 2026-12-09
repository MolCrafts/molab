---
name: molab-docs
description: Updates the molab English and Chinese manuals under docs/ and the Google-style docstrings of the public Python API, then builds both sites strictly. Use when a change alters user-visible behavior, a CLI command, an HTTP route, the UI serve/build path or a public Python API.
---

# molab-docs

AGENTS.md `## Documentation` owns the rules: public docs live in `docs/`,
the UI serve/build commands live in `docs/en/development/ui-serve.md`, and
the public Python API uses Google-style docstrings. `docs/README.md`
describes the two-language layout.

## Steps

1. **Find the English page.** `docs/en/` is built by `zensical.toml`; its
   `nav` lists every page (guide, concept, architecture, development).
2. **Edit it to match the code.** UI serve, build or wheel changes go to
   `docs/en/development/ui-serve.md`, the public command table AGENTS.md
   `## Packaging` points at.
3. **Keep the Chinese tree in step.** `docs/zh/` is built by
   `zensical.zh.toml`. A symlink into `docs/en` needs nothing; a translated
   page gets the same change; a new page is added to both `nav` lists.
4. **Update docstrings.** A changed public Python API gets a Google-style
   docstring in `src/molab/`.
5. **Build both sites strictly.**

   ```bash
   uv run --only-group docs zensical build --strict -f zensical.toml
   uv run --only-group docs zensical build --strict -f zensical.zh.toml
   ```

## Done when

- The English page and its Chinese counterpart describe current behavior.
- Changed public APIs carry Google-style docstrings.
- Both strict builds pass.
