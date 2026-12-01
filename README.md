![ICF: Intro to Cyber Fundamentals Companion](docs/assets/icf-social-preview.png)

# ICF Companion
Source of the ICF Companion, a browser-local study game for new USAF IT personnel, published to the public Site rhope-ops/icf.

**Intro to Cyber Fundamentals Companion**

ICF Companion is a study game for new USAF IT personnel. It runs in the browser on the person's own device. Open the live site at [icf-companion.pages.dev](https://icf-companion.pages.dev/).

---

### 🔺 Summary

<table>
<tr><td><b>Live site:</b></td><td><a href="https://icf-companion.pages.dev/">icf-companion.pages.dev</a>, served by Cloudflare Pages from the root of the main branch</td></tr>
<tr><td><b>Browser-local:</b></td><td>the study game runs in the browser</td></tr>
<tr><td><b>Single repository:</b></td><td><code>rhope-ops/icf</code> is the one active repository; it has no dependency on the archived source repository</td></tr>
<tr><td><b>Zero dependencies:</b></td><td>zero third-party npm packages and zero Python scripts</td></tr>
<tr><td><b>Node:</b></td><td>Node 20 or Node 22 only</td></tr>
<tr><td><b>Editable:</b></td><td>content is in JSON sources; the Administrator edits it in GitHub or on a local machine</td></tr>
</table>

> Have concerns? Speak with the Administrator.

---

### 🔺 How it works

<kbd>Edit sources</kbd> → <kbd>Lint</kbd> → <kbd>Build</kbd> → <kbd>Test</kbd> → <kbd><b>Publish</b></kbd>

- **Sources:** the repository holds the editable content sources, modular CSS, build and lint scripts, and unit tests.
- **Build:** a deterministic builder compiles the sources into the root site assets and the hashed imports. The CSS partials in `styles/` compile into `styles.css`.
- **Publish:** Cloudflare Pages serves the compiled root site assets. `.assetsignore` keeps source, script, style, test, config, doc, and CI files off the CDN.
- **Automation:** the workflow `.github/workflows/build.yml` runs the linter, the builder, and the tests, and commits the root assets.

---

### 🔺 Limitations

- The repository requires Node 20 or Node 22.
- Build and test use no third-party npm packages and no Python scripts.
- Only the Administrator changes content, `config/site.json`, and releases. The procedures are in `HANDOVER.md`.

---

### 🔺 Local Commands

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

---

### 🔺 Administrator Procedures

Open [HANDOVER.md](HANDOVER.md) for all Administrator procedures:
- Edit questions, excerpts, Scholar lessons, Glossary entries, and acronyms in GitHub or locally.
- Hide or restore items with `content/disabled.json`.
- Swap active Exam questions with reserve items.
- Update `siteUrl`, `beaconToken`, and the 3 self-referential URL questions in `config/site.json`.
- Cut or roll back a Cloudflare Pages release.

---

### 🔺 Safety

- **Source stays off the CDN:** `.assetsignore` excludes source, script, style, test, config, doc, and CI files from Cloudflare Pages.
- **Zero build drift:** run `npm run build` again before you commit. `git status --short` must show only the changes you meant to make.
- **Rollback:** `sw.js` accepts any valid manifest hash on rollback, so a rollback does not lock returning browsers on a newer cache floor.

---

### 🔺 Files

| Directory or File | Purpose |
|---|---|
| `config/site.json` | Site version, URL, analytics beacon token, and self-referential question IDs |
| `content/` | Editable JSON sources for questions, excerpts, Scholar lessons, Glossary, acronyms, and disabled IDs |
| `styles/` | Modular CSS partials compiled into `styles.css` |
| `scripts/lint.mjs` | Content, Exam-form, Scholar animation, and hygiene linter |
| `scripts/build.mjs` | Deterministic builder for root site assets and hashed imports |
| `tests/` | Node unit test suite (`node --test`) |
| `docs/assets/icf-social-preview.png` | The social preview card of this README (not served by the site) |
| `.assetsignore` | Excludes source, script, style, test, config, doc, and CI files from Cloudflare Pages CDN |
| `.github/workflows/build.yml` | Automated lint, build, test, and root asset commit workflow |
| `HANDOVER.md` | Step-by-step Administrator runbook for content edits, config changes, releases, and rollbacks |
