// Tests for Show Answer (a manual reveal): it resolves the question without a correct attempt, schedules one retry,
// and the small-window pinning preference. Uses the engine, storage, presentation and learning modules.
// Run: node --test site/tests/manual-reveal.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import {start,transition as move,results} from '../engine.mjs';
import {restoreSession,sessionSnapshot,savedBoolean} from '../storage.mjs';
import {answersHtml} from '../presentation.mjs';
import {newMissedIds} from '../learning.mjs';
import {recordSession} from '../analytics.mjs';
import {pool,seeded} from './fixtures.mjs';
const questions=pool(3),bank={schema:1,version:'manual-reveal',questions};
// Start a session with a fixed id in a mode.
const begin=mode=>({...start(questions,{version:bank.version,mode,random:seeded()}),id:'reveal-test'});
test('Show Answer resolves either mode without a correct attempt and schedules only one retry',()=>{
 for(const mode of ['Assisted','Unassisted']){
  const before=begin(mode),s=move(before,{type:'reveal'},seeded()),q=s.questions[0];
  assert.equal(s.current.resolved,'revealed');assert.equal(s.current.assisted,true);assert.equal(s.current.stage,5);
  assert.equal(s.attempts.length,0);assert.equal(s.correctIds.length,0);assert.equal(s.independentIds.length,0);
  assert.equal(s.reveals,1);assert.equal(s.retryCount,1);assert.equal(s.queue.filter(id=>id===q.id).length,1);
  assert.deepEqual(newMissedIds(before,s),[q.id]);
  const html=answersHtml(q,s.current,{assisted:mode==='Assisted'});
  assert.match(html,/Answer revealed:/);q.answers.forEach(a=>assert.ok(html.includes(a.rationale)));
  assert.deepEqual(move(s,{type:'reveal'}),s);assert.equal(move(s,{type:'tick',ms:60000}).reveals,1);
  assert.ok(restoreSession(sessionSnapshot(s),bank));
  const stats=recordSession({schema:1,questions:{},sessions:{}},s);assert.equal(stats.questions[q.id].misses,1);
  assert.notEqual(move(s,{type:'next'},seeded()).current.id,q.id);assert.equal(results(s).complete,false);
 }
});
test('revealing after a wrong selection preserves the attempt and retry; correct, paused and historical appearances cannot be revealed',()=>{
 for(const mode of ['Assisted','Unassisted']){
  let s=begin(mode);s=move(s,{type:'answer',id:s.current.id+'-A2'},seeded());
  const attempts=structuredClone(s.attempts);s=move(s,{type:'reveal'},seeded());
  assert.deepEqual(s.attempts,attempts);assert.equal(s.current.resolved,'revealed');assert.equal(s.retryCount,1);assert.equal(s.reveals,1);
  let correct=begin(mode);correct=move(correct,{type:'answer',id:correct.current.id+'-A1'});
  assert.deepEqual(move(correct,{type:'reveal'}),correct);
  const paused=move(begin(mode),{type:'pause'});assert.deepEqual(move(paused,{type:'reveal'}),paused);
  s=move(s,{type:'next'},seeded());s=move(s,{type:'previous'});assert.deepEqual(move(s,{type:'reveal'}),s);
 }
});
test('small-window pinning preference restores and falls back safely for invalid values',()=>{
 for(const [stored,expected] of [[false,false],[true,true],['false',true],[null,true],[undefined,true],[0,true]])assert.equal(savedBoolean(stored,true),expected);
});
