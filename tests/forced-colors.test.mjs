// 2.1.11: Windows contrast themes (forced colors). The fallback follows the operating system only: one
// @media (forced-colors:active) block in styles.css, with no app setting, theme value, class or script that can
// turn it on or off (the owner, 2026-11-09: "ensure this mode can't be manually selected and relies on OS level settings").
// Inputs: site/dist/styles.css and the app sources, read as text.
// Run: node --test site/tests/forced-colors.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dist = new URL('../', import.meta.url);
const css = readFileSync(new URL('styles.css', dist), 'utf8');
const scripts = readdirSync(dist).filter(f => /\.(mjs|js|html)$/.test(f)).map(f => [f, readFileSync(new URL(f, dist), 'utf8')]);
const SYSTEM = /\b(Canvas|CanvasText|GrayText|Highlight|HighlightText|Mark|MarkText|ButtonText|ButtonFace|LinkText)\b|forced-color-adjust/;

// The text of the @media (forced-colors:active) block of styles.css; fails the test when the block is missing.
function forcedBlock() {
  const start = css.indexOf('@media (forced-colors:active){');
  assert.ok(start >= 0, 'missing @media (forced-colors:active) block');
  let depth = 0;
  for (let k = css.indexOf('{', start); k < css.length; k++) {
    if (css[k] === '{') depth++; else if (css[k] === '}' && --depth === 0) return { start, end: k + 1 };
  }
  throw new Error('unclosed forced-colors block');
}

test('the contrast-theme fallback is one OS media block, and system colors appear nowhere else', () => {
  const { start, end } = forcedBlock();
  assert.equal((css.match(/forced-colors/g) || []).length, 1, 'exactly one forced-colors query');
  assert.doesNotMatch(css, /prefers-contrast|-ms-high-contrast/);
  const outside = (css.slice(0, start) + css.slice(end)).replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(outside, SYSTEM, 'system colors or forced-color-adjust outside the OS block');
  const block = css.slice(start, end);
  assert.doesNotMatch(block, /data-theme|data-contrast|html\[|:root\[|\.contrast|\.hc\b/, 'the block must not depend on an app attribute or class');
});

test('no script, setting or markup can select or detect the contrast mode', () => {
  for (const [file, text] of scripts) {
    assert.doesNotMatch(text, /forced-colors|forcedColors|prefers-contrast|high-?contrast|data-contrast/i, `${file} references the contrast mode`);
  }
  const themeValues = new Set();
  for (const [, text] of scripts) for (const m of text.matchAll(/dataset\.theme\s*=\s*([^;\n]+)/g)) themeValues.add(m[1].trim());
  for (const v of themeValues) assert.doesNotMatch(v, /contrast|forced/i, `theme value ${v}`);
});
