// Tests for study-engine refinements: pool sizes and source proportions, Back and Next through history, repeats, and
// rejecting damaged saves. Uses the engine, storage and diagnostics modules.
// Run: node --test site/tests/refinement.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import {eligible,sample,start,transition as move,progress} from '../engine.mjs';
import {restoreSession} from '../storage.mjs';
import {diagnosticReport} from '../diagnostics.mjs';
import {pool,makeQuestion,seeded} from './fixtures.mjs';
const bank={schema:2,version:'new',questions:pool(80)};
// Answer the current question correctly (the first answer) and return the new state.
const correct=s=>move(s,{type:'answer',id:s.current.id+'-A1'});
test('30/45/60/all pool sizes, source proportions, diagram weights and selected-unit shortages',()=>{
 const qs=[...pool(110),...Array.from({length:40},(_,i)=>makeQuestion(200+i,[1],'text'))];
 qs.slice(0,30).forEach(q=>q.requiresDiagram=true);
 for(const size of [30,45,60,'all']){
  const selected=sample(qs,seeded(),size),count=size==='all'?150:size;
  assert.equal(selected.length,count);assert.equal(new Set(selected.map(q=>q.id)).size,count);
  assert.equal(selected.filter(q=>q.sourceGroup==='text').length,size==='all'?40:Math.round(count/6));
  assert.equal(selected.filter(q=>q.requiresDiagram).length,size==='all'?30:Math.floor(count/15));
  const s=start(selected,{version:'test'});assert.ok(restoreSession(s,{schema:2,version:'test',questions:qs}));
 }
 const chosen=eligible([makeQuestion(1,[1]),...pool(80).map((q,i)=>makeQuestion(i+2,[2]))],[1],'Slides and Text');
 for(const size of [30,45,60,'all'])assert.deepEqual(sample(chosen,seeded(),size).map(q=>q.id),['TEST-1']);
 assert.throws(()=>sample(qs,seeded(),31));
});
test('historical Back/Next freezes live timers and cannot grade, hint, skip or change mode',()=>{
 let s=start(bank.questions.slice(0,3),{version:bank.version});s=correct(s);s=move(s,{type:'next'},seeded());
 s=move(s,{type:'tick',ms:19000});const live=structuredClone(s.current),queue=[...s.queue];
 s=move(s,{type:'previous'});assert.equal(s.viewIndex,0);assert.equal(s.history[0].id,'TEST-1');
 const snapshot=structuredClone(s);
 for(const event of [{type:'tick',ms:50000},{type:'answer',id:'TEST-1-A2'},{type:'hint'},{type:'mode',mode:'Unassisted'}])assert.deepEqual(move(s,event),snapshot);
 const restored=restoreSession(s,bank);assert.ok(restored);assert.equal(restored.viewIndex,0);
 s=move(s,{type:'next'});assert.equal(s.viewIndex,null);assert.deepEqual(s.current,live);assert.deepEqual(s.queue,queue);
 s=move(s,{type:'next'});assert.deepEqual(s.current,live);s=move(s,{type:'tick',ms:1000});assert.equal(s.current.stage,1);
});
test('repeat keeps original pool index and history records every resolved appearance',()=>{
 let s=start(bank.questions.slice(0,2),{version:bank.version,mode:'Unassisted'});
 s=move(s,{type:'answer',id:'TEST-1-A2'},seeded());s=move(s,{type:'next'},seeded());s=move(correct(s),{type:'next'},seeded());
 assert.equal(s.current.id,'TEST-1');assert.equal(s.pool.indexOf(s.current.id)+1,1);assert.equal(s.current.appearance,3);
 assert.equal(s.history[0].resolved,'missed');assert.equal(s.history.length,2);assert.equal(progress(s).pool,2);
 s=move(s,{type:'previous'});s=move(s,{type:'previous'});assert.equal(s.viewIndex,0);s=move(s,{type:'previous'});assert.equal(s.viewIndex,0);
});
test('view cursor, historical answer identities and queued mode corruption fail restoration',()=>{
 let s=move(correct(start(bank.questions.slice(0,3),{version:bank.version})),{type:'next'},seeded());
 for(const corrupt of [x=>x.viewIndex=2,x=>x.nextMode='bad',x=>x.history[0].order[0]='foreign',x=>x.history[0].appearance=x.appearances,x=>x.history[0].resolved=null]){
  const bad=structuredClone(s);corrupt(bad);assert.equal(restoreSession(bad,bank),null);
 }
 delete s.history;delete s.nextMode;delete s.viewIndex;const restored=restoreSession(s,bank);assert.ok(restored);assert.deepEqual(restored.history,[]);assert.equal(restored.viewIndex,null);
});
test('older bank version and forged question text are strictly rejected on schema 2',()=>{
 const old=structuredClone(bank.questions.slice(0,2));old[0].stem='Old wording';
 const saved=move(move(start(old,{version:'old',mode:'Unassisted'}),{type:'hint'}),{type:'answer',id:old[0].correctAnswerId});
 assert.equal(restoreSession(saved,bank),null);
 const current=start(bank.questions.slice(0,2),{version:bank.version,mode:'Unassisted'});
 const damaged=structuredClone(current);damaged.questions[0].stem='Forged';
 assert.equal(restoreSession(damaged,bank),null);
});
test('diagnostics export only explicit allowlisted local fields with stable feedback; no nickname or upload destination',()=>{
 const report=diagnosticReport({deviceId:'12345678-1234-1234-1234-123456789abc',platform:'Windows',browser:'Chrome',version:'new',
  flags:{one:{questionId:'TEST-1',answerIds:['TEST-1-A2'],note:'Review',assessment:{}}},session:{...start(bank.questions.slice(0,1),{version:'new'}),nickname:'PRIVATE'},now:'2026-11-05T12:00:00Z'});
 assert.equal(report.flags[0].note,'Review');assert.equal(report.device.platform,'Windows');assert.equal(report.session.pool.length,1);
 assert.doesNotMatch(JSON.stringify(report),/PRIVATE|nickname|https:|upload/i);
 assert.throws(()=>diagnosticReport({deviceId:'invalid'}));
});
