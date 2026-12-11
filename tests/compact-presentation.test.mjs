// Tests for the compact study screen: the screen-reader countdown follows the real stage deadline, and the compact UI keeps
// its accessible timer, theme choice and sticky question. Reads the app sources and uses the engine and presentation modules.
// Run: node --test site/tests/compact-presentation.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { appSource } from './fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {assistanceTimer} from '../presentation.mjs';
import {start,transition} from '../engine.mjs';
import {pool} from './fixtures.mjs';
import {readFile} from 'node:fs/promises';
test('screen-reader countdown reflects actual stage deadline without changing study state',()=>{
 let s=start(pool(2),{version:'timer'}),before=structuredClone(s);
 assert.equal(assistanceTimer(s.current,s.mode),'Next assistance in 20 seconds');assert.deepEqual(s,before);
 s=transition(s,{type:'tick',ms:20000});assert.equal(assistanceTimer(s.current,s.mode),'Next assistance in 10 seconds');
 s=transition(s,{type:'tick',ms:5000});assert.equal(assistanceTimer(s.current,s.mode),'Next assistance in 5 seconds');
 s=transition(s,{type:'tick',ms:4000});assert.equal(assistanceTimer(s.current,s.mode),'Next assistance in 1 second');
 s=transition(s,{type:'answer',id:s.current.id+'-A2'});assert.equal(assistanceTimer(s.current,s.mode),'Next assistance in 10 seconds');
 assert.equal(assistanceTimer(s.current,'Unassisted'),'');
 s=transition(s,{type:'answer',id:s.current.id+'-A1'});assert.equal(assistanceTimer(s.current,s.mode),'');
});
test('compact UI retains accessible timer, theme choice, sticky question and natural answer heights',async()=>{
 const app=appSource();
 const css=await readFile(new URL('../styles.css',import.meta.url),'utf8');
 assert.doesNotMatch(app,/reserveAnswerSpace|answer-measure/);
 assert.doesNotMatch(app,/Session Metrics|Question Data|\$\{assessment\(/);assert.doesNotMatch(app,/settings-theme|showDialog\('On this device'/);assert.match(app,/persist\('theme',\s*shared\.theme\)/);
 // 2.0.0: the pin switch makes the question sticky; light is the :root token set and dark overrides it.
 assert.match(css,/html\[data-pin-question="true"\]:not\(\[data-exam="live"\]\) \.q-sheet > \.question-focus\{position:sticky/);assert.match(css,/:root\{--paper:/);assert.match(css,/:root\[data-theme="dark"\]\{/);
});
