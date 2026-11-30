// Source excerpts (the app has no reader since 2026-11-07, the owner): the excerpt
// asset boundary, the pre-resolution leak rule, on-demand loading, card-set
// migration and saved highlight cards. Screen checks use the real renderers at a
// minimal document boundary.
// Inputs: site/dist source-links.json and questions.json and config/source-reader.json, read as text.
// Run: node --test site/tests/source-excerpts.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { CATALOG, appSource, loadBank } from './fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import * as engine from '../engine.mjs';
import * as presentation from '../presentation.mjs';
import * as flashcards from '../flashcards.mjs';
import * as logic from '../sources.mjs';
import * as screens from '../screens.mjs';
import * as view from '../reader.mjs';
import {validateBank} from '../storage.mjs';
import {offQuestions} from './expected-counts.mjs';

const dist=new URL('../',import.meta.url);
// Read and parse a JSON file by its URL.
const json=url=>JSON.parse(readFileSync(url,'utf8'));
const links=logic.validateLinks(json(new URL('source-links.json',dist)));
const bank=loadBank();
const app=appSource();

test('no reading text ships: only the excerpt asset, with document labels and physical pages',()=>{
 assert.equal(existsSync(new URL('sources.json',dist)),false);
 const text=readFileSync(new URL('source-links.json',dist),'utf8');
 assert.doesNotMatch(text,/data\/sources|data\/coverage|\.pdf"|"sha256"|"raw_path"|"evidence"|articulate/);
 assert.deepEqual(Object.keys(links.links).sort(),bank.questions.map(q=>q.id).sort());
 const labels=new Set(Object.values(links.documents));
 assert.ok(labels.has('Block Text')&&labels.has('Unit 1 Slides')&&labels.has('Unit 1 Review'));
 assert.ok([...labels].every(l=>!/slides$|review$|Student text/.test(l)),'labels use title case');
 const rows=logic.excerptsFor(links,bank.questions[0].id);
 assert.ok(rows.length&&rows.every(r=>r.label===links.documents[r.doc]&&Number.isInteger(r.page)));
 assert.deepEqual(logic.excerptsFor(links,'UNKNOWN'),[]);
 assert.equal(presentation.pageLabel('Block Text',37),'Block Text · p. 37');
});

// The question screen with the real excerpt modules; the app loads them only after the answer is known.
function studyHarness(){
 const h={ctx:{session:null}};
 h.draw=()=>screens.studyHtml({session:h.ctx.session,bank,box:null,library:flashcards.restoreCardSets(),source:q=>view.excerptHtml(logic.excerptsFor(links,q.id)),isFlagged:()=>false});
 return h;
}

// Any sign of the Source drop-down or its excerpt panel.
const LEAK=/drop-source|data-drop="source"|class="excerpt"|<figcaption>/;
for(const mode of ['Assisted','Unassisted','Hard']){
 test(`${mode}: the source excerpt never appears before the answer is known`,()=>{
  const h=studyHarness();
  const q=bank.questions.find(q=>mode==='Hard'?q.studyMode==='Hard':q.studyMode!=='Hard');
  const excerpt=presentation.escape(links.links[q.id][0].text);
  h.ctx.session=engine.start([q],{version:bank.version,mode});
  let html=h.draw();
  // 1.2.x: the excerpt lives in the Source drop-down (drop-source) of the Key terms · Source · Flag row.
  assert.doesNotMatch(html,LEAK);assert.equal(html.includes(excerpt),false);
  const wrong=q.answers.find(a=>a.id!==q.correctAnswerId).id;
  h.ctx.session=engine.transition(h.ctx.session,{type:'answer',id:wrong});
  html=h.draw();
  // A wrong tap leaves Assisted unresolved and resolves the others as missed;
  // neither discloses the correct answer, so neither shows its source.
  assert.notEqual(h.ctx.session.current.resolved,'correct');
  assert.doesNotMatch(html,LEAK);assert.equal(html.includes(excerpt),false);
  h.ctx.session=engine.transition(h.ctx.session,{type:'answer',id:q.correctAnswerId});
  if(mode!=='Assisted'){
   assert.equal(h.ctx.session.current.resolved,'missed');
   if(mode==='Unassisted'){h.ctx.session=engine.transition(h.ctx.session,{type:'reveal'});assert.equal(h.ctx.session.current.resolved,'revealed');}
   else {assert.doesNotMatch(h.draw(),LEAK);h.ctx.session=engine.start([q],{version:bank.version,mode});h.ctx.session=engine.transition(h.ctx.session,{type:'answer',id:q.correctAnswerId});}
  }
  html=h.draw();
  assert.match(html,/<div class="source-row[^"]*"><div class="drop drop-source"><button type="button" class="drop-toggle" data-drop="source" aria-expanded="false"><span class="label">Source <span class="drop-count">\d+<span class="sr-only"> excerpts?<\/span><\/span><\/span><\/button><div class="drop-panel" hidden><div class="excerpt">/,'collapsed Source drop-down, then Flag');
  assert.ok(html.includes(excerpt));assert.ok(html.indexOf(excerpt)>html.indexOf('class="drop drop-source"'),'the excerpt sits inside the Source drop-down');assert.doesNotMatch(html,/read-more|Read more/);
  assert.match(html,new RegExp(presentation.escape(links.documents[links.links[q.id][0].doc]).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+' · p\\. '+links.links[q.id][0].page));
 });
}

test('excerpts load on demand; the app has no reader, no page text and no highlight builder',()=>{
 const imports=new Set(['app.mjs']),queue=['app.mjs'];
 while(queue.length){const src=readFileSync(new URL(queue.pop(),dist),'utf8');for(const [,dep] of src.matchAll(/^import[^;]*?from\s*'\.\/([\w-]+\.mjs)'/gm))if(!imports.has(dep)){imports.add(dep);queue.push(dep);}}
 assert.equal(imports.has('sources.mjs'),false);assert.equal(imports.has('reader.mjs'),false);
 const html=readFileSync(new URL('index.html',dist),'utf8');
 assert.doesNotMatch(html.replace(/<script type="importmap">.*?<\/script>/,'').replace(/<script type="application\/json" id="release-files">.*?<\/script>/,''),/sources\.mjs|reader\.mjs|sources\.json|source-links\.json/);
 assert.match(app,/import\('\.\/sources\.mjs'\)/);assert.match(app,/import\('\.\/reader\.mjs'\)/);
 assert.match(app,/fetchJson\('\.\/source-links\.json'\)/);
 assert.doesNotMatch(app,/sources\.json|openReader|renderReader|renderReadingList|buildHighlightCards|data-read-block|Read source text/);
 assert.deepEqual(Object.keys(view).sort(),['excerptHtml']);
});

// Two served card question IDs, picked from the built cards so that disabling any one question leaves the test intact.
// Served card IDs B4-U1-Q036 and B4-U1-Q037 (Block 4 new bank, 2026-11-15) while served; two live cards otherwise.
const live=flashcards.previewCards(bank.questions, CATALOG).map(c=>c.questionId),named=['B4-U1-Q036','B4-U1-Q037'];
const pair=named.every(id=>live.includes(id))?named:live.slice(0,2);
assert.equal(pair.length,2);
const v1={schema:1,sets:[{id:'set-1',name:'Network basics',questionIds:pair},{id:'set-2',name:'Empty',questionIds:[]}]};
// A saved highlight card with a fixed source.
const highlightCard=(id='hl-1')=>({id,kind:'highlight',term:'Organizational unit',definition:'A subdivision within an Active Directory.',source:{doc:'B4-TEXT',label:'Student text',page:37,start:10,end:40}});

test('clean schema 3 card sets round-trip and strictly reject legacy schemas 1/2 and corrupt highlight cards',()=>{
 const v3={schema:3,sets:[{id:'missed',name:'Missed Questions',questionIds:[],cards:[]},{id:'manual',name:'Manual',questionIds:pair,cards:[]}]};
 const restored=flashcards.restoreCardSets(JSON.parse(JSON.stringify(v3)));
 assert.deepEqual(restored,v3);
 const badManual=cards=>({schema:3,sets:[{id:'missed',name:'Missed Questions',questionIds:[],cards:[]},{id:'manual',name:'Manual',questionIds:pair,cards}]});
 for(const corrupt of [v1,{schema:2,sets:[v1.sets[0]]},{schema:0,sets:[]},{schema:3,sets:[]},{schema:4,sets:[]},
   badManual([{...highlightCard(),term:''}]),badManual([{...highlightCard(),term:' padded '}]),
   badManual([{...highlightCard(),kind:'question'}]),badManual([{...highlightCard(),source:{doc:'B4-TEXT',label:'x',page:1,start:5,end:5}}]),
   badManual([highlightCard(),highlightCard()]),badManual([{...highlightCard(),reviewCue:'x'}])])
  assert.throws(()=>flashcards.restoreCardSets(corrupt),/could not be read/);
});

test('saved highlight cards (made before the reader was removed) still load, study beside question cards and stay out of scoring',()=>{
 const catalog=flashcards.previewCards(bank.questions, CATALOG);
 let library=flashcards.restoreCardSets({schema:3,sets:[{id:'missed',name:'Missed Questions',questionIds:[],cards:[]},{id:'manual',name:'Manual',questionIds:v1.sets[0].questionIds,cards:[highlightCard('hl-1'),highlightCard('hl-2')]}]});
 // The Manual set of the library.
 const manual=()=>library.sets.find(s=>s.id===flashcards.MANUAL_ID);
 assert.deepEqual(manual().cards.map(c=>c.id),['hl-1','hl-2']);
 assert.deepEqual(manual().questionIds,v1.sets[0].questionIds);
 library=flashcards.restoreCardSets(JSON.parse(JSON.stringify(library)));
 const cards=flashcards.cardsInSet(manual(),catalog);
 assert.equal(cards.length,4);assert.deepEqual(cards.slice(2).map(c=>c.kind),['highlight','highlight']);
 assert.equal(flashcards.setHasCard(manual(),cards[3]),true);assert.equal(flashcards.cardKey(cards[3]),'hl-2');
 const state=flashcards.startCards(cards.slice(2),()=>.9);
 let html=flashcards.cardHtml(state,{saved:true,flaggable:true});
 assert.doesNotMatch(html,/flag-card|Review cue/);
 html=flashcards.cardHtml(flashcards.moveCards(state,'hint'),{saved:true,flaggable:true});
 assert.match(html,/<span class="label">Source<\/span><p>Student text · p\. 37<\/p>/);
 const removed=flashcards.removeSavedCard(library,flashcards.MANUAL_ID,'hl-1');
 assert.deepEqual(removed.sets[1].cards.map(c=>c.id),['hl-2']);assert.deepEqual(removed.sets[1].questionIds,v1.sets[0].questionIds);
 assert.match(flashcards.savedSetsHtml(library,catalog),/4 cards/);
 const saved=flashcards.addCardToSet(flashcards.restoreCardSets(),flashcards.MISSED_ID,cards[2]);
 assert.deepEqual(saved.sets[0],{id:'missed',name:'Missed Questions',questionIds:[],cards:[manual().cards[0]]});
});

test('excerpt markup escapes stored text',()=>{
 const rows=[{doc:'B4-TEXT',label:'Block <text>',page:3,start:0,end:4,text:'<b>x'}];
 const html=view.excerptHtml(rows);
 assert.match(html,/&lt;b&gt;x/);assert.match(html,/Block &lt;text&gt; · p\. 3/);assert.doesNotMatch(html,/<b>x/);
 assert.equal(view.excerptHtml([]),'');
});

test('Delete Local Data removes old saved highlights with the other local keys',async()=>{
 const {persistence}=await import('../storage.mjs');
 const removed=[];persistence({removeItem:k=>removed.push(k)}).clear();
 assert.ok(removed.includes('icf:highlights'));assert.ok(removed.includes('icf:cardSets'));
});

test('decided source errata reach the excerpt with the correction and the printed wording',()=>{
 // Every served excerpt row that carries a correction shows it; the 13 root servers case (B4-ERR-005 on B4-U4-Q051) is checked in full unless that question is off.
 // Block 4 spec 3 bank, 2026-11-19: B4-U4-Q051 retired; B4-U4-Q074 carries B4-ERR-005 on its first row.
 const rows=Object.entries(links.links).flatMap(([id,rs])=>rs.flatMap(r=>(r.corrections||[]).map(c=>[id,r,c])));
 assert.ok(rows.length>0,'the Site serves at least one correction');
 for(const [id,r,c] of rows){assert.ok(!r.text.includes(c.printed),`${id}: the excerpt text does not print ${c.id}'s wording`);assert.match(view.excerptHtml(logic.excerptsFor(links,id)),new RegExp(`Corrected \\(${c.id}\\)`));}
 if(offQuestions.has('B4-U4-Q074')){assert.ok(!links.links['B4-U4-Q074']);return;}
 const row=links.links['B4-U4-Q074'][0];
 assert.match(row.text,/^The root is reached through 13 server addresses/);assert.doesNotMatch(row.text,/The root consists of 13 name servers/);
 assert.match(view.excerptHtml(logic.excerptsFor(links,'B4-U4-Q074')),/Corrected \(B4-ERR-005\): the source prints “The root consists of 13 name servers, located world-wide\.”/);
});

// Fresh review of PR 81 (2026-11-16): a raw row's text is exactly its page span; only a cleaned (spec 3) row may differ.
test('excerpt rows: raw text must match its span length, cleaned rows may differ', () => {
  const doc = {schema: 1, documents: {'B9-TEXT': 'Student text'}};
  // A source-links document with one row, with extra fields merged into the row.
  const row = (extra) => ({...doc, links: {'B9-U1-Q001': [{doc: 'B9-TEXT', page: 1, start: 0, end: 4, text: 'Long cleaned text.', ...extra}]}});
  assert.throws(() => logic.validateLinks(row({})));
  assert.throws(() => logic.validateLinks(row({cleaned: false})));
  assert.ok(logic.validateLinks(row({cleaned: true})));
  assert.ok(logic.validateLinks({...doc, links: {'B9-U1-Q001': [{doc: 'B9-TEXT', page: 1, start: 0, end: 4, text: 'abcd'}]}}));
});
