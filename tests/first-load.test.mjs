// First-load budget (study-app-gaps plan, step 1; the owner, 2026-11-18): what a first visit downloads before the
// first screen stays small. Inputs: the files in site/dist. Outputs: test results only. Run: node --test site/tests/first-load.test.mjs
// Network: none
// Writes: none
// Credentials: none
import { appSource } from './fixtures.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const dist = new URL('../', import.meta.url);
// text: a Site file as a string.
const text = name => readFileSync(new URL(name, dist), 'utf8');
// Gzip bytes of the start files (page, styles, compact questions.json catalog, static JS modules).
const START_BUDGET_BYTES = 570_000;

// startFiles: the page, its style sheet, the compact question catalog and every module app.mjs imports statically.
function startFiles() {
  const seen = new Set(['index.html', 'styles.css', 'questions.json']), queue = ['app.mjs'];
  while (queue.length) {
    const name = queue.pop();
    if (seen.has(name)) continue;
    seen.add(name);
    for (const m of text(name).matchAll(/from\s*'\.\/([\w.-]+\.mjs)'/g)) queue.push(m[1]);
  }
  return [...seen];
}

test('the start files stay well within the first-load budget with compact questions.json', () => {
  const sizes = startFiles().map(name => [name, gzipSync(readFileSync(new URL(name, dist))).length]);
  const total = sizes.reduce((sum, [, bytes]) => sum + bytes, 0);
  if (total > START_BUDGET_BYTES && process.env.ICF_LOOK_WARN === '1') {
    console.log(`WARN look test "first-load budget": the start files are ${total} gzip bytes (limit ${START_BUDGET_BYTES})`);
    return;
  }
  assert.ok(total <= START_BUDGET_BYTES, `start files are ${total} gzip bytes (limit ${START_BUDGET_BYTES}): ${sizes.sort((a, b) => b[1] - a[1]).slice(0, 4).map(s => s.join(' ')).join(', ')}`);
  const catalog = JSON.parse(text('questions.json'));
  assert.equal(catalog.schema, 2);
  assert.deepEqual(catalog.questions, [], 'questions.json is a compact catalog without full question bodies');
  assert.equal('textDictionary' in catalog, false, 'no textDictionary');
  assert.equal('migrationVersions' in catalog, false, 'no migrationVersions');
});

test('the glossary, Scholar index and per-block question files load lazily after the first screen', () => {
  const app = appSource(), from = app.indexOf("bank=validateBank(withFeatures(await fetchJson('./questions.json')))"), to = app.indexOf('render();loadExtras()');
  assert.ok(from > 0 && to > from, 'the start block runs from the question file to render();loadExtras()');
  const start = app.slice(from, to);
  assert.doesNotMatch(start, /glossary\.json|scholar\.json|await loadScholarBlock/);
  assert.match(app, /async function loadExtras\(\)\{[^}]*loadGlossary\(\)[^}]*scholar\.json/);
  for (const b of [1, 2, 3, 4, 5]) {
    assert.ok(!startFiles().includes(`questions-B${b}.json`), `questions-B${b}.json is not a start file`);
    assert.ok(existsSync(new URL(`questions-B${b}.json`, dist)), `questions-B${b}.json exists`);
  }
});

test('migrations.json, storage-migrate.mjs and cards.json are retired from site/dist and app code', () => {
  for (const retired of ['migrations.json', 'storage-migrate.mjs', 'cards.json']) {
    assert.equal(existsSync(new URL(retired, dist)), false, `${retired} is deleted`);
    assert.ok(!startFiles().includes(retired), `${retired} is not a start file`);
  }
  const app = appSource();
  assert.doesNotMatch(app, /migrations\.json|storage-migrate\.mjs|cards\.json|withMigrations/);
});
