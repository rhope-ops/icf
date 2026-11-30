// 2.1.22 UI batch (the owner, 2026-11-10): one pool warning under the size toggle, red per-unit counts on the practice test,
// Standard and Hard glossary pools, working See links, exam flag toast, no "Latest session results" while reviewing,
// and the In Missed tag on cap-trimmed boxes. Click wiring is in scripts/screen_walk.mjs.
// Inputs: the app sources and the screens and glossary modules.
// Run: node --test site/tests/ui-batch.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { appSource, loadBank, pool, blocks } from './fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as screens from '../screens.mjs';
import {unitChoices} from '../presentation.mjs';
import {restoreGlossary, popover} from '../glossary.mjs';
import {offEntries} from './expected-counts.mjs';

const dist = new URL('../', import.meta.url);
const css = readFileSync(new URL('styles.css', dist), 'utf8'), app = appSource();
// A synthetic bank of n questions.
const bank = (n = 3) => ({schema: 2, version: 'synthetic', blocks, questions: pool(n)});

test('Questions setup: no warning under the units; the pool warning sits under the size toggle', () => {
  const html = screens.questionsSetupHtml({block: blocks[0], mode: 'Assisted', units: [], counts: {all: '0 questions', units: {}}, dynamic: false, pool: {kind: 'random', size: 30, n: 0, empty: screens.NO_UNITS}});
  assert.doesNotMatch(html, /eligible-count/);
  assert.equal((html.match(/You must select at least 1 unit\./g) || []).length, 1);
  assert.match(html, /<fieldset id="pool-size"[^]*<\/div><p class="pool-note">You must select at least 1 unit\.<\/p><\/div><\/fieldset>/);
  assert.match(css, /\.pool-row\{display:flex;flex-direction:column;align-items:flex-start;gap:8px\}/);
  assert.doesNotMatch(app, /#eligible-count'\)\.textContent=!units\.length/);
});

test('Practice quiz (was Practice test until 2.2.0): available marked questions per unit in red (bad tone)', () => {
  const counts = {all: '3', units: {[blocks[0].units[0].id]: 2, [blocks[0].units[1].id]: 1}};
  const html = screens.practiceSetupHtml({block: blocks[0], quizScope: 'units', units: [], mode: 'Unassisted', poolSize: 'all', available: 3, replacing: false, counts});
  assert.match(html, /<span class="mono unit-count" data-tone="bad" data-count="all">3<\/span>/);
  assert.match(html, new RegExp(`data-tone="bad" data-count="${blocks[0].units[0].id}">2<`));
  assert.match(css, /& >\.mono\{color:var\(--muted\);margin-left:auto;white-space:nowrap;&\[data-tone\]\{color:var\(--tone\);font-weight:700\}\}/);
  assert.doesNotMatch(unitChoices(blocks[0], [], 'unit', counts), /data-tone|unit-count/, 'Questions setup counts stay muted');
});

test('Glossary entry: Standard and Hard pool buttons with their own counts; Hard in gold; none at 0', () => {
  const raw = JSON.parse(readFileSync(new URL('glossary.json', dist), 'utf8')), g = restoreGlossary(raw);
  const entry = g.entries[0], block = {id: entry.block ?? 4, title: 'B', units: [{id: entry.unit, title: 'U'}]};
  // The glossary screen HTML for an open entry, with the given question counts.
  const html = n => screens.glossaryHtml({block, g, list: [entry], query: '', unit: 0, entry, questionCount: () => n});
  let out = html({standard: 13, hard: 11});
  assert.match(out, /<div class="actions gloss-pools"><button id="gloss-questions" class="primary">Standard questions with this term \(13\)<\/button><button id="gloss-hard-questions" class="primary" data-tone="gold">Hard questions with this term \(11\)<\/button><\/div>/);
  out = html({standard: 4, hard: 0});
  assert.match(out, /id="gloss-questions"/); assert.doesNotMatch(out, /gloss-hard-questions/);
  assert.doesNotMatch(html({standard: 0, hard: 0}), /gloss-pools|gloss-questions/);
});

test('every acronym See link names an existing entry, and its popover opens', () => {
  const g = restoreGlossary(JSON.parse(readFileSync(new URL('glossary.json', dist), 'utf8')));
  let n = 0;
  // Block scope (the owner, 2026-11-11, decision 7): See entries are listed per block and open only in that block.
  for (const [acr, a] of Object.entries(g.acronyms)) for (const [block, v] of Object.entries(a.blocks)) for (const id of v.see) {
    n++; assert.ok(g.byId.has(id), `${acr} → ${id}`); assert.equal(popover(g, id, {block})?.entry?.id, id);
    assert.equal(g.byId.get(id).block, Number(block), `${acr} ${block} → ${id}`);
  }
  assert.ok(n > 0);
  assert.deepEqual(popover(g, 'acr:DNS', {block: 4}).see.map(e => e.id), g.acronyms.DNS.blocks['4'].see);
  // The See button is removed with the old popover: the next popover anchors to the link that opened the first one,
  // in the same block.
  assert.match(app, /el\.querySelectorAll\('\[data-term\]'\)\.forEach\(b=>b\.onclick=\(\)=>openTermPop\(termAnchor\(shared\.termPop\?\.from\)\|\|button,\{phase,ref:b\.dataset\.term,block\}\)\)/);
});

test('decision 7: a term link opens only entries of its own block; each openTermPop call names the block', () => {
  const g = restoreGlossary(JSON.parse(readFileSync(new URL('glossary.json', dist), 'utf8')));
  const b4 = g.entries.find(e => e.block === 4), b5 = g.entries.find(e => e.block === 5);
  assert.equal(popover(g, b4.id, {block: 4})?.entry?.id, b4.id);
  assert.equal(popover(g, b4.id, {block: 5}), null, 'a Block 4 entry does not open from a Block 5 link');
  assert.equal(popover(g, b5.id, {block: 4}), null);
  const both = Object.entries(g.acronyms).find(([, a]) => a.blocks['4']?.entry && a.blocks['5']);
  assert.ok(both, 'an acronym used in both blocks with a Block 4 entry');
  assert.equal(popover(g, `acr:${both[0]}`, {block: 5}).entry?.id ?? null, both[1].blocks['5'].entry);
  assert.equal(popover(g, 'acr:NOPE', {block: 4}), null);
  // Every call passes a block (the default, blockId, is the Glossary screen's block).
  const calls = app.match(/openTermPop\([^;]*?\{phase[^}]*\}/g);
  assert.ok(calls.length >= 7);
  for (const c of calls) assert.match(c, /block/, c);
  // restoreGlossary stays strict about the per-block acronym shape.
  const raw = JSON.parse(readFileSync(new URL('glossary.json', dist), 'utf8'));
  const acr = Object.keys(raw.acronyms)[0], bad = v => restoreGlossary({...raw, acronyms: {...raw.acronyms, [acr]: v}});
  assert.equal(bad({expansion: 'X', entry: null, see: []}), null, 'the pre-2026-11-11 global shape is rejected');
  assert.equal(bad({expansion: 'X', blocks: {'4': {entry: b5.id, see: []}}}), null, 'an entry of another block is rejected');
  assert.equal(bad({expansion: 'X', blocks: {'4': {entry: 'no-such-entry', see: []}}}), null);
  assert.equal(bad({expansion: 'X', blocks: {four: {entry: null, see: []}}}), null);
  assert.ok(bad({expansion: 'X', blocks: {'4': {entry: b4.id, see: []}}}));
});

test('exam flag flashes the SAVE toast: Question flagged / Flag removed', () => {
  assert.match(app, /if\(event\.type==='flag'&&shared\.step==='exam'\)flashToast\(shared\.exam\.flagged\.includes\(shared\.exam\.pool\[shared\.exam\.index\]\)\?'Question flagged':'Flag removed'/);
  assert.match(app, /function flashToast\(text,row\)\{/);
});

test('marked review has no Latest session results button', () => {
  const b = bank();
  const html = screens.missedReviewHtml({bank: b, review: {version: b.version, ids: [b.questions[0].id], index: 0}, understanding: {}, source: () => '', isFlagged: () => false});
  assert.doesNotMatch(html, /last-results|Latest session results/);
});

test('Administrator decision 9a (2026-11-11): saved ids of the three restored Block 5 card terms keep their cards', async () => {
  const {restoreBookmarks, entryForCard} = await import('../glossary.mjs');
  const g = restoreGlossary(JSON.parse(readFileSync(new URL('glossary.json', dist), 'utf8')));
  const served = loadBank().questions;
  // Block 5 new bank, 2026-11-15: the three restored cards (B5-U3-Q003, B5-U3-Q006, B5-U3-Q014) left with the old bank.
  // What still applies: an old saved id opens the Block 5 entry of the same term, whose card is a served Block 5 card
  // (Group Policy Object and Proxy Server keep their "-b5" ids; the ACL entry is now Access Control List), never a
  // Block 4 entry, and the Block 4 entries with the same terms keep their ids.
  // Block 5 spec 3 bank, 2026-11-16: no Block 5 Group Policy Object entry is served, so that old id drops (never Block 4).
  assert.deepEqual(restoreBookmarks(['group-policy-configuration-set'], g), []);
  // Block 4 spec 3 bank, 2026-11-19: the Block 4 Proxy Server term left, so the Block 5 entry takes the plain id.
  const moved = {'proxy-outbound-control': ['proxy-server', 'Proxy Server'],
    'building-an-access-control-list-acl': ['access-control-list', 'Access Control List']};
  for (const [old, [id, term]] of Object.entries(moved)) {
    assert.ok(!g.byId.has(old), old);
    // A redirect to an entry that data/publication/disabled.json takes off drops the saved id, like any unknown one.
    if (offEntries.has(id)) { assert.deepEqual(restoreBookmarks([old], g), [], old); continue; }
    assert.deepEqual(restoreBookmarks([old], g), [id], old);
    const e = g.byId.get(id), q = served.find(x => x.id === e.sourceId);
    assert.equal(e.term, term); assert.equal(e.block, 5);
    assert.ok(q && q.block === 5 && !q.studyMode, `${id}: its card ${e.sourceId} is a served Block 5 card`);
    assert.equal(entryForCard(g, {questionId: e.sourceId}), e);
  }
  // The Block 4 entries with the same terms keep their ids.
  // Block 4 spec 3 bank, 2026-11-19: no Block 4 Group Policy Object or Proxy Server entry is served any more, so no entry of
  // either term is a Block 4 entry, and the old Block 5 id follows to the plain one.
  for (const term of ['Group Policy Object', 'Proxy Server']) assert.ok(!g.entries.some(e => e.term === term && e.block === 4), term);
  if (!offEntries.has('proxy-server')) assert.deepEqual(restoreBookmarks(['proxy-server-b5'], g), ['proxy-server']);
});

// 2.1.68 (the owner, 2026-11-15: "fix"): an empty Glossary list says what to do next instead of only "0 terms".
test('Glossary list with no result: a hint, with the unit advice only when a unit is selected', () => {
  const raw = JSON.parse(readFileSync(new URL('glossary.json', dist), 'utf8')), g = restoreGlossary(raw);
  const entry = g.entries[0], block = {id: entry.block ?? 4, title: 'B', units: [{id: entry.unit, title: 'U'}]};
  // The glossary screen HTML for a list of entries and a unit filter, with a search that matches nothing.
  const html = (list, unit) => screens.glossaryHtml({block, g, list, query: 'zzzz', unit, entry: null, questionCount: () => ({standard: 0, hard: 0})});
  assert.match(html([], 0), /<p class="status count" role="status">0 terms<\/p>\s*<div class="gloss-list"><p class="muted gloss-empty">No terms match\. Try a shorter word\.<\/p><\/div>/);
  assert.match(html([], entry.unit), /No terms match\. Try a shorter word, or choose All units\.<\/p>/);
  assert.doesNotMatch(html([entry], 0), /gloss-empty/);
});
