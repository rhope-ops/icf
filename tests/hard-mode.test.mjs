// Tests for Hard mode: Hard and normal pools stay apart, Hard allows no hints or reveals, feedback and retries, and
// restoring saved Hard sessions. Uses the engine, storage and presentation modules.
// Run: node --test site/tests/hard-mode.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import {start,transition,questionsForMode,keywordHighlightEnabled,results} from '../engine.mjs';
import {restoreSession,sessionSnapshot} from '../storage.mjs';
import {answersHtml} from '../presentation.mjs';
import {pool,seeded,shown} from './fixtures.mjs';
const hard=pool(3).map(q=>({...q,studyMode:'Hard',difficulty:'Hard'}));
const bank={schema:1,version:'hard-test',questions:hard};
// Start a Hard session on the test Hard questions.
const fresh=()=>start(hard,{version:bank.version,mode:'Hard',random:seeded()});
test('Hard and normal pools cannot be mixed or opened in the other profile',()=>{
 const normal=pool(2).map((q,i)=>({...q,id:`normal-${i}`}));
 assert.deepEqual(questionsForMode([...normal,...hard],'Hard'),hard);
 assert.deepEqual(questionsForMode([...normal,...hard],'Assisted'),normal);
 assert.deepEqual(questionsForMode([...normal,...hard],'Unassisted'),normal);
 assert.throws(()=>start(hard,{version:'x',mode:'Unassisted'}));
 assert.throws(()=>start(normal,{version:'x',mode:'Hard'}));
 assert.throws(()=>start([normal[0],hard[0]],{version:'x',mode:'Hard'}));
});
test('Hard rejects hints, manual reveals, timed assistance and switches in either direction',()=>{
 let s=fresh();
 for(const event of [{type:'hint'},{type:'reveal'},{type:'mode',mode:'Assisted'},{type:'mode',mode:'Unassisted'}])assert.deepEqual(transition(s,event),s);
 s=transition(s,{type:'tick',ms:120000});assert.equal(s.current.elapsedMs,120000);assert.equal(s.activeMs,120000);
 assert.equal(s.current.stage,0);assert.equal(s.current.assistedMs,0);assert.equal(s.current.resolved,null);assert.equal(s.current.assisted,false);assert.equal(keywordHighlightEnabled(s),false);
 const normal=start(pool(1),{version:'normal',mode:'Unassisted'});assert.deepEqual(transition(normal,{type:'mode',mode:'Hard'}),normal);
});
test('Hard miss explains only the selected choice, waits for Next, and schedules one retry',()=>{
 let s=fresh();const q=hard[0],wrong=q.answers.find(a=>a.id!==q.correctAnswerId);
 s=transition(s,{type:'answer',id:wrong.id},seeded());assert.equal(s.current.resolved,'missed');assert.equal(s.current.id,q.id);assert.equal(s.retryCount,1);assert.equal(s.attempts[0].mode,'Hard');assert.equal(s.attempts[0].assisted,false);
 const html=shown(answersHtml(q,s.current,{assisted:false}));assert.ok(html.includes(wrong.rationale));
 for(const a of q.answers.filter(a=>a.id!==wrong.id))assert.ok(!html.includes(a.rationale));
 assert.deepEqual(transition(s,{type:'answer',id:q.correctAnswerId}),s);
 assert.deepEqual(transition(s,{type:'reveal'}),s);
 const timed=transition(s,{type:'tick',ms:300000});assert.equal(timed.current.id,q.id);assert.equal(timed.retryCount,1);assert.equal(timed.attempts.length,1);
 s=transition(s,{type:'next'},seeded());assert.equal(s.current.id,hard[1].id);assert.equal(s.mode,'Hard');assert.equal(s.queue.filter(id=>id===q.id).length,1);
});
test('Hard correct feedback does not enable hints or keyword assistance and history remains locked',()=>{
 let s=fresh();s=transition(s,{type:'answer',id:hard[0].correctAnswerId});assert.equal(keywordHighlightEnabled(s),false);
 assert.equal(results(s).hints,0);assert.equal(results(s).reveals,0);
 assert.deepEqual(transition(s,{type:'mode',mode:'Assisted'}),s);
 s=transition(s,{type:'next'},seeded());s=transition(s,{type:'previous'});assert.equal(s.history[0].mode,'Hard');
 for(const event of [{type:'hint'},{type:'reveal'},{type:'mode',mode:'Unassisted'},{type:'answer',id:hard[0].correctAnswerId}])assert.deepEqual(transition(s,event),s);
 assert.equal(keywordHighlightEnabled(s),false);
});
test('full and compact Hard sessions restore locked; fabricated assistance and mode state fail safely',()=>{
 let s=fresh();s=transition(s,{type:'answer',id:hard[0].answers[1].id});s=transition(s,{type:'next'},seeded());
 for(const saved of [s,sessionSnapshot(s)]){const restored=restoreSession(saved,bank);assert.ok(restored);assert.equal(restored.mode,'Hard');assert.equal(restored.paused,true);assert.deepEqual(restored.current,s.current);assert.deepEqual(restored.history,s.history);}
 const mutations=[s=>s.nextMode='Assisted',s=>s.mode='Unassisted',s=>s.current.mode='Assisted',s=>s.history[0].mode='Unassisted',s=>s.current.stage=1,s=>s.current.assisted=true,s=>s.current.hintUsed=true,s=>s.current.eliminated=[hard[1].answers[1].id],s=>s.reveals=1,s=>s.attempts[0].mode='Unassisted'];
 for(const change of mutations){const forged=structuredClone(s);change(forged);assert.equal(restoreSession(forged,bank),null);}
});
