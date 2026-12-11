# ICF Companion Administrator Handover Guide

This guide gives the Administrator exact steps to maintain, build, test, and deploy ICF Companion in `rhope-ops/icf`.

## 1. Standalone Repository Overview

`rhope-ops/icf` is the only active repository for ICF Companion. It has zero dependency on the archived source repository.

The build, lint, and test pipeline uses Node 22 only. It requires zero Python tools and zero third-party npm packages.

| Path | Role |
|---|---|
| `config/site.json` | Site version, URL, Cloudflare Web Analytics token, and self-referential question IDs |
| `content/questions/B1.json` to `B5.json` | Authored Standard, Hard, Exam, `examForms`, and `reserves` questions |
| `content/excerpts/B1.json` to `B5.json` | Cleaned public course excerpts keyed by question ID |
| `content/scholar/B1.json` to `B5.json` | Authored Scholar lessons, animated SVG diagrams, and guided checks |
| `content/glossary.json` | Authored Glossary entries (Flashcards build in memory at runtime) |
| `content/acronyms.json` | Canonical and block-scoped acronym expansions |
| `content/disabled.json` | Switchboard to hide or restore questions, Glossary terms, or Scholar lessons |
| `styles/00-head.css` to `80-pictures.css` | Modular CSS sources compiled into `styles.css` |
| `scripts/lint.mjs` | Content, Exam-form, Scholar animation, and hygiene linter |
| `scripts/build.mjs` | Zero-dependency builder that writes root site assets |
| `tests/*.test.mjs` | Node test suite |
| `.assetsignore` | Excludes source, build, test, doc, and CI files from Cloudflare Pages CDN |
| `.github/workflows/build.yml` | GitHub Actions workflow that runs lint, build, test, and root asset updates |

## 2. Edit Content in the GitHub Browser UI

Use this procedure for quick edits without a local Node 22 environment.

Content file paths:
- Questions: `content/questions/B1.json` through `content/questions/B5.json`
- Excerpts: `content/excerpts/B1.json` through `content/excerpts/B5.json`
- Scholar lessons: `content/scholar/B1.json` through `content/scholar/B5.json`
- Glossary terms: `content/glossary.json`
- Acronyms: `content/acronyms.json`

1. In GitHub, open the repository **rhope-ops/icf** on the branch **main**.
2. Open the target JSON file in `content/`.
3. Click the **Edit this file** pencil icon.
4. Change the JSON fields and keep valid JSON syntax.
5. Click **Commit changes...**, enter a short commit message, and select **Commit directly to the main branch**.
6. Click **Commit changes**.
7. Open the **Actions** tab and wait until the workflow **Lint, Build, and Test** finishes with a green checkmark.

When **Lint, Build, and Test** runs on `main`, `.github/workflows/build.yml` runs `npm run lint`, `npm run build`, and `npm test`. If the build changes root site assets, the workflow commits those updated assets to `main` as `Administrator`.

## 3. Edit Content Locally with Node 22

Use this procedure when you edit multiple files or test changes on your machine.

1. Confirm Node 20 or Node 22 is installed:
   ```bash
   node -v
   ```
2. Clone the repository and open its directory:
   ```bash
   git clone https://github.com/rhope-ops/icf.git
   cd icf
   ```
3. Create a feature branch:
   ```bash
   git checkout -b content-update
   ```
4. Edit the target files in `content/` or `config/site.json`.
5. Run the linter, builder, and test suite:
   ```bash
   npm run lint && npm run build && npm test
   ```
6. Re-run the builder to verify zero build drift:
   ```bash
   npm run build
   git status --short
   ```
7. Commit your source edits and built root assets, then push the branch:
   ```bash
   git add -A
   git commit -m "chore: update content"
   git push -u origin content-update
   ```
8. In GitHub, open a pull request to **main**, wait until **Lint, Build, and Test** passes, and click **Merge pull request**.

## 4. Hide or Restore Items with `content/disabled.json`

Use `content/disabled.json` to hide an item without deleting its source record.

The file holds three ID arrays:

```json
{
  "questions": [],
  "terms": [],
  "scholar": []
}
```

Array targets:
- `"questions"`: Question ID (example: `"B3-U2-Q014"`)
- `"terms"`: Glossary entry ID (example: `"osi-model"`)
- `"scholar"`: Scholar entry ID (example: `"osi-model"`)

1. Open `content/disabled.json`.
2. Add the target ID string to `"questions"`, `"terms"`, or `"scholar"`.
3. If you disable a Glossary term, also add its ID to `"scholar"` when a Scholar lesson uses it.
4. Run `npm run lint && npm run build && npm test`.
5. Commit and push the changes to `main`.

To restore a hidden item, remove its ID from `content/disabled.json`, run `npm run lint && npm run build && npm test`, and commit.

## 5. Swap an Active Exam Item with a Reserve Item

Each block file (`content/questions/B1.json` through `content/questions/B5.json`) maintains two disjoint 30-question Exam forms (`A` and `B`) and at least one reserve Exam question per unit in `"reserves"`.

1. Open the target block file, such as `content/questions/B3.json`.
2. Find the retiring Exam question ID in `"questions"` and in `"examForms.forms.A"` or `"examForms.forms.B"`.
3. Select a replacement question from `"reserves"` in the same block and unit.
4. Move the replacement object from `"reserves"` into `"questions"`.
5. Replace the retired ID with the replacement ID in `"examForms.forms.A"` or `"examForms.forms.B"`.
6. Add the retired question ID to `"questions"` in `content/disabled.json`, or move the retired object into `"reserves"` if it remains valid.
7. Confirm that `content/excerpts/B<N>.json` contains an excerpt entry for the replacement question ID.
8. Run `npm run lint && npm run build && npm test` to verify 30+30 disjoint Exam forms, zero same-form giveaways, and at least one reserve per unit.
9. Commit and push the changes.

## 6. Change `siteUrl`, `beaconToken`, and Self-Referential URL Items

`config/site.json` controls the public site metadata and analytics beacon:

```json
{
  "version": "2.15.0",
  "siteUrl": "https://icf-companion.pages.dev/",
  "siteHost": "icf-companion.pages.dev",
  "sitePath": "/",
  "beaconToken": "50a810e6b0e140449fe53828062f1353",
  "siteRepo": "rhope-ops/icf",
  "selfReferentialIds": ["B1-H-U5-Q047", "B4-U1-Q073", "B4-H-U1-Q032"]
}
```

### Update `config/site.json`

1. Open `config/site.json`.
2. Update `"siteUrl"`, `"siteHost"`, `"sitePath"`, and `"siteRepo"` to match the new host and repository.
3. Update `"beaconToken"` to the 32-character lowercase hex Cloudflare Web Analytics token, or set `"beaconToken": ""` to disable Cloudflare Web Analytics.
4. Save `config/site.json`.

### Update the 3 Self-Referential URL Questions

Three questions reference `icf-companion.pages.dev` as an example URL. When the site hostname changes, update all three items listed in `"selfReferentialIds"`:

1. Open `content/questions/B1.json`, find `"id": "B1-H-U5-Q047"`, and replace `https://icf-companion.pages.dev` in `"stem"` with the new site URL.
2. Open `content/questions/B4.json`, find `"id": "B4-U1-Q073"`, and replace `icf-companion.pages.dev` in `"stem"` with the new site host.
3. In `content/questions/B4.json`, find `"id": "B4-H-U1-Q032"`, and replace `icf-companion.pages.dev` in `"stem"` with the new site host.
4. Check each edited item's `"keywords"` array so each keyword `"start"` and `"end"` offset still matches `"stem"`.
5. Run `npm run lint && npm run build && npm test`.
6. Commit and push the changes.

## 7. Deploy and Roll Back via Cloudflare Pages

Cloudflare Pages watches the `main` branch of `rhope-ops/icf` and publishes the repository root automatically.

`.assetsignore` prevents source and tooling files from reaching the public CDN. It excludes:
- `.github/`
- `config/`
- `content/`
- `docs/`
- `scripts/`
- `styles/`
- `tests/`
- `*.md`
- `package.json`

### Cut a Release

1. Open `config/site.json` and increment `"version"` (example: `"2.15.1"`).
2. Run `npm run lint && npm run build && npm test`.
3. Verify `git status --short` shows only intended changes after a second `npm run build`.
4. Commit and push your branch, then merge the pull request to `main`.
5. Open the Cloudflare Pages dashboard and wait until the new deployment status shows **Success**.
6. Open the live site URL and confirm the new version number displays in the app footer or diagnostics panel.

### Roll Back a Release

`sw.js` accepts any valid manifest hash on rollback and does not lock returning browsers on a newer cache floor.

1. Identify the faulty commit SHA on `main`:
   ```bash
   git log -n 5 --oneline main
   ```
2. Create a revert commit on a branch:
   ```bash
   git checkout -b rollback-release main
   git revert <commit-sha>
   ```
3. Run the verification commands:
   ```bash
   npm run lint && npm run build && npm test
   ```
4. Push the branch and merge the pull request into `main`:
   ```bash
   git push -u origin rollback-release
   ```
5. Wait until Cloudflare Pages finishes the deployment, then reload the live site to confirm the rollback.

## 8. Developer & Code Map

Use this map when modifying UI, styling, or application logic.

### Edit vs. Generated Files

- **Hand-edit these source paths:** `content/**`, `config/site.json`, `styles/*.css`, root `*.mjs` app modules, `scripts/*.mjs`, `functions/_middleware.js`, and `tests/*.test.mjs`.
- **Never hand-edit generated outputs** (run `npm run build` to regenerate them): `styles.css`, `questions.json`, `questions-B1.json`–`B5.json`, `excerpts-B1.json`–`B5.json`, `scholar.json`, `scholar-B1.json`–`B5.json`, `glossary.json`, `source-links.json`, `diagnostics.mjs`, `sw.js`, and the `#release-files` / `importmap` blocks in `index.html`.

### Application Modules (`*.mjs`)

| Module | Owns |
|---|---|
| `app.mjs` | Startup, localStorage restore, global header/Settings/keyboard bindings |
| `nav.mjs` | 4-pillar navigation (`Home` / `Practice` / `Learn` / `Exam`), screen router, modal dialogs |
| `screens.mjs` | Welcome, Home block cards, For Review, Question sheet, Results, and Settings modal HTML |
| `screens-setup.mjs` | Practice, Learn, and Exam pillar hubs; Quiz, Flash cards, and Exam setup markup |
| `setup-ui.mjs` | Event bindings for Home, Practice/Learn/Exam hubs, Quiz setup, Card setup, and SRS Drill |
| `study-ui.mjs` & `engine.mjs` | Live quiz UI, 2-attempt retry cap, Assisted timer, Unassisted/Hard scoring logic |
| `srs.mjs` & `drill-ui.mjs` | Spaced-repetition scheduling (`Again` / `Hard` / `Good` / `Easy`) and SRS Drill UI |
| `exam.mjs`, `exam-draw.mjs`, `exam-ui.mjs`, `screens-exam.mjs` | Timed 30-question block exam state machine, form selection, and results |
| `scholar.mjs`, `scholar-data.mjs`, `scholar-ui.mjs`, `screens-scholar.mjs`, `pictures*.mjs` | Interactive Scholar lessons, term search, and animated SVG diagrams |
| `glossary.mjs`, `glossary-ui.mjs`, `screens-glossary.mjs` | Glossary search, filters, and inline term popovers |
| `flashcards.mjs`, `flashcards-sets.mjs`, `cards-ui.mjs` | Flash card flip UI and saved/missed card sets |
| `presentation.mjs` | Shared SVG icons, scientific notation formatting, escaping, and labels |
| `storage.mjs`, `session.mjs`, `analytics.mjs`, `readiness.mjs`, `learning.mjs` | Browser-local persistence (`schema: 2`), session state, accuracy stats, and readiness |

### Stylesheets (`styles/*.css` → compiled to `styles.css`)

| Partial | Owns |
|---|---|
| `00-head.css` | Color tokens (light & dark), typography, radii (`14px`/`10px`/`1px`), and base reset |
| `10-chrome.css` | Sticky header, 4-pillar nav bar, footer, and mobile top-bar scroll behavior |
| `20-controls.css` | Buttons, segmented controls (`.seg`), custom checkboxes, switches, and tags |
| `30-dialog.css` | Settings `<dialog>`, confirmations, and term popovers |
| `40-screens.css` | Welcome, Home block cards, Practice/Learn/Exam hubs, Quiz sheet, and Results |
| `50-utilities.css` | Accessibility helpers, reduced-motion, and forced-colors overrides |
| `60-glossary.css` | Glossary search bar, A–Z jump bar, and definition cards |
| `70-scholar.css` & `80-pictures.css` | Scholar accordions, guided questions, and animated SVG diagrams |
