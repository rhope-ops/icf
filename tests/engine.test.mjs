// Tests for the study engine (site/dist/engine.mjs): selecting and sampling questions, Assisted stages, retries,
// answers, results and progress, all with a seeded random source.
// Run: node --test site/tests/engine.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { eligible,sample,start,transition as move,progress,results,shuffle } from '../engine.mjs';
import { pool,makeQuestion,seeded } from './fixtures.mjs';
// Start a session on n synthetic questions.
const startN=(n,mode='Assisted')=>start(pool(n),{version:'test-v1',mode,random:seeded()});
// Answer the current question right (the first answer) or wrong (the second) and return the new state.
const answer=(s,correct)=>move(s,{type:'answer',id:s.current.id+(correct?'-A1':'-A2')},seeded());
// Move a session to its next question.
const next=s=>move(s,{type:'next'},seeded());
test('selected units, source filters and cross-unit deduplication',()=>{
 const q=[makeQuestion(1,[1,3]),makeQuestion(2,[2],'text'),makeQuestion(3,[3])];
 assert.deepEqual(eligible(q,[1,3],'Slides').map(x=>x.id),['TEST-1','TEST-3']);
 assert.deepEqual(eligible(q,[2],'Text Only').map(x=>x.id),['TEST-2']);
 assert.equal(eligible(q,[],'Slides and Text').length,0);
});
test('sampling fixed pool caps distinct items, balances sources and handles shortages',()=>{
 const qs=[...pool(40),...Array.from({length:10},(_,i)=>makeQuestion(100+i,[1],'text'))];
 const selected=sample(qs,seeded());assert.equal(selected.length,30);assert.equal(new Set(selected.map(q=>q.id)).size,30);
 assert.equal(selected.filter(q=>q.sourceGroup==='text').length,5);
 assert.equal(sample(pool(4),seeded()).length,4);
 assert.equal(sample(qs.filter(q=>q.sourceGroup==='text'),seeded()).length,10);
});
test('diagram items stay inside source/pool counts and shortage may exceed cap',()=>{
 const qs=pool(40);qs.slice(0,10).forEach(q=>q.requiresDiagram=true);
 const picked=sample(qs,seeded());assert.equal(picked.length,30);assert.equal(picked.filter(q=>q.requiresDiagram).length,2);
 assert.equal(sample(qs.slice(0,10),seeded()).length,10);
});
test('Assisted exact stages and automatic reveal never completes',()=>{
 let s=startN(1);s=move(s,{type:'tick',ms:19999});assert.equal(s.current.stage,0);
 s=move(s,{type:'tick',ms:1});assert.equal(s.current.stage,1);
 for(const stage of [2,3,5]){s=move(s,{type:'tick',ms:10000});assert.equal(s.current.stage,stage);}
 assert.equal(s.current.resolved,'revealed');assert.equal(s.correctIds.length,0);assert.equal(s.queue.length,1);
 s=next(s);assert.equal(s.finished,false);s=next(answer(s,true));assert.equal(results(s).complete,true);
});
test('wrong answer retains keyword deadline, resets next stage and schedules one retry',()=>{
 let s=startN(10);s=move(s,{type:'tick',ms:19000});s=answer(s,false);
 assert.equal(s.current.nextStageAt,30000);s=move(s,{type:'tick',ms:1000});assert.equal(s.current.stage,1);
 s=move(s,{type:'tick',ms:3000});s=answer(s,false);assert.equal(s.current.nextStageAt,33000);
 assert.equal(s.queue.filter(id=>id===s.current.id).length,1);s=move(s,{type:'tick',ms:9999});assert.equal(s.current.stage,1);
 s=move(s,{type:'tick',ms:1});assert.equal(s.current.stage,3);s=answer(s,true);
 assert.equal(s.current.resolved,'correct');assert.equal(s.queue.filter(id=>id===s.current.id).length,1);
});
test('retry spacing uses five intervening questions or farthest available',()=>{
 for(const remaining of [0,1,4,5,12]){
  let s=startN(remaining+1,'Unassisted'),id=s.current.id;s=answer(s,false);
  assert.ok(s.queue.indexOf(id)>=Math.min(5,remaining));assert.ok(s.queue.indexOf(id)<=remaining);
 }
});
test('final-item misses cap at 2 total attempts (1st try + 1 retry) without adding pool items', () => {
  const qs = [makeQuestion(1)];
  let s = start(qs, { version: 'v1', mode: 'Unassisted', random: () => 0 });
  const wrong = s.current.order.find(id => id !== qs[0].correctAnswerId);
  s = move(s, { type: 'answer', id: wrong }, () => 0);
  assert.equal(s.current.retryScheduled, true, '1st miss queues 1 retry');
  s = move(s, { type: 'next' }, () => 0);
  const wrong2 = s.current.order.find(id => id !== qs[0].correctAnswerId);
  s = move(s, { type: 'answer', id: wrong2 }, () => 0);
  assert.equal(s.current.retryScheduled, false, '2nd miss (2nd total attempt) caps retries as full miss');
  s = move(s, { type: 'next' }, () => 0);
  assert.equal(s.finished, true);
  assert.equal(s.attempts.length, 2);
});
test('correct selection cancels all stage actions and rejects rapid duplicate taps',()=>{
 let s=answer(startN(2),true);s=answer(s,true);assert.equal(s.attempts.length,1);
 s=move(s,{type:'tick',ms:60000});assert.equal(s.current.stage,0);assert.equal(s.reveals,0);
 s=next(s);assert.equal(s.current.id,'TEST-2');assert.equal(s.current.stage,0);
});
test('mode selector changes unresolved mode without losing state and queues changes after resolution',()=>{
 let s=startN(3);s=move(s,{type:'tick',ms:22000});s=answer(s,false);
 const before=structuredClone(s);s=move(s,{type:'mode',mode:'Unassisted'});assert.equal(s.mode,'Unassisted');assert.deepEqual(s.current.order,before.current.order);assert.deepEqual(s.current.wrongIds,before.current.wrongIds);assert.deepEqual(s.queue,before.queue);s=move(s,{type:'mode',mode:'Assisted'});
 s=move(s,{type:'pause'});const active=s.activeMs;s=move(s,{type:'tick',ms:100000});assert.equal(s.activeMs,active);
 s=move(s,{type:'resume'});s=answer(s,true);const current=structuredClone(s.current);
 s=move(s,{type:'mode',mode:'Unassisted'});assert.equal(s.mode,'Assisted');assert.equal(s.nextMode,'Unassisted');assert.deepEqual(s.current,current);
 s=next(s);assert.equal(s.mode,'Unassisted');assert.equal(s.current.mode,'Unassisted');assert.equal(s.nextMode,null);
 s=move(s,{type:'tick',ms:80000});assert.equal(s.current.assistedMs,0);assert.equal(s.independentIds.length,0);
});
test('stable answer identity survives independent retry shuffles', () => {
  const qs = [makeQuestion(1)];
  let s = start(qs, { version: 'v1', mode: 'Unassisted', random: () => 0.1 });
  const wrong = s.current.order.find(id => id !== qs[0].correctAnswerId);
  s = move(s, { type: 'answer', id: wrong }, () => 0.9);
  s = move(s, { type: 'next' }, () => 0.9);
  assert.deepEqual([...s.current.order].sort(), qs[0].answers.map(a => a.id).sort());
  s = move(s, { type: 'answer', id: qs[0].correctAnswerId }, () => 0.5);
  assert.equal(s.current.resolved, 'correct');
});
test('results use active time, distinct-pool denominator and manual-attempt accuracy',()=>{
 let s=startN(1);assert.equal(results(s).accuracy,null);s=move(s,{type:'tick',ms:2000});s=answer(s,false);s=answer(s,true);
 s=next(s);s=move(s,{type:'tick',ms:3000});s=next(answer(s,true));
 const r=results(s);assert.equal(r.activeMs,5000);assert.equal(r.averageSeconds,5);assert.equal(r.correct,2);assert.equal(r.incorrect,1);assert.equal(r.accuracy,2/3);assert.equal(r.firstAccuracy,0);
 assert.equal(progress(s).completed,1);assert.equal(progress(s).pool,1);
});
test('average time uses answered questions, so an early end is not diluted by the pool size',()=>{
 let s=startN(10);assert.equal(results(s).averageSeconds,null);s=move(s,{type:'tick',ms:7000});s=answer(s,false);s=answer(s,true);s=move(s,{type:'end'});
 const r=results(s);assert.equal(r.seen,1);assert.equal(r.averageSeconds,7);
});
test('transitions do not mutate caller state and invalid elapsed time is rejected',()=>{
 const s=startN(2),snapshot=structuredClone(s);answer(s,false);assert.deepEqual(s,snapshot);
 for(const ms of [-1,NaN,Infinity])assert.throws(()=>move(s,{type:'tick',ms}));
 assert.throws(()=>shuffle([1,2],()=>1));
});
test('mixed deterministic session preserves fixed-pool/attempt invariants through navigation and retries',async()=>{
 const {restoreSession}=await import('../storage.mjs');
 const rng=seeded(777),qs=pool(8),bank={schema:1,version:'test-v1',questions:qs};
 let s=start(qs,{version:bank.version,random:rng});
 for(let i=0;i<400&&!s.finished;i++){
  if(i%11===0){s=move(s,{type:'pause'},rng);const before=s.activeMs;s=move(s,{type:'tick',ms:30000},rng);assert.equal(s.activeMs,before);s=move(s,{type:'resume'},rng);}
  if(i%7===0)s=move(s,{type:'mode',mode:s.mode==='Assisted'?'Unassisted':'Assisted'},rng);
  if(s.current.resolved==='correct'||s.current.resolved==='revealed')s=move(s,{type:'next'},rng);
  else if(s.current.resolved==='missed')s=move(s,{type:'next'},rng);
  else if(i%9===0)s=move(s,{type:'tick',ms:36000},rng);
  else s=move(s,{type:'answer',id:s.current.id+(rng()<.2?'-A2':'-A1')},rng);
  assert.deepEqual(s.pool,qs.map(q=>q.id));assert.equal(new Set(s.queue).size,s.queue.length);
  assert.ok(restoreSession(JSON.parse(JSON.stringify(s)),bank));
 }
 assert.equal(results(s).complete,true);assert.equal(s.correctIds.length,8);
});

test('Assisted deadlines count distinct manual misses and never eliminate them again',()=>{
 for(const misses of [1,2,3]) {
  let s=startN(2);
  for(let i=0;i<misses;i++)s=move(s,{type:'answer',id:s.current.id+`-A${i+2}`},seeded());
  // Flipping an explanation back down cannot make a known wrong choice eligible.
  s=move(s,{type:'flipWrong',id:s.current.id+'-A2'});
  s=move(s,{type:'tick',ms:30000},seeded());
  assert.equal(s.current.stage,misses===1?3:5);
  assert.equal(s.current.eliminated.length,misses===1?1:0);
  assert.ok(s.current.eliminated.every(id=>!s.current.wrongIds.includes(id)));
  if(misses===1){assert.equal(s.current.resolved,null);s=move(s,{type:'tick',ms:10000},seeded());}
  assert.equal(s.current.stage,5);assert.equal(s.current.resolved,'revealed');
  assert.equal(s.reveals,1);assert.equal(s.retryCount,1);assert.equal(s.correctIds.length,0);
 }
});
test('Assisted rechecks after an automatic elimination and a later manual miss',()=>{
 let s=move(startN(2),{type:'tick',ms:30000},seeded());
 const id=s.current.order.find(id=>id!==s.current.id+'-A1'&&!s.current.eliminated.includes(id));
 s=move(s,{type:'tick',ms:5000});s=move(s,{type:'answer',id});
 const before=structuredClone(s.current.eliminated);
 s=move(s,{type:'tick',ms:9999});assert.equal(s.current.stage,2);
 s=move(s,{type:'tick',ms:1});assert.equal(s.current.stage,5);assert.equal(s.current.resolved,'revealed');
 assert.deepEqual(s.current.eliminated,before);assert.equal(s.current.nextStageAt,55000);
});
