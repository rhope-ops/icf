// Behaviour checks kept from the retired history-replay tests (the owner, 2026-11-13, decision 4A). Each runs on the
// current served files (site/dist) or on synthetic fixtures and must hold for every future bank; none replays a past bank.
// Reads the served files in site/dist (questions.json, source-links.json and others) and synthetic fixtures.
// Run: node --test site/tests/behaviour-kept.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { CATALOG, loadBank } from './fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateBank} from '../storage.mjs';
import {start,transition} from '../engine.mjs';
import {answersHtml,answerReviewHtml,tryLabel} from '../presentation.mjs';
import {previewCards} from '../flashcards.mjs';
import {restoreGlossary,restoreBookmarks} from '../glossary.mjs';
import {pool,seeded,shown} from './fixtures.mjs';
import {STANDARD,HARD,EXAM,SERVED,CARDS,offEntries} from './expected-counts.mjs';
// Read and parse a JSON file relative to this test file.
const read=p=>JSON.parse(readFileSync(new URL(p,import.meta.url),'utf8'));
const bank=loadBank();
const links=read('../source-links.json').links;
const standard=bank.questions.filter(q=>!q.studyMode),hard=bank.questions.filter(q=>q.studyMode==='Hard');
// All the text of a question joined into one string: stem, answers, rationales and review cue.
const text=q=>[q.stem,...q.answers.flatMap(a=>[a.text,a.rationale]),q.reviewCue??''].join(' ');
// The number of words in a string.
const words=s=>s.trim().split(/\s+/).length;

// From slide-additions.test.mjs.
test('two automatic eliminations leave a genuine 50-50 until the next deadline directly resolves',()=>{
 const q=pool(2)[0];let s=start(pool(2),{version:'test',random:seeded()});
 s=transition(s,{type:'tick',ms:40000},seeded());
 assert.equal(s.current.eliminated.length,2);assert.equal(s.current.resolved,null);
 assert.doesNotMatch(shown(answersHtml(q,s.current,{assisted:true})),/correct-label|Test rationale/);
 s=transition(s,{type:'tick',ms:9999});assert.equal(s.current.resolved,null);
 s=transition(s,{type:'tick',ms:1});assert.equal(s.current.stage,5);assert.equal(s.current.resolved,'revealed');
 assert.equal(s.current.eliminated.length,2);assert.equal(s.reveals,1);assert.equal(s.retryCount,1);
 assert.match(answersHtml(q,s.current,{assisted:true}),/Answer revealed:/);
 assert.notEqual(transition(s,{type:'next'},seeded()).current.id,q.id);
 assert.equal(s.correctIds.length,0);
});

test('legacy intermediate reveal advances directly at its next deadline with no third elimination',()=>{
 let s=transition(start(pool(2),{version:'test',random:seeded()}),{type:'tick',ms:40000},seeded());
 s.current.stage=4;s.current.assistedMs=50000;s.current.nextStageAt=60000;
 s=transition(s,{type:'tick',ms:10000});assert.equal(s.current.resolved,'revealed');
 assert.equal(s.current.eliminated.length,2);assert.equal(s.reveals,1);assert.equal(s.retryCount,1);
 s=transition(s,{type:'tick',ms:10000});assert.equal(s.reveals,1);assert.equal(s.retryCount,1);
});

// From player-notes.test.mjs.
test('tries count question appearances, including reveals, and historical labels ignore future tries',()=>{
 const history=Array.from({length:112},(_,i)=>({id:i%2?'other':'q',appearance:i+1}));
 for(const [count,label] of [[1,'1st Try'],[2,'2nd Try'],[3,'3rd Try'],[4,'4th Try'],[11,'11th Try'],[12,'12th Try'],[13,'13th Try'],[21,'21st Try'],[22,'22nd Try'],[23,'23rd Try']]){
  const s={history:history.slice(0,(count-1)*2),attempts:Array(99).fill({questionId:'q'})};
  assert.equal(tryLabel(s,{id:'q',appearance:200}),label);
 }
 assert.equal(tryLabel({history},{id:'q',appearance:3}),'2nd Try');
});

test('review explains each submitted answer directly beneath its text and escapes rationale markup',()=>{
 const q=structuredClone(bank.questions[0]);q.answers[0].rationale='<script>bad</script>';
 let s=start([q],{version:bank.version,mode:'Unassisted'});s=transition(s,{type:'answer',id:q.answers[0].id});
 const html=answerReviewHtml(s);assert.match(html,/<strong class="review-number">#01<\/strong>/);assert.match(html,/<em class="review-explanation">&lt;script&gt;bad&lt;\/script&gt;<\/em>/);assert.doesNotMatch(html,/<script>|<h3>Question/);
});

// From review-cues.test.mjs (the first Standard question stands in for the historical bank's first question).
test('review cues appear in answer review while study feedback retains answer-specific rationale',()=>{
 const q=standard[0];let s=start([q],{version:bank.version,mode:'Unassisted'});
 s=transition(s,{type:'answer',id:q.correctAnswerId});
 assert.ok(!answersHtml(q,s.current,{assisted:false}).includes(q.reviewCue));
 assert.ok(answerReviewHtml(s).includes(q.reviewCue));
 assert.ok(answerReviewHtml(s).includes(q.answers.find(a=>a.id===q.correctAnswerId).rationale));
 const invalid=structuredClone(bank);invalid.questions[bank.questions.indexOf(q)].reviewCue=3;
 assert.throws(()=>validateBank(invalid));
});

test('Standard cues are unique and short; Hard items carry no cue',()=>{
 assert.equal(new Set(standard.map(q=>q.reviewCue)).size,standard.length);
 assert.ok(standard.every(q=>typeof q.reviewCue==='string'&&q.reviewCue.split(/\s+/).length<=25));
 assert.ok(hard.every(q=>q.reviewCue===undefined));
});

// From second-review.test.mjs.
test('cues never name the card term and stay unique',()=>{
 const cards=previewCards(bank.questions, CATALOG);
 assert.equal(cards.length,CARDS);
 assert.equal(new Set(standard.map(q=>q.reviewCue)).size,STANDARD);
 for(const c of cards){
  const re=new RegExp(`\\b${c.term.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g,'\\$&')}\\b`);
  assert.doesNotMatch(c.reviewCue.toLowerCase(),re,c.questionId);
  assert.ok(words(c.reviewCue)<=25&&words(c.term)<=8&&words(c.definition)<=25,c.questionId);
 }
});

// From format-standardization.test.mjs and stem-wording-fixes.test.mjs.
test('served text uses one apostrophe style and no duplicated or nested acronym expansions',()=>{
 const cards=previewCards(bank.questions, CATALOG);
 const texts=[...bank.questions.flatMap(q=>[q.stem,...q.answers.flatMap(a=>[a.text,a.rationale]),q.reviewCue??'']),...cards.flatMap(c=>[c.term,c.definition])];
 for(const t of texts){
  assert.doesNotMatch(t,/[‘’]/);
  assert.doesNotMatch(t,/\b([A-Z][a-z]+(?: [A-Z][a-z]+)+), or \1 \(/);
 }
 assert.doesNotMatch(JSON.stringify(bank.questions.map(q=>q.stem)),/\([^()]*\([A-Z]{2,}\)\)|documented host-server/);
});

// From coverage-overlap.test.mjs.
test('served counts match the approval files',()=>{
 assert.equal(standard.length,STANDARD);assert.equal(hard.length,HARD);
 assert.equal(bank.questions.filter(q=>q.studyMode==='Exam').length,EXAM);
 assert.equal(previewCards(bank.questions, CATALOG).length,CARDS);
});

test('naming rules: example site, MSgt Rush and airman, multi-purpose',()=>{
 const all=bank.questions.map(text).join(' ')+' '+previewCards(bank.questions, CATALOG).map(c=>c.term+' '+c.definition).join(' ');
 assert.doesNotMatch(all,/keesler|cisco\.com|example\.com|chatgpit/i);
 // Block 4 items keep the course spelling "multipurpose" (question decisions, Spelling exception); other blocks hyphenate.
 const notB4=bank.questions.filter(q=>!/^B4-/.test(q.id)).map(text).join(' ')+' '+previewCards(bank.questions, CATALOG).filter(c=>!/^B4-/.test(c.questionId||'')).map(c=>c.term+' '+c.definition).join(' ');
 assert.doesNotMatch(notB4,/multipurpose/i);
 // The host form is enough (the owner, URL test): the old Block 4 item with the Site path form left with its bank.
 assert.match(all,/icf-companion\.pages\.dev/);assert.doesNotMatch(all,/github\.io|chatgpt/i);
 assert.ok(hard.filter(q=>/MSgt Rush/.test(text(q))).length>=40);
 for(const q of hard)assert.doesNotMatch(text(q),/\b(technician|colleague|trainee|analyst|planner|contractor|teammate|auditor|jsmith)\b/i,q.id);
});

// From review-2026-11-08.test.mjs, lint-pending-2026-11-08.test.mjs and audit-followup-evidence-2026-11-09.test.mjs.
const SUBJECTLESS=/^\W*(?:(?:in addition|also|additionally|however|furthermore|moreover),?\s+)?(?:it|this|these|they|those|acts|allows|can|consists|enables|includes|maintains|maps|must|performs|provides|searches|specializes|specifies|stores|supplies|transfers|translates|utilizes)\b/i;
test('every served question has Source excerpts; excerpts close their brackets, name their subject and carry no uncorrected erratum',()=>{
 assert.equal(Object.keys(links).length,SERVED,'every served question has Source excerpts (count derived from the approval files)');
 for(const [qid,rows] of Object.entries(links))for(const r of rows){
  assert.ok(r.text.split('(').length<=r.text.split(')').length,r.text);
  assert.doesNotMatch(r.text,SUBJECTLESS,qid);
  assert.doesNotMatch(r.text,/Transfer Control Protocol/,qid);
 }
});

test('Exam items never leak private anchor or evidence fields into served banks',()=>{
 for(const name of ['questions.json','questions-B1.json','questions-B2.json','questions-B3.json','questions-B4.json','questions-B5.json']){
  assert.doesNotMatch(readFileSync(new URL(`../${name}`,import.meta.url),'utf8'),/anchor_question_ids|evidence_ids/,name);
 }
});

const SMALL=new Set(['a','an','the','and','or','of','to','in','on','for','by','with','at','as','per','versus','vs']);
// Acronyms, and brand names with their own casing (iOS, macOS).
const titleCase=t=>t.split(' ').map((w,i)=>/^\(?[A-Z0-9/]{2,}s?\)?[,.]?$/.test(w)||/^[a-z]+[A-Z][A-Za-z]*$/.test(w)?w:w.split('-').map((p,j,all)=>{const lead=p.match(/^\(?/)[0],b=p.slice(lead.length);
  return lead+((b&&((i===0&&j===0)||(j>0&&j===all.length-1)||!SMALL.has(b.toLowerCase())))?b.split('/').map(x=>x.slice(0,1).toUpperCase()+x.slice(1)).join('/'):b);}).join('-')).join(' ');
test('glossary terms are in Title Case',()=>{
 for(const e of read('../content/glossary.json').entries)assert.equal(e.term,titleCase(e.term),e.term);
});

// From bank-followup-2026-11-09.test.mjs.
test('bookmarks restore only known glossary ids, follow the replaced card entry and refuse prototype keys',()=>{
 const g=restoreGlossary(read('../glossary.json'));
 // Block 4 new bank, 2026-11-15: the Subdomain entry (renamed from the DNS name hierarchy example) left with the old bank;
 // both saved ids follow to the new Third-Level Domain entry (the course calls the third level the subdomain).
 // A target that data/publication/disabled.json takes off drops the saved ids instead.
 const kept=id=>offEntries.has(id)?[]:[id];
 assert.deepEqual(restoreBookmarks(['domain-name-system-dns-name-hierarchy-example','subdomain','unknown',3],g),kept('third-level-domain'));
 // Block 5 new bank, 2026-11-15: the Access Control List (ACL) entry (B5-U3-Q014) left with the old bank; both saved ids
 // follow to the new Block 5 Access Control List entry.
 assert.deepEqual(restoreBookmarks(['building-an-access-control-list-acl','access-control-list-acl','unknown',3],g),kept('access-control-list'));
 assert.deepEqual(restoreBookmarks(['__proto__','constructor'],g),[]);
});
