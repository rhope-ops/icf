// The owner, 2026-11-09: "align the badges with the midpoint of the line they're on". Tags inside uppercase label lines are
// lifted from the x-height centre (vertical-align:middle) to the capitals' midpoint. Browser measurement (cap-height
// midpoint of the tag vs its line, 390 and 1280 px): Stats UNASSISTED and question-head IN MISSED +1.1 -> 0.0 px.
// Inputs: site/dist/styles.css, read as text.
// Run: node --test site/tests/tag-alignment.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const css=readFileSync(new URL('../styles.css',import.meta.url),'utf8');
test('tags in uppercase label lines sit on the cap-height midpoint',()=>{
  assert.match(css,/:is\(\.label,\.unit-label\)>\.tag\{translate:0 -\.09em\}/);
  assert.match(css,/\.tag\{display:inline-block;[^}]*\}/);
});
