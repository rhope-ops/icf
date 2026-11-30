// Tests for the Not-understood records and missed-question lists (site/dist/learning.mjs): marking, Yes and No answers,
// reviews and restore, using the engine and storage modules.
// Run: node --test site/tests/learning.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import {start,transition as move,results} from '../engine.mjs';
import {restoreSession,persistence} from '../storage.mjs';
import {markMissed,assessUnderstanding,understandingRecord,notUnderstoodQuestions,sessionMissedIds,newMissedIds,reviewIds,restoreReview,restoreUnderstanding} from '../learning.mjs';
import {pool,seeded,makeQuestion} from './fixtures.mjs';
const bank={schema:1,version:'review-v1',questions:pool(75)};
// Start a session on the first n test questions.
const begin=(n=2,kind='study')=>start(bank.questions.slice(0,n),{version:bank.version,mode:'Unassisted',kind,random:seeded()});
const now='2026-11-05T13:00:00Z';
test('ever-missed questions stay marked after a later correct answer and appear once in initial pool order',()=>{
 let s=begin();s=move(s,{type:'answer',id:s.current.id+'-A2'},seeded());s=move(s,{type:'next'},seeded());
 s=move(s,{type:'answer',id:s.current.id+'-A1'});s=move(s,{type:'next'},seeded());s=move(s,{type:'answer',id:s.current.id+'-A1'});s=move(s,{type:'next'},seeded());
 assert.equal(results(s).complete,true);assert.deepEqual(sessionMissedIds(s),['TEST-1']);assert.deepEqual(reviewIds(s,{}),['TEST-1']);
 assert.ok(restoreSession(s,bank));
});
test('automatic reveal is missed evidence without a manual attempt or false completion',()=>{
 let s=start(bank.questions.slice(0,2),{version:bank.version,mode:'Assisted',random:seeded()}),before=s;s=move(s,{type:'tick',ms:60000});
 assert.deepEqual(newMissedIds(before,s),['TEST-1']);assert.deepEqual(sessionMissedIds(s),['TEST-1']);assert.equal(s.attempts.length,0);assert.equal(results(s).complete,false);
 const next=move(s,{type:'next'},seeded());assert.deepEqual(sessionMissedIds(next),['TEST-1']);assert.ok(restoreSession(next,bank));
});
test('missing/No decisions remain available; explicit Yes removes only that question and normal correctness never clears it',()=>{
 let ledger=markMissed({},bank.version,['TEST-1','TEST-2','TEST-1'],now);
 assert.deepEqual(notUnderstoodQuestions(bank,ledger).map(q=>q.id),['TEST-1','TEST-2']);
 ledger=assessUnderstanding(ledger,bank.version,'TEST-1',true,now);
 ledger=assessUnderstanding(ledger,bank.version,'TEST-2',false,now);
 assert.deepEqual(notUnderstoodQuestions(bank,ledger).map(q=>q.id),['TEST-2']);
 const before=begin(),after=move(before,{type:'answer',id:before.current.id+'-A1'});
 assert.deepEqual(newMissedIds(before,after),[]);assert.deepEqual(notUnderstoodQuestions(bank,ledger).map(q=>q.id),['TEST-2']);
});
test('a later miss resets an earlier Yes even when the session already contains that missed ID',()=>{
 let before=begin(1),after=move(before,{type:'answer',id:'TEST-1-A2'},seeded());
 let ledger=markMissed({},bank.version,newMissedIds(before,after),now);
 ledger=assessUnderstanding(ledger,bank.version,'TEST-1',true,now);
 before=move(after,{type:'next'},seeded());after=move(before,{type:'answer',id:'TEST-1-A2'},seeded());
 assert.deepEqual(before.missedIds,after.missedIds);assert.deepEqual(newMissedIds(before,after),['TEST-1']);
 ledger=markMissed(ledger,bank.version,newMissedIds(before,after),now);assert.equal(understandingRecord(ledger,bank.version,'TEST-1').understood,false);
});
test('unit-specific practice filters approved IDs by memberships, deduplicates cross-unit records and excludes stale/unseen items',()=>{
 const b={version:'current',questions:[makeQuestion(1,[1,3]),makeQuestion(2,[2]),makeQuestion(3,[3])]};
 let ledger=markMissed({},'current',['TEST-1','TEST-2','not-approved'],now);ledger=markMissed(ledger,'old',['TEST-3'],now);
 assert.deepEqual(notUnderstoodQuestions(b,ledger,[3]).map(q=>q.id),['TEST-1']);
 assert.deepEqual(notUnderstoodQuestions(b,ledger,[1,3]).map(q=>q.id),['TEST-1']);
 assert.equal(notUnderstoodQuestions(b,ledger,[]).length,0);assert.equal(notUnderstoodQuestions(b,ledger).length,2);
});
test('not-understood quizzes include more than thirty distinct questions and restore their entire fixed pool',()=>{
 const ledger=markMissed({},bank.version,bank.questions.map(q=>q.id),now);
 let s=start(notUnderstoodQuestions(bank,ledger),{version:bank.version,kind:'not_understood',random:seeded()});
 assert.equal(s.pool.length,75);assert.equal(new Set(s.pool).size,75);assert.ok(restoreSession(s,bank));
 s=move(s,{type:'answer',id:s.current.id+'-A2'},seeded());assert.equal(s.pool.length,75);assert.ok(restoreSession(s,bank));
 while(!s.finished){s=s.current.resolved?move(s,{type:'next'},seeded()):move(s,{type:'answer',id:s.current.id+'-A1'});}
 assert.equal(s.correctIds.length,75);assert.equal(s.appearances,76);assert.equal(results(s).complete,true);assert.ok(restoreSession(s,bank));
 assert.equal(begin(31).pool.length,31);const bad=structuredClone(s);bad.kind='study';assert.ok(restoreSession(bad,bank));
 bad.kind='other';assert.equal(restoreSession(bad,bank),null);
});
test('targeted quiz can review all remaining No items even when answered correctly',()=>{
 const ledger=markMissed({},bank.version,['TEST-1','TEST-2'],now);
 let s=begin(2,'not_understood');s=move(s,{type:'answer',id:'TEST-1-A1'});s=move(s,{type:'next'});
 s=move(s,{type:'answer',id:'TEST-2-A1'});s=move(s,{type:'next'});
 assert.deepEqual(sessionMissedIds(s),[]);assert.deepEqual(reviewIds(s,ledger),['TEST-1','TEST-2']);
 assert.deepEqual(reviewIds(s,assessUnderstanding(ledger,bank.version,'TEST-1',true,now)),['TEST-2']);
});
test('review cursor and per-question Yes/No survive exit/restore without modifying study results or flags',()=>{
 const s=move(begin(),{type:'end'}),snapshot=structuredClone(s),flags={unchanged:'editorial flag'};
 const cursor={version:bank.version,ids:['TEST-1','TEST-2'],index:1};
 let ledger=markMissed({},bank.version,cursor.ids,now);ledger=assessUnderstanding(ledger,bank.version,'TEST-1',true,now);
 assert.deepEqual(restoreReview(JSON.parse(JSON.stringify(cursor)),bank),cursor);
 assert.deepEqual(restoreUnderstanding(JSON.parse(JSON.stringify(ledger))),ledger);
 assert.equal(understandingRecord(ledger,bank.version,'TEST-2').decision,null);assert.deepEqual(s,snapshot);assert.deepEqual(flags,{unchanged:'editorial flag'});
});
test('corrupt/foreign-version review cursors and understanding decisions fail safely',()=>{
 for(const cursor of [null,{version:'old',ids:['TEST-1'],index:0},{version:bank.version,ids:['foreign'],index:0},{version:bank.version,ids:['TEST-1','TEST-1'],index:0},{version:bank.version,ids:['TEST-1'],index:1}])assert.equal(restoreReview(cursor,bank),null);
 for(const raw of [null,[],{bad:{understood:true}},{[bank.version+'/TEST-1']:{version:bank.version,questionId:'TEST-1',understood:true,decision:'no',updatedAt:now}}])assert.throws(()=>restoreUnderstanding(raw));
 assert.throws(()=>assessUnderstanding({},bank.version,'TEST-1','yes',now));
});
test('legacy saved sessions reconstruct wrong-answer marks; reset includes understanding and review cursor storage',()=>{
 const s=move(begin(),{type:'answer',id:'TEST-1-A2'},seeded());delete s.kind;delete s.missedIds;
 const restored=restoreSession(s,bank);assert.ok(restored);assert.equal(restored.kind,'study');assert.deepEqual(restored.missedIds,['TEST-1']);
 const removed=[];persistence({removeItem:k=>removed.push(k)}).clear();assert.ok(removed.includes('icf:understanding'));assert.ok(removed.includes('icf:missedReview'));
 const corrupt=structuredClone(restored);corrupt.missedIds=[];assert.equal(restoreSession(corrupt,bank),null);
});
test('new-miss extraction ignores hints, correct attempts, modes and repeated reveal ticks',()=>{
 const s=begin();for(const next of [move(s,{type:'hint'}),move(s,{type:'mode',mode:'Assisted'}),move(s,{type:'answer',id:'TEST-1-A1'})])assert.deepEqual(newMissedIds(s,next),[]);
 const revealed=move(start(bank.questions.slice(0,2),{version:bank.version,mode:'Assisted'}),{type:'tick',ms:60000});assert.deepEqual(newMissedIds(revealed,move(revealed,{type:'tick',ms:1000})),[]);
});
