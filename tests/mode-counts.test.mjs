// 2.1.29 (the owner, 2026-11-10): the Mode screen unit counts follow the help level; Hard counts Hard questions.
// Inputs: the app sources and site/dist/questions.json, read as text.
// Run: node --test site/tests/mode-counts.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { appSource, loadBank } from './fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {questionsForMode} from '../engine.mjs';
const app=appSource();
const bank=loadBank();

test('unit counts use the chosen mode and refresh on every mode change',()=>{
  assert.match(app,/function sectionCounts\(cards, selectedMode = 'Unassisted'\) \{\n  const pool = questionsForMode\(shared\.bank\.questions, cards \? 'Unassisted' : selectedMode\)/);
  assert.match(app,/counts:sectionCounts\(false,shared\.mode\)/);
  assert.match(app,/const c=sectionCounts\(false,shared\.mode\);main\.querySelectorAll\('\.unit-panel \[data-count\]'\)/);
  assert.match(app,/counts:sectionCounts\(true\)/,'flash cards keep the Standard source');
});

test('Standard and Hard pools differ, so the counts must differ',()=>{
  assert.notEqual(questionsForMode(bank.questions,'Unassisted').length,questionsForMode(bank.questions,'Hard').length);
});
