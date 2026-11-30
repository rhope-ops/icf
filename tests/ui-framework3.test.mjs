// 2.1.72 UI batch (the owner, 2026-11-16): quiz start placement, Source and Flag on a reviewed miss, the term pop-up
// summary with More and Save, and saved cards by block. The header logo and stem links are tested in
// cosmic-theme.test.mjs and glossary-exam.test.mjs; click wiring and placement are checked in scripts/screen_walk.mjs.
// Inputs: the app sources, styles.css and the screens and glossary modules.
// Run: node --test site/tests/ui-framework3.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { appSource, screensSource } from './fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as screens from '../screens.mjs';
import * as engine from '../engine.mjs';
import * as flashcards from '../flashcards.mjs';
import {restoreGlossary, popover} from '../glossary.mjs';
import {pool, blocks} from './fixtures.mjs';

const dist = new URL('../', import.meta.url);
// Read a file of site/dist as text.
const read = name => readFileSync(new URL(name, dist), 'utf8');
const app = appSource(), css = read('styles.css');
// A synthetic bank of n questions.
const bank = (n = 3) => ({schema: 1, version: 'synthetic', blocks, questions: pool(n)});
// The study screen HTML for a bank and session, with a fixed Source drop-down.
const study = (b, s, extra = {}) => screens.studyHtml({session: s, bank: b, box: null, source: () => '<div class="drop drop-source">excerpts</div>', isFlagged: () => false, ...extra});

test('quiz start places the question: wide screens centre the sheet through Back/Next on entry (2.1.72)', () => {
  // Entry into the question screen (Start, Retry, Practice, Glossary pools, Study resume) runs through render(): phones
  // keep positionStudyQuestion, wide screens now also centre the sheet, at once rather than smoothly.
  assert.ok(app.includes("positionStudyQuestion();\n    if (oldScreen !== 'study') centreSheet('.q-sheet','.question-actions',{instant:true});"));
  assert.match(app, /function centreSheet\(first, last, \{cover = headerHeight\(\), instant = false\} = \{\}\)/);
  assert.match(app, /behavior:instant\|\|window\.matchMedia\('\(prefers-reduced-motion: reduce\)'\)\.matches\?'instant':'smooth'/);
  assert.equal(screens.repositionStudy({screen: 'mode'}, {step: 'study', question: 'Q1', appearance: '1'}), true, 'entry from Mode');
  assert.equal(screens.repositionStudy({screen: 'results'}, {step: 'study', question: 'Q1', appearance: '1'}), true, 'Retry');
  // A tall sheet starts under the bars; a short one is centred in the space under them.
  assert.equal(screens.centredScroll({top: 500, bottom: 1400, scrollY: 0, coverTop: 100, viewHeight: 800, maxScroll: 2000}), 392);
  assert.equal(screens.centredScroll({top: 500, bottom: 900, scrollY: 0, coverTop: 100, viewHeight: 800, maxScroll: 2000}), 250);
});

test('Back to a missed question keeps the held Source row and Flag; a reviewed correct one keeps the excerpts (2.1.72)', () => {
  const b = bank();
  let s = engine.start(b.questions, {version: b.version, mode: 'Unassisted'});
  const q = s.questions[0], wrong = q.answers.find(a => a.id !== q.correctAnswerId);
  s = engine.transition(s, {type: 'answer', id: wrong.id});
  const live = study(b, s, {box: {key: q.id, saved: false}});
  s = engine.transition(s, {type: 'next'});
  s = engine.transition(s, {type: 'previous'});
  assert.equal(s.viewIndex, 0, 'reviewing the missed appearance');
  const back = study(b, s, {box: {key: q.id, saved: false}});
  for (const html of [live, back]) {
    assert.match(html, /<p class="excerpt-held"><span class="label">Source · held<span class="held-more"> until review<\/span><\/span><\/p><button type="button" class="flag-btn" id="flag-question"/);
    assert.match(html, /id="save-question"/);
  }
  // A correct appearance seen again keeps its excerpts and Flag.
  let c = engine.start(b.questions, {version: b.version, mode: 'Unassisted'});
  c = engine.transition(c, {type: 'answer', id: c.questions[0].correctAnswerId});
  c = engine.transition(engine.transition(c, {type: 'next'}), {type: 'previous'});
  assert.match(study(b, c), /drop-source[^]*id="flag-question"/);
});

test('term pop-up: a one-sentence summary, More for the rest, and Save beside the close button (2.1.72)', () => {
  assert.deepEqual(screens.splitSummary('A DNS record. It maps names. More here.'), ['A DNS record.', 'It maps names. More here.']);
  assert.deepEqual(screens.splitSummary('A U.S. defense standard for processes.'), ['A U.S. defense standard for processes.', '']);
  const entry = {id: 'e1', term: 'Zone', short: 'A part of the namespace. It holds records.', excerpts: [], aliases: [], related: []};
  const content = {title: 'Zone', expansion: null, entry, see: []};
  const save = '<button type="button" class="flag-btn save-btn" id="term-pop-save" data-save-card="B4-U1-Q001" aria-label="Save as a flash card" title="Save as a flash card" aria-pressed="false"></button>';
  const short = screens.termPopoverHtml(content, {save});
  assert.match(short, /<h2 id="term-pop-title">Zone<\/h2><button type="button" class="flag-btn save-btn" id="term-pop-save"[^>]*><\/button><button type="button" class="small" id="term-pop-close" aria-label="Close">✕<\/button>/);
  assert.match(short, /<p class="pop-summary">A part of the namespace\.<\/p><button type="button" class="link-button" id="term-pop-more">More<\/button>/);
  assert.doesNotMatch(short, /It holds records/);
  const more = screens.termPopoverHtml(content, {more: true, save});
  assert.match(more, /<p class="pop-summary">A part of the namespace\. It holds records\.<\/p>/);
  assert.doesNotMatch(more, /term-pop-more/);
  // One sentence and no excerpts: nothing to expand. No card: no Save.
  assert.doesNotMatch(screens.termPopoverHtml({...content, entry: {...entry, short: 'One line.'}}), /term-pop-more|term-pop-save/);
  // Real glossary: an acronym opens its full entry (no limited pop-up any more).
  const g = restoreGlossary(JSON.parse(read('glossary.json')));
  const acr = Object.keys(g.acronyms).find(a => Object.values(g.acronyms[a].blocks).some(v => v.entry));
  const block = Number(Object.entries(g.acronyms[acr].blocks).find(([, v]) => v.entry)[0]);
  assert.ok(popover(g, `acr:${acr}`, {block}).entry, 'acronym pop-ups show the entry');
  // The pop-up and every other Save on the page share one state: one toggle writes Manual and updates them all.
  assert.match(app, /function toggleManual\(card\)\{/);
  assert.match(app, /document\.querySelectorAll\(`\[data-save-card="\$\{CSS\.escape\(cardKey\(card\)\)\}"\]`\)\.forEach\(b=>\{b\.setAttribute\('aria-pressed',String\(saved\)\)/);
  assert.match(app, /const card=content\.entry\?cardForQuestion\(catalogCards\(\),content\.entry\.sourceId\):null;/);
  assert.match(app, /el\.querySelector\('#term-pop-save'\)\.onclick=\(\)=>\{const text=toggleManual\(card\);/);
  assert.ok(css.includes('& .small,& .save-btn{min-height:44px;width:44px;height:44px;padding:0;margin:0;flex:0 0 44px}'), '44 px targets');
});

test('saved cards by block: a block filter (current block by default, All blocks), headings per block (2.1.72)', () => {
  const catalog = [{questionId: 'B1-U1-Q001', term: 'Alpha', definition: 'a', block: 1, units: [1]}, {questionId: 'B4-U2-Q002', term: 'Delta', definition: 'd', block: 4, units: [2]},
    {questionId: 'B4-U3-Q003', term: 'Echo', definition: 'e', block: 4, units: [3]}];
  let lib = flashcards.restoreCardSets();
  for (const c of catalog) lib = flashcards.addCardToSet(lib, flashcards.MANUAL_ID, c);
  const manual = lib.sets.find(s => s.id === flashcards.MANUAL_ID);
  assert.equal(lib.schema, 3, 'the stored schema is unchanged');
  assert.deepEqual(flashcards.cardsInSet(manual, catalog, 4).map(c => c.term), ['Delta', 'Echo']);
  assert.deepEqual(flashcards.cardsInSet(manual, catalog, 1).map(c => c.term), ['Alpha']);
  assert.equal(flashcards.cardsInSet(manual, catalog, flashcards.ALL_BLOCKS).length, 3);
  assert.equal(flashcards.cardsInSet(manual, catalog).length, 3, 'default: every block');
  assert.equal(flashcards.cardBlock('B12-U1-Q1'), 12);
  const blocksList = [{id: 1, title: 'One'}, {id: 4, title: 'Four'}];
  const html = flashcards.savedSetsHtml(lib, catalog, {blocks: blocksList, block: 4});
  assert.match(html, /<select id="sets-block"><option value="all">All blocks<\/option><option value="1">Block 1 · One<\/option><option value="4" selected>Block 4 · Four<\/option><\/select>/);
  assert.match(html, /2 cards in Block 4/);
  assert.match(html, /<h3 class="label set-block">Block 4<\/h3><ul><li><span>Delta/);
  assert.doesNotMatch(html, /Alpha/);
  const all = flashcards.savedSetsHtml(lib, catalog, {blocks: blocksList, block: flashcards.ALL_BLOCKS});
  assert.match(all, /<option value="all" selected>All blocks/);
  assert.ok(all.indexOf('>Block 1</h3>') < all.indexOf('>Block 4</h3>'), 'one heading per block, in block order');
  assert.match(all, /3 cards in all blocks/);
  assert.equal(flashcards.setsBlockValue('all'), flashcards.ALL_BLOCKS);assert.equal(flashcards.setsBlockValue('4'), 4);
  // Card setup: the same filter above the set rows; counts follow it.
  const setup = screens.cardsSetupHtml({block: {id: 4, title: 'Four', units: []}, blocks: blocksList, library: lib, pickSetId: null, catalog, units: [], counts: {all: '', units: {}}, setsBlock: 1});
  assert.match(setup, /<select id="setup-sets-block">[^]*<option value="1" selected>/);
  assert.match(setup, /<strong>Manual<\/strong>[^]*?1 card</);
  // The app: default = the current block; a choice holds while that block stays current; Study set uses the view.
  assert.match(app, /const setsGroup = \(\) => shared\.setsView && shared\.setsView\.for === shared\.groupId \? shared\.setsView\.value : shared\.groupId \?\? ALL_BLOCKS;/);
  assert.match(app, /const cards = cardsInSet\(set,catalog,setsGroup\(\)\);/);
  assert.match(app, /cardsInSet\(shared\.cardSets\.sets\.find\(set => set\.id === shared\.pickSetId\),catalogCards\(\),setsGroup\(\)\)/);
});

test('question Source panel: list excerpts show a heading and real lists, as the glossary does (2.1.72)', async () => {
  const {excerptHtml} = await import('../reader.mjs');
  const {validateLinks} = await import('../sources.mjs');
  const {excerptBody} = await import('../presentation.mjs');
  const row = {doc: 'D', page: 3, label: 'Block Text', text: 'Patch Management\n• Test patches\n◦ in a lab\n• Deploy', blocks: [{p: 'Patch Management'}, {ul: [{t: 'Test patches', sub: ['in a lab']}, {t: 'Deploy'}]}]};
  const html = excerptHtml([row]);
  assert.match(html, /<blockquote><p class="excerpt-head">Patch Management<\/p><ul><li>Test patches<ul><li>in a lab<\/li><\/ul><\/li><li>Deploy<\/li><\/ul><\/blockquote>/);
  assert.doesNotMatch(html, /•|◦/);
  // A full sentence above a list is a paragraph, not a heading; a row without blocks is one paragraph of its text.
  assert.equal(excerptBody({blocks: [{p: 'It checks the cable.'}, {ul: [{t: 'x'}]}]}), '<p>It checks the cable.</p><ul><li>x</li></ul>');
  assert.equal(excerptHtml([{doc: 'D', page: 1, label: 'Block Text', text: 'Plain & short.'}]).match(/<blockquote>.*?<\/blockquote>/)[0], '<blockquote><p>Plain &amp; short.</p></blockquote>');
  // One renderer: the glossary screens use the same function.
  assert.match(screensSource(), /excerptBody \} from '\.\/presentation\.mjs'/);
  assert.doesNotMatch(screensSource(), /const excerptBody/);
  // The served asset: every list excerpt carries blocks; text is unchanged (the blind-pass ledger hashes it).
  const links = validateLinks(JSON.parse(read('source-links.json')));
  const rows = Object.values(links.links).flat(), listed = rows.filter(r => /[•◦]/.test(r.text));
  assert.ok(listed.length > 100 && listed.every(r => Array.isArray(r.blocks)), 'list excerpts have blocks');
  assert.ok(rows.every(r => !/[•◦]/.test(excerptBody(r))), 'no bullet characters in the rendered Source text');
  const bad = structuredClone(links); Object.values(bad.links)[0][0].blocks = [{ul: []}];
  assert.throws(() => validateLinks(bad), /could not be read/);
  assert.match(css, /\.excerpt-head\{font-weight:700/);
});
