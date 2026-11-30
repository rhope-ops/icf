// Tests for stats and Smart Mode (site/dist/analytics.mjs): exposure history, first-answer scoring, unit scores and
// question priority, with the engine, presentation and storage modules.
// Run: node --test site/tests/smart-history.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import {restoreStats,inspectStats,recordSession,unitScores,prioritize,missedUnits,scoreTone} from '../analytics.mjs';
import {start,transition,eligible} from '../engine.mjs';
import {answersHtml} from '../presentation.mjs';
import {sessionSnapshot,restoreSession} from '../storage.mjs';
import {pool,makeQuestion,seeded,blocks,shown,loadBank} from './fixtures.mjs';
import {readFile} from 'node:fs/promises';
import {SERVED} from './expected-counts.mjs'; // derived from the approval files (system audit 2026-11-09)
// Start a session on n test questions with a fixed id.
const begin=(n=2,mode='Assisted')=>({...start(pool(n),{version:'stats',mode,random:seeded()}),id:'local-session'});
// Answer the current question with an answer id made of its id and a suffix.
const answer=(s,suffix)=>transition(s,{type:'answer',id:s.current.id+suffix},seeded());
test('history tracks exposures with smart disabled and scores only the first answer per appearance',()=>{
 let s=begin(),stats=recordSession(restoreStats(null),s);
 assert.equal(stats.questions['TEST-1'].seen,1);
 s=answer(s,'-A2');stats=recordSession(stats,s);s=answer(s,'-A1');stats=recordSession(stats,s);
 assert.deepEqual(stats.questions['TEST-1'],{seen:1,correct:0,asked:1,misses:1,units:[1],block:4});
 assert.deepEqual(recordSession(stats,s),stats);
 s=transition(s,{type:'next'},seeded());stats=recordSession(stats,s);s=answer(s,'-A1');stats=recordSession(stats,s);
 s=transition(s,{type:'next'},seeded());stats=recordSession(stats,s);s=answer(s,'-A1');stats=recordSession(stats,s);
 assert.equal(stats.questions['TEST-1'].seen,2);assert.equal(stats.questions['TEST-1'].asked,2);assert.equal(stats.questions['TEST-1'].correct,1);
 assert.deepEqual(restoreStats(stats),stats);
 const bank={version:'stats',questions:s.questions};assert.equal(restoreSession(sessionSnapshot(s),bank).id,'local-session');
});
test('automatic reveals score a miss once and restored history does not inflate totals',()=>{
 let s=begin(1);s=transition(s,{type:'tick',ms:60000},seeded());
 let stats=recordSession(restoreStats(null),s);assert.equal(stats.questions['TEST-1'].misses,1);
 s=answer(s,'-A1');assert.deepEqual(recordSession(stats,s).questions,stats.questions);
 stats=recordSession(stats,s);assert.deepEqual(recordSession(restoreStats(stats),s),stats);
});
test('mixed-unit sessions contribute to each unit and count shared questions once in All Units',()=>{
 let s={...start([makeQuestion(1,[1,2]),makeQuestion(2,[2])],{version:'stats'}),id:'mixed'};
 s=answer(s,'-A2');s=answer(s,'-A1');s=transition(s,{type:'next'});s=answer(s,'-A1');
 const stats=recordSession(restoreStats(null),s),scores=unitScores(stats,4,blocks[0].units);
 assert.equal(scores.asked,2);assert.equal(scores.correct,1);
 assert.deepEqual(scores.rows.slice(0,2).map(r=>[r.correct,r.asked]),[[0,1],[1,2]]);
 assert.deepEqual(missedUnits(s,blocks).map(r=>[r.id,r.count]),[[1,1],[2,1]]);
 assert.equal(scoreTone(.69),'incorrect-label');assert.equal(scoreTone(.70),'correct-label');assert.equal(scoreTone(.96),'correct-label');assert.equal(scoreTone(.97),'score-gold');
});
test('Smart Mode uses all selected units, puts unseen first, and favors missed material over mastered material',()=>{
 const qs=Array.from({length:80},(_,i)=>makeQuestion(i+1,[i%8+1]));
 const stats=restoreStats(null);
 for(const q of qs.slice(0,40))stats.questions[q.id]={seen:5,correct:5,asked:5,misses:0,units:q.units,block:4};
 const selected=eligible(qs,[1,2,3,4,5,6,7,8],'Slides and Text',4);
 const order=prioritize(selected,stats,seeded());assert.equal(order.length,80);
 assert.ok(order.slice(0,40).every(q=>!stats.questions[q.id]));assert.equal(new Set(order.map(q=>q.id)).size,80);
 assert.ok(prioritize(eligible(qs,[2],'Slides and Text',4),stats,seeded()).every(q=>q.units.includes(2)));
 const pair=qs.slice(0,2);stats.questions[pair[1].id]={...stats.questions[pair[0].id],correct:0,misses:5};
 let missesFirst=0;const random=seeded();for(let i=0;i<1000;i++)missesFirst+=prioritize(pair,stats,random)[0].id===pair[1].id;
 assert.ok(missesFirst>750&&missesFirst<950,`missed item led ${missesFirst} of 1000 draws`);
});
test('corrupt persisted statistics fail safely',()=>{
 const empty=restoreStats(null);for(const raw of [[],{schema:1,questions:[],sessions:{}},{schema:1,questions:{},sessions:{a:{}}},{schema:1,questions:{x:{seen:0,asked:1,correct:0,misses:1,units:[1],block:4}},sessions:{}}])assert.deepEqual(restoreStats(raw),empty);
});
test('Unassisted wrong waits for Next and only reveals the selected explanation',()=>{
 let s=answer(begin(2,'Unassisted'),'-A2'),html=shown(answersHtml(s.questions[0],s.current,{assisted:false}));
 assert.equal(s.current.resolved,'missed');assert.match(html,/Test rationale 2/);assert.doesNotMatch(html,/Test rationale [134]|class="[^"]*\bcorrect-label/);
 assert.equal(transition(s,{type:'tick',ms:60000}).current.id,s.current.id);
 assert.equal(transition(s,{type:'answer',id:'TEST-1-A3'}).attempts.length,1);
 assert.notEqual(transition(s,{type:'next'}).current.id,s.current.id);
});
test('Assisted two-elimination reveal shows all rationale text while completion still requires a manual correct selection',()=>{
 let s=transition(begin(2),{type:'tick',ms:50000},seeded());assert.equal(s.current.stage,5);assert.equal(s.current.resolved,'revealed');
 const html=answersHtml(s.questions[0],s.current,{assisted:true});
 for(let i=1;i<=4;i++)assert.match(html,new RegExp('Test rationale '+i));
 assert.match(html,/correct-label/);assert.notEqual(transition(s,{type:'next'}).current.id,s.current.id);
 assert.equal(s.correctIds.length,0);
});
test('split served bank has no textDictionary and merges cleanly to all served questions',async()=>{
 const catalog=JSON.parse(await readFile(new URL('../questions.json',import.meta.url),'utf8'));
 assert.equal(catalog.schema,2);
 assert.equal('textDictionary' in catalog,false);
 assert.deepEqual(catalog.questions,[]);
 const bank=loadBank();
 assert.equal(bank.questions.length,SERVED);
});

test('a damaged stats record is dropped on its own and counted; the other records stay (1.2.4)',()=>{
 const good={seen:2,asked:1,correct:1,misses:0,units:[1],block:4},bad={seen:0,asked:1,correct:0,misses:1,units:[1],block:4};
 const raw={schema:1,questions:{A:good,B:bad,C:{...good,examAsked:2,examCorrect:1}},sessions:{s1:{seen:[1],scored:[1],correct:1,asked:1},s2:{seen:[1],scored:[2],correct:0,asked:1}}};
 const r=inspectStats(raw);
 assert.deepEqual(Object.keys(r.stats.questions),['A']);assert.deepEqual(Object.keys(r.stats.sessions),['s1']);
 assert.equal(r.dropped,3);assert.equal(r.reset,false);
 assert.deepEqual(inspectStats(null),{stats:restoreStats(null),dropped:0,reset:false});
 for(const shape of [[],{schema:2,questions:{},sessions:{}},{schema:1,questions:[],sessions:{}}])assert.equal(inspectStats(shape).reset,true);
 assert.equal(inspectStats({schema:1,questions:{A:{...good,freeAsked:3}},sessions:{}}).stats.questions.A.freeAsked,undefined,'Scholar-only fields still drop');
});
