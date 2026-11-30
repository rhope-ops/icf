// 2.1.49 (the owner, 2026-11-12): the exam clock pill and the exam answer tiles keep their size.
// Clock: body sets tabular-nums, but every font: shorthand resets font-variant-numeric to normal, so the pill
// width followed the proportional digits (55.41-69.19 px). The clock rule restates tabular-nums after its shorthand.
// Tiles: the "Your answer" row was added only on pick (+4.39 px at 1440 px). Exam tiles now always hold the row,
// hidden until picked. Browser measurement of both: scripts/screen_walk.mjs.
// Inputs: site/dist/styles.css, read as text.
// Run: node --test site/tests/exam-stability.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { screensSource } from './fixtures.mjs';

const dist = new URL('../', import.meta.url);
const css = readFileSync(new URL('styles.css', dist), 'utf8');
const screens = screensSource();

// The exam clock ticks: its digits must keep one width. Its rule uses the font: shorthand, which resets the digits to
// proportional in its own layer; the page-wide rule of the later utilities layer sets them back on every element.
test('the exam clock keeps tabular digits: one utilities rule wins over every font shorthand', () => {
  const rule = css.match(/\n\.exam-clock\{[^\n]*/)?.[0] || '';
  assert.ok(rule.search(/[{;]font:/) > 0, 'the .exam-clock rule uses the font: shorthand');
  assert.match(css, /@layer tokens,base,components,screens,utilities;/, 'utilities is the last layer');
  const utilities = css.slice(css.indexOf('@layer utilities{'));
  assert.match(utilities, /^@layer utilities\{\n(?:\/\*[^*]*\*\/\n)?:where\(\*,\*::before,\*::after\)\{font-variant-numeric:tabular-nums\}/);
});

test('exam answer tiles always hold the "Your answer" row, hidden until picked', () => {
  const tile = screens.match(/function examAnswersHtml[\s\S]*?\n}/)?.[0] || '';
  assert.match(tile, /<span class="feedback-label" aria-hidden="true">Your answer<\/span>/);
  assert.doesNotMatch(tile, /\$\{on\?'Your answer':''\}/);
  assert.match(css, /&\[data-exam-answer\]:not\(\.picked\) \.feedback-label\{visibility:hidden\}/);
});
