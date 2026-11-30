// Tests for Milestone 2 iPad ergonomics, accessibility, storage hygiene, and UI wiring (F8–F17).
// Inputs: site/dist/*.mjs, site/dist/index.html, and site/styles/*.css. Outputs: test results only.
// Run: node --test --experimental-test-isolation=none site/tests/ergonomics.test.mjs
// Network: none.
// Writes: none (reads source files and tests pure/in-memory helpers only).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { installStudyKeys, studyShortcutTarget } from '../faststart.mjs';
import * as screens from '../screens.mjs';

// Read a file relative to the site/ directory.
const readSite = rel => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('F8: Settings offline controls, SW status protocol, and fatal error recovery link', () => {
  const index = readSite('index.html');
  const app = readSite('app.mjs');
  assert.match(index, /<p id="offline-status" class="menu-status muted" role="status"><\/p>/);
  assert.match(index, /<button id="offline-fill" type="button">Download all for offline<\/button>/);
  assert.match(index, /<a id="refresh-app" class="menu-link" href="\.\/refresh\.html">Refresh app files<\/a>/);
  assert.match(app, /event\.target\.closest\('button:not\(#offline-fill\)'\)/);
  assert.match(app, /<button class="primary" id="reload-app">Reload<\/button><a class="link-button" href="\.\/refresh\.html">Refresh app files<\/a>/);
  assert.match(app, /askOfflineWorker\('offline-status'\)/);
  assert.match(app, /askOfflineWorker\('fill-all'\)/);
  assert.match(app, /new MessageChannel\(\)/);
  assert.match(app, /worker\.postMessage\(\{ type \}, \[ch\.port2\]\)/);
  // Verbatim SW expressions required by offline.test.mjs.
  assert.ok(app.includes("navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'})"));
  assert.ok(app.includes("if(fresh)tell({type:'stage',files:releaseFiles,build:Number(document.querySelector('meta[name=\"icf-build\"]')?.content)||0})"));
  assert.ok(app.includes("window.addEventListener('online',()=>tell({type:'fill'}))"));
  assert.ok(app.includes("postMessage({type:'activate'})"));
});

test('F9: online recovery resets shared.linkFailed and retries loadExtras()', () => {
  const app = readSite('app.mjs');
  assert.match(app, /window\.addEventListener\('online',\(\)=>\{shared\.linkFailed=false;if\(shared\.bank&&\(!shared\.glossary\|\|!shared\.scholar\)\)loadExtras\(\)\.catch\(\(\)=>\{\}\);\}\);/);
});

test('F10: Glossary and Scholar search filter in-place without calling full render()', () => {
  const gloss = readSite('glossary-ui.mjs');
  const scholar = readSite('scholar-ui.mjs');
  const glossInput = gloss.slice(gloss.indexOf('search.oninput='), gloss.indexOf('gloss-unit'));
  assert.match(glossInput, /createElement\('template'\)/);
  assert.doesNotMatch(glossInput, /\brender\(\)/, 'Glossary search must not call full render()');
  const scholarInput = scholar.slice(scholar.indexOf('search.oninput='), scholar.indexOf('scholar-unit'));
  assert.match(scholarInput, /createElement\('template'\)/);
  assert.doesNotMatch(scholarInput, /\brender\(\)/, 'Scholar search must not call full render()');
});

test('F11: iPad touch targets (>=44px) and Split-View dialog action wrapping', () => {
  const c30 = readSite('styles/30-components.css');
  const c40 = readSite('styles/40-screens.css');
  const c60 = readSite('styles/60-blocks-and-fixes.css');
  const c80 = readSite('styles/80-pictures.css');
  assert.match(c40, /\.exam-cell\{[^}]*min-height:44px/);
  assert.doesNotMatch(c60, /\.exam-cell\{@media \(min-width:641px\)\{min-height:44px\}\}/);
  assert.match(c30, /button\.tag\{min-height:44px/);
  assert.match(c30, /\.diag-row\{[^\n]*& >\.link-button\{justify-self:start;min-height:44px\}\}/);
  assert.match(c30, /@media \(max-width:420px\)\{flex-wrap:wrap;& >button\{flex:1 1 auto\}\}/);
  assert.match(c30, /a\.link-button\{display:inline-flex;align-items:center\}/);
  assert.match(c80, /\.scholar-also\{[^\n]*min-height:44px;padding:0\}/);
  assert.match(c80, /\.scholar-related\{[^\n]*min-height:44px;padding:0\}/);
  assert.match(c80, /\.scholar-review-term\{[^\n]*min-height:44px;padding:0/);
});

test('F12: mobile term sheet sets aria-modal="true" and gear menu closes on focusout', () => {
  const gloss = readSite('glossary-ui.mjs');
  const app = readSite('app.mjs');
  assert.match(gloss, /if\(phoneBars\(\)\)\{el\.classList\.add\('sheet'\);el\.setAttribute\('aria-modal','true'\);\}/);
  assert.match(app, /addEventListener\('focusout',closeMenuOnBlur\)/);
  assert.match(app, /!\$\('#tools-panel'\)\.contains\(next\)&&next!==\$\('#tools-toggle'\)/);
});

test('F13: cross-tab storage listener pauses active timers and guards pagehide without writing localStorage', () => {
  const app = readSite('app.mjs');
  assert.match(app, /const CROSS_TAB_KEYS=new Set\(\['session','exam','stats'\]\.map\(k=>APP\.storagePrefix\+k\)\);/);
  assert.match(app, /window\.addEventListener\('storage',event=>\{/);
  assert.match(app, /shared\.crossTabPaused=true;/);
  assert.match(app, /shared\.session=transition\(shared\.session,\{type:'pause'\}\)/);
  assert.match(app, /if\(!shared\.crossTabPaused\)examTick\(\);/);
  assert.match(app, /window\.addEventListener\('pagehide',\(\)=>\{if\(!shared\.crossTabPaused&&shared\.session\)\{/);
});

test('F14: transient storage notices clear on clean saves and resetLocalData clears all state', () => {
  const app = readSite('app.mjs');
  const flags = readSite('flags.mjs');
  assert.match(app, /export function clearTransientNotice\(\)/);
  assert.match(flags, /else clearTransientNotice\(\);/);
  for (const field of [
    'shared.crossTabPaused=false',
    'shared.scholarQuery=\'\'', 'shared.scholarReview=null', 'shared.scholarOpen={}',
    'shared.reviewOpen.clear()', 'shared.examOpen.clear()', 'shared.examAnnounced=null',
    'shared.setsView=null', 'shared.lastStudy=null', 'shared.attemptsGroup=null',
    'scholarHints.clear()', 'reviewHints.clear()', 'reviewDraft.clear()', "notice('')",
  ]) {
    assert.ok(flags.includes(field), `resetLocalData must reset ${field}`);
  }
});

test('F16: installStudyKeys triggers silent study shortcuts and respects guards', () => {
  const listeners = [];
  const prevDoc = globalThis.document;
  globalThis.document = { addEventListener: (type, fn) => { if (type === 'keydown') listeners.push(fn); } };
  try {
    const clicked = [];
    // Make a mock button that records clicks.
    const btn = id => ({ id, disabled: false, getAttribute: () => null, focus: () => {}, click: () => clicked.push(id) });
    const controls = { '#hint': btn('hint'), '[data-drop="source"]': btn('source'), '#flag-question': btn('flag'), '#previous': btn('prev'), '#next': btn('next') };
    const root = { querySelector: sel => controls[sel] || null };
    installStudyKeys(() => false, () => [], { active: () => true, root });
    // Dispatch a synthetic keydown event to the installed study-key handler and return whether default was prevented.
    const fire = (key, extra = {}) => {
      let prevented = false;
      listeners[0]({ key, defaultPrevented: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, repeat: false, target: { closest: () => null }, preventDefault: () => { prevented = true; }, ...extra });
      return prevented;
    };
    assert.equal(fire('h'), true);
    assert.equal(fire('S'), true);
    assert.equal(fire('f'), true);
    assert.equal(fire('ArrowLeft'), true);
    assert.equal(fire('ArrowRight'), true);
    assert.equal(fire('Enter'), true);
    assert.deepEqual(clicked, ['hint', 'source', 'flag', 'prev', 'next', 'next']);
    assert.equal(fire('Enter', { target: { closest: sel => sel.includes('button') ? {} : null } }), false, 'Enter on interactive control is not intercepted');
    assert.equal(fire('Enter', { shiftKey: true }), false, 'Shift+Enter is ignored');
    assert.equal(fire('ArrowRight', { shiftKey: true }), false, 'Shift+Arrow is ignored');
    assert.equal(fire('h', { ctrlKey: true }), false, 'Ctrl+H is ignored');
    assert.equal(fire('h', { target: { closest: () => ({}) } }), false, 'typing target is ignored');
    assert.equal(studyShortcutTarget('toString', root), null, 'prototype keys return null');
    assert.equal(studyShortcutTarget('__proto__', root), null, 'prototype keys return null');
  } finally {
    globalThis.document = prevDoc;
  }
});

test('Scholar Unit Review calls fitPictures() on render and on window resize', () => {
  const scholarUi = readSite('scholar-ui.mjs');
  const reviewFn = scholarUi.slice(scholarUi.indexOf('function renderScholarReview('), scholarUi.indexOf('function bindArrange('));
  assert.match(reviewFn, /holdScholarHeights\(item,qn\);\s*if\(item\.picture\)fitPictures\(item\);/);
  const resizeLine = scholarUi.slice(scholarUi.indexOf("window.addEventListener('resize'"), scholarUi.indexOf('function fitPicture('));
  assert.match(resizeLine, /shared\.scholarReview\?shared\.scholarReview\.deck\[shared\.scholarReview\.k\]\?\.item:/);
  assert.match(resizeLine, /if\(it\?\.picture\)fitPictures\(it\);/);
});

test('F17: module ownership and unused internal exports cleaned up', () => {
  const studyUi = readSite('study-ui.mjs');
  const scholarUi = readSite('scholar-ui.mjs');
  const nav = readSite('nav.mjs');
  const examUi = readSite('exam-ui.mjs');
  assert.doesNotMatch(studyUi, /function holdScholarHeights/);
  assert.match(scholarUi, /export function holdScholarHeights\(item,qn\)/);
  assert.match(nav, /export function keepScroll\(run\)/);
  assert.doesNotMatch(examUi, /export\s*\{[^}]*keepScroll|export function keepScroll/);
  for (const name of ['exampleHtml', 'poolKindControl', 'modeCards', 'REPLACING_NOTE', 'entryTerms', 'IN_MISSED']) {
    assert.equal(screens[name], undefined, `screens.mjs must not re-export unused ${name}`);
  }
});
