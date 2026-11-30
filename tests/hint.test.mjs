// Tests for the Hint button in Unassisted mode: it highlights key terms, changes no timers or obligations, and survives
// pause, mode changes and restore. Uses the engine and storage modules.
// Run: node --test site/tests/hint.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { start, transition as move, keywordHighlightEnabled, results } from '../engine.mjs';
import { restoreSession } from '../storage.mjs';
import { pool, seeded } from './fixtures.mjs';
const bank={schema:1,version:'test-hint',questions:pool(3)};
// Start a session on the test questions in a mode (Unassisted by default).
const begin=(mode='Unassisted')=>start(bank.questions,{version:bank.version,mode,random:seeded()});
// Press Hint on a session and return the new state.
const hint=s=>move(s,{type:'hint'});
test('Unassisted hint highlights immediately, is idempotent and changes no study obligations or timers',()=>{
 const s=move(begin(),{type:'tick',ms:4000}),after=hint(s);
 assert.equal(keywordHighlightEnabled(s),false);assert.equal(keywordHighlightEnabled(after),true);
 assert.deepEqual(after,{...s,hints:[{questionId:s.current.id,appearance:1,elapsedMs:4000,attemptsBeforeHint:0}],current:{...s.current,hintUsed:true,assisted:true}});
 assert.deepEqual(hint(after),after);
 const late=move(after,{type:'tick',ms:60000});assert.equal(late.current.stage,0);assert.equal(late.current.assistedMs,0);
 assert.equal(late.current.resolved,null);assert.deepEqual(late.current.eliminated,[]);
});
test('hint use and answer order survive pause and live mode changes',()=>{
 let s=hint(begin());const order=s.current.order;
 s=move(s,{type:'pause'});s=move(s,{type:'tick',ms:60000});assert.equal(s.activeMs,0);
 s=move(s,{type:'resume'});s=move(s,{type:'mode',mode:'Assisted'});assert.equal(s.mode,'Assisted');s=move(s,{type:'mode',mode:'Unassisted'});
 s=move(s,{type:'tick',ms:60000});assert.equal(s.current.stage,0);assert.equal(keywordHighlightEnabled(s),true);assert.deepEqual(s.current.order,order);
 s=move(s,{type:'answer',id:s.current.id+'-A1'});s=move(s,{type:'mode',mode:'Assisted'});s=move(s,{type:'next'},seeded());
 s=move(s,{type:'tick',ms:19999});assert.equal(s.current.stage,0);s=move(s,{type:'tick',ms:1});assert.equal(s.current.stage,1);
});
test('hinted answer grades normally but cannot earn independent-success credit through mode switches',()=>{
 let s=hint(begin());s=move(s,{type:'mode',mode:'Assisted'});s=move(s,{type:'mode',mode:'Unassisted'});
 s=move(s,{type:'answer',id:s.current.id+'-A1'});
 assert.equal(s.attempts.length,1);assert.equal(s.attempts[0].correct,true);assert.equal(s.attempts[0].hintUsed,true);
 assert.equal(s.attempts[0].assisted,true);assert.equal(results(s).independent,0);assert.equal(results(s).hints,1);
 assert.equal(results(s).accuracy,1);assert.deepEqual(hint(s),s);
});
test('retry starts without automatic highlighting while prior hint/attempt history persists',()=>{
 let s=hint(begin());const id=s.current.id;s=move(s,{type:'answer',id:id+'-A2'},seeded());
 const queue=[...s.queue];assert.deepEqual(hint(s).queue,queue);
 s=move(s,{type:'next'},seeded());
 while(s.current.id!==id){s=move(s,{type:'answer',id:s.current.id+'-A1'});s=move(s,{type:'next'},seeded());}
 assert.equal(s.current.hintUsed,false);assert.equal(keywordHighlightEnabled(s),false);
 assert.equal(s.hints.length,1);assert.equal(s.attempts[0].hintUsed,true);assert.equal(s.current.assisted,false);
});
test('hint is ignored in Assisted mode, paused and ended sessions',()=>{
 for(const s of [begin('Assisted'),move(begin(),{type:'pause'}),move(begin(),{type:'end'})])assert.deepEqual(hint(s),s);
 const s=begin('Assisted');assert.equal(keywordHighlightEnabled(move(s,{type:'tick',ms:20000})),true);
});
test('hint state restores with all attempts and queued future mode intact',()=>{
 let s=hint(begin());s=move(s,{type:'answer',id:s.current.id+'-A1'});s=move(s,{type:'mode',mode:'Assisted'});
 const restored=restoreSession(JSON.parse(JSON.stringify(s)),bank);
 assert.ok(restored);assert.equal(restored.current.hintUsed,true);assert.equal(restored.nextMode,'Assisted');assert.equal(restored.mode,'Unassisted');
 assert.equal(restored.attempts[0].hintUsed,true);assert.equal(keywordHighlightEnabled(restored),true);
 assert.deepEqual(restored.queue,s.queue);assert.equal(results(restored).independent,0);
});
test('legacy sessions without hint fields migrate without losing their current appearance',()=>{
 const s=begin();delete s.hints;delete s.current.hintUsed;
 const restored=restoreSession(s,bank);assert.ok(restored);assert.deepEqual(restored.hints,[]);
 assert.equal(restored.current.hintUsed,false);assert.deepEqual(restored.current.order,s.current.order);
 assert.equal(restored.paused,true);
});
test('malformed or cleared hint evidence cannot restore as independent success',()=>{
 const s=hint(begin());
 for(const corrupt of [x=>x.current.hintUsed=false,x=>x.current.assisted=false,x=>x.current.hintUsed='yes',x=>x.hints.push(x.hints[0]),x=>x.hints[0].questionId='foreign',x=>x.hints[0].attemptsBeforeHint=-1]){
  const copy=structuredClone(s);corrupt(copy);assert.equal(restoreSession(copy,bank),null);
 }
 const correct=move(s,{type:'answer',id:s.current.id+'-A1'});correct.independentIds.push(s.current.id);
 assert.equal(restoreSession(correct,bank),null);
});
