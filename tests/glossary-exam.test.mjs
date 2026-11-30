// Glossary (glossary.json + glossary.mjs) and Exam sampling (exam.mjs), through the real exported APIs.
// Inputs: site/dist glossary.json, questions.json and the glossary, exam, engine and screens modules.
// Run: node --test site/tests/glossary-exam.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { appSource, loadBank, screensSource } from './fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as glossary from '../glossary.mjs';
import * as exam from '../exam.mjs';
import * as engine from '../engine.mjs';
import * as screens from '../screens.mjs';
import {restoreCardSets} from '../flashcards.mjs';
import {offQuestions,entrylessQuestions} from './expected-counts.mjs';

const dist=new URL('../',import.meta.url);
// Read and parse a JSON file of site/dist.
const json=name=>JSON.parse(readFileSync(new URL(name,dist),'utf8'));
const raw=json('glossary.json'),bank=loadBank();
const g=glossary.restoreGlossary(raw);
// Deterministic random source (mulberry32) so a failure reproduces.
const seeded=seed=>()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};

test('glossary.json loads, restoreGlossary accepts it and rejects corrupt or unknown shapes',()=>{
 assert.ok(g,'the shipped glossary restores');
 assert.ok(g.entries.length>0);assert.equal(g.byId.size,g.entries.length,'entry ids are unique');
 for(const e of g.entries)assert.equal(glossary.entryOf(g,e.id),e);
 assert.equal('questionLinks' in raw,false,'precomputed questionLinks stripped');
 assert.equal('answerTerms' in raw,false,'precomputed answerTerms stripped');
 assert.ok(raw.entries.every(e=>!('defLinks' in e)),'precomputed defLinks stripped');
 assert.ok(raw.entries.every(e=>e.excerpts.every(x=>!('text' in x)&&!('linkId' in x))),'dead excerpt text/linkId stripped');
 for(const bad of [null,{},{...raw,schema:2},{...raw,entries:'x'},{...raw,acronyms:null},{...raw,entries:[{...raw.entries[0],term:7}]}])
  assert.equal(glossary.restoreGlossary(bad),null);
 assert.deepEqual(glossary.restoreBookmarks([g.entries[0].id,g.entries[0].id,'unknown',3],g),[g.entries[0].id]);
});

test('2.1.7: Key terms always keep the own card entry and the key term; a link that partly overlaps a mark is split, not dropped',()=>{
 for(const q of bank.questions){
  const terms=glossary.keyTerms(g,q),own=g.questionEntry[q.id],correctAns=q.answers.find(a=>a.id===q.correctAnswerId),key=correctAns?glossary.answerTerm(g,correctAns.text,q.block):null;
  assert.ok(terms.length<=6,q.id);
  if(own)assert.ok(terms.includes(own),`${q.id} keeps its own card entry`);
  if(key)assert.ok(terms.includes(key),`${q.id} keeps the key's term`);
 }
 // B4-H-U4-Q004 named its own card only past the sixth place before 2.1.7 (its MX Record card left in the 2026-11-11 value trim;
 // it then studied the Name Server (NS) Record card). Block 4 new bank, 2026-11-15: B4-H-U4-Q020 names its own card in 7th place.
 // Checked while that Hard item and its card are served (the loop above covers every other question).
 // Block 4 spec 3 bank, 2026-11-19: B4-H-U4-Q020 retired and no stable Block 4 Hard item names its own card past the sixth
 // place; the Standard item B4-U3-Q059 names its own card in 7th place (keyTerms has no tier rule).
 const LATE='B4-U3-Q059';
 // Skipped exactly when the report (data/publication/disabled-report.json) says the item lost its entry.
 if(!offQuestions.has(LATE)&&!entrylessQuestions.has(LATE)){const late=bank.questions.find(q=>q.id===LATE);assert.ok(late&&g.questionEntry[LATE],`${LATE} is served with its card entry`);assert.ok(glossary.keyTerms(g,late).includes(g.questionEntry[LATE]));}
 const stem='Which Domain Name System (DNS) root-server system?',at=stem.indexOf('root-server');
 const q={stem,keywords:[{text:'root-server system',start:at,end:stem.indexOf('?')}]};
 const html=screens.linkedStem(q,{marks:true,links:[{start:stem.indexOf('Domain'),end:at+'root-server'.length,ref:'domain-name-system-dns-root-servers',limited:false}]});
 assert.equal((html.match(/data-term="domain-name-system-dns-root-servers"/g)||[]).length,2,'both halves open the entry');
 assert.ok(html.includes('<mark><span role="button"'),'the second half nests inside the mark');
 assert.equal(html.replace(/<[^>]+>/g,''),q.stem,'the stem text is unchanged');
});

test('stem term links render as span.term-link with data-term, and only when the exposure rule allows',()=>{
 const q=bank.questions.find(q=>glossary.findLinks(g,q.stem,{block:q.block}).some(([,,ref])=>!ref.startsWith('acr:')));
 assert.ok(q,'some stem has a full-entry link');
 const [start,end,ref]=glossary.findLinks(g,q.stem,{block:q.block}).find(([,,r])=>!r.startsWith('acr:'));
 const links=glossary.stemLinks(g,q,{phase:'resolved',mode:'Unassisted'});
 const html=screens.linkedStem(q,{links});
 assert.ok(html.includes(`<span role="button" tabindex="0" class="term-link" data-term="${ref}" aria-haspopup="dialog">${q.stem.slice(start,end)}</span>`));
 assert.equal(html.replace(/<[^>]+>/g,''),q.stem.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;'),'links never change the stem text');
 // Before a correct answer (2.1.72, the owner 2026-11-16): no stem link at all, acronyms included, in any mode.
 for(const phase of ['live','exam'])assert.deepEqual(glossary.stemLinks(g,q,{phase}),[],phase);
 // 2.1.3: the bookmark toggle is gone; a saved list is only read once, for the move into Manual.
 assert.equal(glossary.bookmarkAllowed,undefined);
 assert.deepEqual(glossary.restoreBookmarks([g.entries[0].id,'nope',g.entries[0].id,7],g),[g.entries[0].id]);
 assert.deepEqual(glossary.restoreBookmarks('x',g),[]);
});

test('the Key terms drop-down appears on the question screen only once the answer is known (never on missed)',()=>{
 const q=bank.questions.find(q=>q.studyMode!=='Hard'&&glossary.keyTerms(g,q).length);
 const keyTerms=glossary.keyTerms(g,q).map(id=>({id,term:g.byId.get(id).term}));
 // The study screen of a session in a phase, with glossary links and key terms.
 const draw=(session,phase)=>screens.studyHtml({session,bank,box:null,library:restoreCardSets(),source:()=>'',isFlagged:()=>false,
  gloss:{links:glossary.stemLinks(g,q,{phase,mode:session.mode}),keyTerms}});
 let s=engine.start([q],{version:bank.version,mode:'Unassisted'});
 assert.doesNotMatch(draw(s,'live'),/drop-terms|data-drop="terms"/);
 const wrong=q.answers.find(a=>a.id!==q.correctAnswerId).id;
 const missed=engine.transition(s,{type:'answer',id:wrong});
 assert.equal(missed.current.resolved,'missed');
 assert.doesNotMatch(draw(missed,'missed'),/drop-terms|data-drop="terms"|term-link/,'missed holds Key terms and stem links until retry is answered');
 s=engine.transition(s,{type:'answer',id:q.correctAnswerId});
 const html=draw(s,'resolved');
 assert.match(html,/<div class="drop drop-terms"><button type="button" class="drop-toggle" data-drop="terms" aria-expanded="false"><span class="label">Key terms /);
 for(const t of keyTerms)assert.ok(html.includes(`class="term-link" data-term="${t.id}"`));
});

test('D9: acronymOf respects per-block expansion overrides (e.g. Block 1 STP vs Block 3 STP) and restoreGlossary validates them',()=>{
 const b1Entry=raw.entries.find(e=>e.block===1),b3Entry=raw.entries.find(e=>e.block===3);
 const patched=structuredClone(raw);
 patched.acronyms.STP={expansion:'Spanning Tree Protocol',blocks:{1:{expansion:'Shielded Twisted Pair',entry:b1Entry.id,see:[]},3:{entry:b3Entry.id,see:[]}}};
 const restored=glossary.restoreGlossary(patched);
 assert.ok(restored,'glossary with per-block acronym expansion override restores');
 assert.equal(glossary.acronymOf(restored,'STP',1)?.expansion,'Shielded Twisted Pair');
 assert.equal(glossary.acronymOf(restored,'STP',3)?.expansion,'Spanning Tree Protocol');
 assert.equal(glossary.popover(restored,'acr:STP',{block:1})?.expansion,'Shielded Twisted Pair');
 assert.equal(glossary.popover(restored,'acr:STP',{block:3})?.expansion,'Spanning Tree Protocol');
 const bad=structuredClone(patched);
 bad.acronyms.STP.blocks[1].expansion=42;
 assert.equal(glossary.restoreGlossary(bad),null,'non-string per-block expansion is rejected');
});

// 2.0.0: without exam forms the exam is the 1.2.6 Standard draw (Easy and Medium, unit-proportional); the Hard and
// Hybrid mixes are gone (the setup has no mix row) and Exam-tier items never enter the draw.
test('exam sampling (Standard draw): requested count, no duplicates, Standard bank only, unit blueprint met',()=>{
 const block=bank.blocks[0].id,pool=exam.standardPool(bank.questions,block),ids=new Set(pool.map(q=>q.id));
 assert.ok(pool.length>=exam.EXAM.size&&pool.every(q=>q.block===block&&['Easy','Medium'].includes(q.difficulty)&&q.studyMode!=='Hard'&&q.studyMode!=='Exam'));
 const plan=exam.blueprint(pool);assert.equal(plan.size,exam.EXAM.size);assert.equal(plan.difficulty.Hard.count,0);
 for(const size of [exam.EXAM.size,10])for(let seed=1;seed<=5;seed++){
  const picked=exam.sampleExam(pool,seeded(seed),size);
  assert.equal(picked.length,size);assert.equal(new Set(picked.map(q=>q.id)).size,size,'no duplicates');assert.ok(picked.every(q=>ids.has(q.id)));
  if(size===exam.EXAM.size)for(const u of plan.units)assert.equal(picked.filter(q=>q.units[0]===u.id).length,u.count,`unit ${u.id} share`);
 }
 assert.equal(exam.sampleMix,undefined);assert.equal(exam.hybridRange,undefined);
 assert.throws(()=>exam.sampleExam([bank.questions[0],bank.questions[0]],seeded(1),2),/Duplicate/);
 const e=exam.startExam(bank.questions,{version:bank.version,block,now:0,id:'exam-1',random:seeded(7)});
 assert.equal(e.pool.length,exam.EXAM.size);assert.equal(new Set(e.pool).size,exam.EXAM.size);assert.equal(e.mix,'standard');assert.equal(e.form,undefined);
 assert.deepEqual(Object.keys(e.answers).sort(),[...e.pool].sort());assert.equal(e.deadline,exam.EXAM.limitMs);
});

test('exam screen: clock at the left, Submit at the right; "Flag for later"; no keys hint',()=>{
 let seed=3;const random=()=>((seed=(seed*16807)%2147483647)/2147483647);
 const e=exam.startExam(bank.questions,{version:bank.version,block:4,now:0,id:'exam-ui',random});
 const html=screens.examHtml({exam:e,bank,now:0});
 const top=html.slice(0,html.indexOf('exam-ledger'));
 // 2.0.0: the pill is the violet Exam tag.
 assert.ok(top.indexOf('id="exam-clock-box"')<top.indexOf('class="tag" data-tone="violet"')&&top.indexOf('class="tag" data-tone="violet"')<top.indexOf('id="exam-submit"'),'clock, tag, Submit');
 assert.match(html,/<span>Flag for later<\/span>/);assert.doesNotMatch(html,/for return|Keys:|exam-keys/);
 const flagged=screens.examHtml({exam:{...e,flagged:[e.pool[0]]},bank,now:0});
 assert.match(flagged,/<span>Flagged for later<\/span>/);
});

test('exam review: one compact row per question that opens; open rows stay open; no "Answer saved" line (1.2.6)',()=>{
 let seed=5;const random=()=>((seed=(seed*16807)%2147483647)/2147483647);
 let e=exam.startExam(bank.questions,{version:bank.version,block:4,now:0,id:'exam-rv',random});
 assert.doesNotMatch(screens.examHtml({exam:e,bank,now:0}),/Answer saved|exam-saved/);
 e=exam.examEvent(e,{type:'submit'},1000);
 const r=exam.examResults(e,bank.questions,bank.blocks),args={exam:e,results:r,bank,history:[],filter:'all',boxFor:()=>'',marked:()=>false,source:()=>'',isFlagged:()=>false};
 const html=screens.examResultsHtml(args);
 assert.equal((html.match(/<details class="review-item review-compact exam-item"/g)||[]).length,30);
 // Open rows (the owner, 2026-11-08): status tags sit in the summary (shown only when open, in place of the clipped stem); no separate tag line.
 assert.match(html,/<span class="review-compact-stem">[^<]*<\/span><span class="review-status" aria-hidden="true"><span class="tag" data-tone="(?:good|bad)">/);
 assert.doesNotMatch(html,/exam-tags/);assert.match(html,/<span class="tag" data-tone="bad">Blank<\/span>/);assert.match(html,/<span class="sr-only">Blank<\/span>/);assert.doesNotMatch(html,/scored 0/);
 // Exam reviews never offer Mark for review (the owner, 2026-11-08), for Standard-draw and form exams alike.
 assert.doesNotMatch(html,/data-exam-mark|Mark for review|Marked for review|exam-item-actions/);
 assert.doesNotMatch(html,/class="review-item review-compact exam-item"[^>]* open>/);
 assert.match(html,/<summary><strong class="review-number">#01<\/strong><span class="incorrect-label" aria-hidden="true">✕<\/span>/);
 const first=e.pool[0],open=screens.examResultsHtml({...args,isOpen:id=>id===first});
 assert.equal((open.match(/ open><summary>/g)||[]).length,1);
});

test('D10: acronyms in stems are not underlined or linked on live, missed or exam; only on resolved or review',()=>{
 let acr=0;
 for(const q of bank.questions){
  for(const phase of ['live','missed','exam'])assert.deepEqual(glossary.stemLinks(g,q,{phase}),[],`${q.id} ${phase}`);
  const all=glossary.findLinks(g,q.stem,{block:q.block});acr+=all.filter(([,,ref])=>ref.startsWith('acr:')).length;
  for(const phase of ['resolved','review'])assert.equal(glossary.stemLinks(g,q,{phase}).length,all.length,`${q.id} ${phase}`);
 }
 assert.ok(acr>0,'the bank has acronym stem links to hold back');
 // The question screen: live and missed stems have no term link; after a correct answer the acronym is a link.
 const q=bank.questions.find(q=>q.studyMode!=='Hard'&&glossary.findLinks(g,q.stem,{block:q.block}).some(([,,r])=>r.startsWith('acr:')));
 // The study screen of a session in a phase, with glossary links and key terms.
 const draw=(s,phase)=>screens.studyHtml({session:s,bank,box:null,source:()=>'',isFlagged:()=>false,gloss:{links:glossary.stemLinks(g,q,{phase}),keyTerms:[]}});
 let s=engine.start([q],{version:bank.version,mode:'Assisted'});
 assert.doesNotMatch(draw(s,'live').match(/<h2 id="stem"[^]*?<\/h2>/)[0],/term-link|data-limited/);
 assert.doesNotMatch(draw(s,'missed').match(/<h2 id="stem"[^]*?<\/h2>/)[0],/term-link|data-limited/);
 s=engine.transition(s,{type:'answer',id:q.correctAnswerId});
 assert.match(draw(s,'resolved').match(/<h2 id="stem"[^]*?<\/h2>/)[0],/class="term-link" data-term="acr:/);
 // studyGloss short-circuits on both live and missed so keyTerms are never leaked before the answer is known.
 const app=appSource();
 assert.ok(app.includes("if(phase==='live'||phase==='missed')return {phase,links};"));
 assert.doesNotMatch(app+screensSource(),/data-limited|dataset\.limited/);
});
