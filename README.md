# ICF Companion

Source of the ICF Companion, a browser-local study game for new USAF IT personnel, published to the public Site rhope-ops/icf.

## Standalone Repository

`rhope-ops/icf` is the single active repository for ICF Companion. It contains the editable content sources, modular CSS, zero-dependency Node 22 build and lint scripts, unit tests, and compiled root site assets served by Cloudflare Pages.

The repository requires Node 20 or Node 22 only. It uses zero third-party npm packages and zero Python scripts.

| Directory or File | Purpose |
|---|---|
| `config/site.json` | Site version, URL, analytics beacon token, and self-referential question IDs |
| `content/` | Editable JSON sources for questions, excerpts, Scholar lessons, Glossary, acronyms, and disabled IDs |
| `styles/` | Modular CSS partials compiled into `styles.css` |
| `scripts/lint.mjs` | Content, Exam-form, Scholar animation, and hygiene linter |
| `scripts/build.mjs` | Deterministic builder for root site assets and hashed imports |
| `tests/` | Node unit test suite (`node --test`) |
| `.assetsignore` | Excludes source, script, style, test, config, doc, and CI files from Cloudflare Pages CDN |
| `.github/workflows/build.yml` | Automated lint, build, test, and root asset commit workflow |
| `HANDOVER.md` | Step-by-step Administrator runbook for content edits, config changes, releases, and rollbacks |

## Local Commands

1. Install Node 22 on your machine.
2. Run the content and hygiene linter:
   ```bash
   npm run lint
   ```
3. Build the root site assets:
   ```bash
   npm run build
   ```
4. Run the full unit test suite:
   ```bash
   npm test
   ```

## Administrator Procedures

Open [HANDOVER.md](HANDOVER.md) for all Administrator procedures:
- Edit questions, excerpts, Scholar lessons, Glossary entries, and acronyms in GitHub or locally.
- Hide or restore items with `content/disabled.json`.
- Swap active Exam questions with reserve items.
- Update `siteUrl`, `beaconToken`, and the 3 self-referential URL questions in `config/site.json`.
- Cut or roll back a Cloudflare Pages release.
