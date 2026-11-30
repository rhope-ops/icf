// Stage 4.2 (fleet v2, 2026-11-23): focus goes back where it came from after a dialog, and the pinned question keeps
// the answers in view. Source checks, as the app modules need a browser page to run.
// Inputs: site/dist/nav.mjs, app.mjs and styles.css. Outputs: test results. Run: node --test site/tests/focus-return.test.mjs
// Network: none
// Writes: none
// Credentials: none
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

// The text of one Site file.
const read = name => readFile(new URL(`../${name}`, import.meta.url), 'utf8');
const [nav, app, css] = await Promise.all([read('nav.mjs'), read('app.mjs'), read('styles.css')]);

test('a dialog remembers its opener only when it opens, and every close returns focus', () => {
  assert.match(nav, /if \(!dialog\.open\) \{ opener = document\.activeElement; dialog\.showModal\(\); \}/);
  assert.match(app, /dialog\.addEventListener\('close', \(\) => \{ returnDialogFocus\(\);/);
  const fn = nav.slice(nav.indexOf('export function returnDialogFocus'), nav.indexOf('// In-app confirmation'));
  assert.match(fn, /closest\?\.\('#tools-panel'\)\?\.hidden/, 'a menu item in the closed gear menu returns focus to the gear button');
  assert.match(fn, /\$\('#tools-toggle'\)/);
  assert.match(fn, /isConnected/, 'a control that the screen change removed is not focused');
  assert.match(fn, /focusHeading\(target\)/, 'else the screen heading');
  assert.match(fn, /if \(now && now !== document\.body && now\.isConnected && !dialog\.contains\(now\)\) return;/,
    'a dialog action that moved focus (the exam jump to the question) keeps it');
});

test('Escape closes the gear menu and puts focus on the gear button', () => {
  assert.match(app, /event\.key==='Escape'&&tools\.isOpen\(\)\)\{tools\.close\(\);\$\('#tools-toggle'\)\.focus\(\{preventScroll:true\}\);/);
});

test('the pinned question is at most 28vh and scrolls inside; the pin is off at 560 px high or less', () => {
  const rule = css.match(/html\[data-pin-question="true"\]:not\(\[data-exam="live"\]\) \.q-sheet > \.question-focus\{[^\n]*\n[^\n]*/)?.[0] || '';
  assert.match(rule, /position:sticky;[^}]*max-height:28vh;overflow-y:auto/);
  assert.match(rule, /@media \(max-height:560px\)\{position:static;max-height:none;overflow-y:visible\}/);
});

test('renderWithFocus keeps focus on the same control by id, or by name and value; else the heading', async () => {
  const fn = nav.slice(nav.indexOf('export function renderWithFocus'), nav.indexOf('// In-app confirmation'));
  assert.match(fn, /from\.id \? `#\$\{CSS\.escape\(from\.id\)\}`/);
  assert.match(fn, /\[name="\$\{CSS\.escape\(from\.name\)\}"\]\[value=/);
  assert.match(fn, /render\(\);/);
  assert.match(fn, /focusHeading\(main\.querySelector\('h1'\)\)/);
  const setup = await read('setup-ui.mjs');
  assert.match(setup, /shared\.pickSetId = r\.value; shared\.sections = \[\]; renderWithFocus\(\);/, 'a card set pick keeps focus on its radio');
});

test('setup: the Random / Smart radios name their help line, and a change is announced', async () => {
  const [setupHtml, setup] = await Promise.all([read('screens-setup.mjs'), read('setup-ui.mjs')]);
  assert.match(setupHtml, /<input aria-describedby="pool-help" type="radio" name="pool-kind"/);
  assert.match(setupHtml, /id="pool-help"/);
  assert.match(setup, /announce\(screens\.POOL_HELP\[shared\.poolKind\]\)/);
  assert.match(nav, /export function announce\(text\)[\s\S]*?\$\('#answer-status'\)/);
});
