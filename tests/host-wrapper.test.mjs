// 2.1.19: the Claude artifact page wraps the app in an unlayered host style
// (:root{color-scheme:light} body{margin:0;padding:0;font:14px ...;background:#fff;color:#000}).
// Unlayered rules beat every @layer rule, so a layered body rule lost: the phone artifact showed a white page
// with black headings on dark cards (the owner, 2026-11-10 screenshot). The body rule must stay outside the layers
// and set every property the host sets; the theme bootstrap sets color-scheme inline, which beats :root.
// Inputs: site/dist styles.css and index.html, read as text.
// Run: node --test site/tests/host-wrapper.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const dist = new URL('../', import.meta.url);
const css = readFileSync(new URL('styles.css', dist), 'utf8');
const html = readFileSync(new URL('index.html', dist), 'utf8');

// Brace depth at an index: 0 means outside every @layer and @media block.
const depthAt = index => [...css.slice(0, index)].reduce((d, c) => d + (c === '{') - (c === '}'), 0);
const bodyRules = [...css.matchAll(/(?<![\w.#-])body\{[^}]*\}/g)];

test('one body rule, outside every layer, overriding each property the artifact host sets', () => {
  assert.equal(bodyRules.length, 1, 'one body rule');
  assert.equal(depthAt(bodyRules[0].index), 0, 'body rule is unlayered');
  for (const property of ['margin:0', 'padding:0', 'background:var(--paper)', 'color:var(--ink)', 'font:'])
    assert.ok(bodyRules[0][0].includes(property), `body sets ${property}`);
});

test('the theme bootstrap sets color-scheme inline on the root element', () => {
  assert.match(html, /document\.documentElement\.style\.colorScheme=resolved/);
});

// 2.1.20 (the owner, 2026-11-10: "1. a"): the phone Key Terms / Source chevron keeps the desktop right inset (12 px padding).
test('drop-toggle right padding is 12 px on phones and desktop', () => {
  assert.match(css, /\.drop-toggle\{[^}]*padding:0 12px 0 14px;/);
  assert.match(css, /@media \(max-width:640px\)\{gap:4px;padding:0 12px 0 8px;/);
});

// 2.1.21/2.1.22 (the owner, 2026-11-10): the question head centres the In Missed tag on the unit line as boxes; 2.1.22 trims
// the unit text and the tag to their capitals (text-box), so the box midpoints are the capitals' midpoints.
test('question head In Missed tag: inline-flex centring on cap-trimmed boxes', () => {
  assert.match(css, /\.unit-label\.with-tag\{display:inline-flex;align-items:center;gap:10px\}/);
  assert.match(css, /\.unit-label>\.in-missed\{flex:none;padding:6px 9px;translate:none;text-box:trim-both cap alphabetic\}/);
  assert.match(css, /\.unit-label\.with-tag>\.unit-text\{text-box:trim-both cap alphabetic\}/);
});

// 2.1.23 (the owner, artifact comment 2026-11-10: "put this button back on the left"): the lone Blocks exit in marked review.
test('marked review Blocks exit stays on the left', () => {
  assert.match(css, /\.review-exit\{margin-top:-8px;& >button:only-child\{margin-left:0\}\}/);
});
