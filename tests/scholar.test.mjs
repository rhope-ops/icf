// Scholar (2.2.0, the owner 2026-11-16): scholar.json + scholar.mjs + the Scholar screens, through the real exported APIs.
// The later Scholar tests (umbrellas, the 2.6.0 review, the term list and the unit flow) are in scholar-flow.test.mjs.
// Inputs: site/dist scholar.json and its block files, glossary.json, styles.css and the app sources.
// Run: node --test site/tests/scholar.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { appSource } from './fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as sc from '../scholar.mjs';
import * as screens from '../screens.mjs';
import {restoreGlossary} from '../glossary.mjs';
import {validateBank} from '../storage.mjs';
import {offEntries} from './expected-counts.mjs';

const dist=new URL('../',import.meta.url);
// Read a file of site/dist as text.
const read=name=>readFileSync(new URL(name,dist),'utf8');
// scholar.json is the index (schema 2); each block's items are in its own file, added with addScholarBlock (the owner, 2026-11-16, "2 a").
const ix0=JSON.parse(read('scholar.json')),idx=sc.restoreScholar(ix0),first='3',raw=JSON.parse(read(ix0.blocks[first].file)),s=sc.addScholarBlock(idx,raw),g=restoreGlossary(JSON.parse(read('glossary.json')));
const bank=validateBank(JSON.parse(read('questions.json')));

test('scholar.json restores; every item is a glossary entry of its block and unit; damaged shapes are rejected',()=>{
 assert.ok(s,'the shipped file restores');
 assert.ok(s.byId.size>0);
 for(const it of s.byId.values()){
  const e=g.byId.get(it.entry);assert.ok(e,`${it.id}: glossary entry`);assert.equal(e.block,it.block);assert.equal(e.unit,it.unit);assert.equal(e.term,it.term);
  assert.equal(sc.itemForEntry(s,it.block,it.entry),it);
  assert.match(it.example,/In the course: .+, .+ p\.\d+\.$/);
  assert.ok(['tap','order','sort','branch'].includes(it.questions[0].type),'question 1 on screen is hands-on (the owner, 2026-11-16: interactive first)');assert.equal(sc.typeOf(it.questions[1]),'choose','question 2 on screen is the A-D question');
  for(const q of it.questions)if(['choose','tap'].includes(sc.typeOf(q))){assert.equal(q.answers.length,4);assert.ok(q.key>=0&&q.key<4);}
 }
 for(const items of Object.values(raw.units))for(const it of items)assert.equal(sc.typeOf(it.questions[0]),'choose','the file keeps A-D first; only the app shows hands-on first');
 assert.equal(sc.itemForEntry(s,99,[...s.byId.values()][0].entry),null,'an entry of another block has no item');
 const unit=Object.keys(raw.units)[0],item=raw.units[unit][0];
 // The block file with the first item of the unit replaced by the given item.
 const swap=it=>({...raw,units:{...raw.units,[unit]:[it,...raw.units[unit].slice(1)]}});
 for(const bad of [null,{},{...ix0,schema:1},{...ix0,blocks:[]},{...ix0,blocks:{[first]:{...ix0.blocks[first],file:'other.json'}}},{...ix0,blocks:{[first]:{...ix0.blocks[first],units:{}}}}])
  assert.equal(sc.restoreScholar(bad),null,'a damaged index is rejected');
 for(const bad of [null,{},{...raw,v:'sha256:x'},{...raw,block:99},{...raw,units:{}},{...raw,units:{...raw.units,[unit]:[...raw.units[unit]].reverse()}},swap({...item,analogy:''}),swap({...item,unit:99}),swap({...item,id:'S-x'}),swap({...item,questions:[{...item.questions[0],key:4}]}),swap({...item,questions:[{...item.questions[0],answers:item.questions[0].answers.slice(1)}]})])
  assert.equal(sc.addScholarBlock(idx,bad),null,'a damaged block file, or one that does not match the index, is rejected');
});

test('before its file loads, a block has units and entry links from the index only',()=>{
 assert.equal(sc.blockLoaded(idx,Number(first)),false);assert.equal(sc.blockLoaded(s,Number(first)),true);
 assert.deepEqual(sc.unitsOf(idx,Number(first)),sc.unitsOf(s,Number(first)));
 const it=raw.units[Object.keys(raw.units)[0]][0],stub=sc.itemForEntry(idx,it.block,it.entry);
 assert.deepEqual(stub,{id:it.id,block:it.block,unit:it.unit,entry:it.entry},'Open in Scholar works from the index');
 assert.deepEqual(sc.itemsFor(idx,it.block,it.unit),[]);assert.equal(sc.itemById(idx,it.id),null);
 assert.deepEqual(sc.restoreScholarState({...sc.newScholarState(it.block,it.unit),item:it.id},idx),{...sc.newScholarState(it.block,it.unit),item:null},'before its block loads, a place opens its term list (the term is checked once the file is here)');
});

test('saved place: exact schema, damaged values rejected, stale picks dropped; a question ends on the right pick or a second wrong one',()=>{
 const block=Number(first),unit=sc.unitsOf(s,block)[0],items=sc.itemsFor(s,block,unit);
 let st=sc.newScholarState(block,unit);
 assert.deepEqual(sc.restoreScholarState(st,s),st);
 // A content update removed the term (the unit stays) or the unit (its first unit opens); every pick is kept (fresh reviews 2-3).
 assert.deepEqual(sc.restoreScholarState({...st,unit:999},s),{...st,item:null,unit:sc.unitsOf(s,block)[0]},'a removed unit opens the first unit');
 assert.deepEqual(sc.restoreScholarState({...st,item:'S-nope'},s),{...st,item:null},'a removed term keeps its unit');
 for(const bad of [null,{...st,schema:3},{...st,picks:{x:[7]}},{...st,picks:{x:2}},{...st,picks:{x:[1,1]}},{...st,picks:{x:[0,1,2,3]}},{...st,seen:'x'},{...st,q:'1'}])assert.equal(sc.restoreScholarState(bad,s),null);
 assert.deepEqual(sc.restoreScholarState({...st,picks:{'S-gone-Q1':[1]}},s).picks,{},'a pick of a removed question is dropped');
 st=sc.moveScholar(st,{type:'item',id:items[0].id},s);assert.equal(st.item,items[0].id);assert.equal(st.q,0);
 // Answer the first question with four choices (index 0 for the leading item, a tap question; another item may lead when
 // data/publication/disabled.json takes it off).
 const qi=items[0].questions.findIndex(q=>(q.answers||[]).length===4);assert.ok(qi>=0,'the leading item has a four-choice question');
 const qn=items[0].questions[qi],w1=(qn.key+1)%4,w2=(qn.key+2)%4;
 if(qi)st=sc.moveScholar(st,{type:'question',index:qi},s);assert.equal(st.q,qi);
 st=sc.moveScholar(st,{type:'answer',index:w1},s);assert.deepEqual(st.picks[sc.pickKey(qn)],[w1]);assert.equal(sc.resolved(qn,st.picks[sc.pickKey(qn)]),false,'one wrong pick: not over');
 assert.deepEqual(sc.moveScholar(st,{type:'answer',index:w1},s).picks[sc.pickKey(qn)],[w1],'the same wrong pick again changes nothing');
 const two=sc.moveScholar(st,{type:'answer',index:w2},s);assert.ok(sc.resolved(qn,two.picks[sc.pickKey(qn)])&&!sc.right(qn,two.picks[sc.pickKey(qn)]),'a second wrong pick ends it');
 assert.deepEqual(sc.moveScholar(two,{type:'answer',index:qn.key},s).picks[sc.pickKey(qn)],[w1,w2],'no third pick');
 const ok=sc.moveScholar(st,{type:'answer',index:qn.key},s);assert.ok(sc.right(qn,ok.picks[sc.pickKey(qn)]));
 st=sc.moveScholar(st,{type:'question',index:9},s);assert.equal(st.q,items[0].questions.length-1,'question index is clamped');
 const n=sc.neighbours(s,st);assert.equal(n.previous,null);assert.equal(n.next?.id,items[1]?.id??undefined);
 assert.equal(sc.moveScholar(st,{type:'list'},s).item,null);
 assert.equal(sc.restoreScholarState(st,s).item,st.item);
});

test('nav context button: the place left last, never the screen it returns to',()=>{
 const t=sc.contextTarget;
 assert.equal(t({quiz:true,scholar:false,last:'quiz',here:null}),'quiz');
 assert.equal(t({quiz:true,scholar:true,last:'scholar',here:null}),'scholar');
 assert.equal(t({quiz:true,scholar:true,last:'quiz',here:null}),'quiz');
 assert.equal(t({quiz:true,scholar:true,last:'scholar',here:'scholar'}),'quiz','in Scholar: Resume Quiz');
 assert.equal(t({quiz:true,scholar:true,last:'quiz',here:'quiz'}),'scholar','in the quiz: Resume Scholar');
 assert.equal(t({quiz:false,scholar:true,last:null,here:'scholar'}),null);
 assert.equal(t({quiz:false,scholar:false,last:'quiz',here:null}),null);
});

test('Mode hub: Scholar sits between the tiles and Exam, each after an Or divider, only for a block with Scholar content',()=>{
 const block=bank.blocks[0];
 const withS=screens.studyHubHtml({block,scholar:true}),without=screens.studyHubHtml({block});
 assert.equal((withS.match(/class="exam-divider"/g)||[]).length,2);assert.equal((without.match(/class="exam-divider"/g)||[]).length,1);
 assert.ok(withS.indexOf('study-tiles')<withS.indexOf('scholar-entry')&&withS.indexOf('scholar-entry')<withS.indexOf('id="exam-open"'));
 assert.match(withS,/data-tone="scholar"/);assert.ok(!without.includes('scholar'));
});

test('term page: one accordion, the question screen\'s guided question, hint / look again / takeaway, Next always right',()=>{
 const it=[...s.byId.values()][0],block=bank.blocks.find(b=>b.id===it.block),qn=it.questions[1],nav={previous:null,next:{id:'x'}};
 const base={block,item:it,q:1,nav,done:()=>false};
 const before=screens.scholarItemHtml(base);
 assert.match(before,/<div class="scholar-accordion">/);
 assert.equal((before.match(/<details class="scholar-drop" data-section="[a-z]+" open><summary>/g)||[]).length,6,'picture, four parts and the guided question in one accordion, open');
 assert.ok(!before.includes('Course pages'),'no course-page lines');
 assert.match(before,/class="scholar-q" data-type="choose"><section class="question-focus"/,'the question screen\'s structure, without an inner box (2.3.0)');
 assert.ok(!before.includes('class="qnum"')&&!before.includes('>Guided question</span>'),'one counter: the section title (2.3.0)');
 assert.match(before,/<div class="tool-row scholar-tools"><button id="scholar-hint"[^>]*>Hint<\/button><\/div>\s*<div class="navrow actions scholar-q-nav">/,'Hint in the tool row, above the question nav');
 assert.match(before,/<h2 id="scholar-stem" class="stem"/);
 assert.equal((before.match(/class="item"/g)||[]).length,4,'the four answers are .item tiles');
 assert.match(before,/id="scholar-hint" aria-controls="scholar-stem">Hint</,'a Hint button');assert.ok(!before.includes('scholar-hint"><span'),'no hint text before Hint');
 assert.match(screens.scholarItemHtml({...base,hint:true}),new RegExp(`class="scholar-hint" id="scholar-hint-text" tabindex="-1"><span class="label">Hint</span> `));
 const w=(qn.key+1)%4,one=screens.scholarItemHtml({...base,tries:[w]});
 assert.equal((one.match(/class="back"/g)||[]).length,1,'a wrong pick shows only its own why');
 assert.match(one,/id="scholar-see" data-see="/,'a wrong pick points where to look again');assert.ok(!one.includes('scholar-takeaway'));
 const solved=screens.scholarItemHtml({...base,tries:[w,qn.key]});
 assert.equal((solved.match(/class="back"/g)||[]).length,4,'the right pick shows every why');assert.match(solved,/class="scholar-takeaway"/);assert.ok(!solved.includes('scholar-see'));
 assert.match(screens.scholarItemHtml({...base,tries:[w,(qn.key+2)%4]}),/sr-only">Answer revealed: <\/span>/,'a second wrong pick reveals the answer');
 assert.match(before,/<div class="excerpt scholar-example"><figure><p>[^<]*In the course: [^<]*\.<\/p><figcaption>Block Text · p\. \d+<\/figcaption>/,'the example\'s source sits under it in the attribution style');
 for(const x of s.byId.values()){const page=screens.scholarItemHtml({...base,item:x,tries:[0,1]}).replace(/<figure><p>In the course: [^<]*<\/p>/g,'');assert.doesNotMatch(page,/\b(the|this) course\b/i,`${x.id}: "the course" outside the example's closing line`);}
 assert.match(screens.scholarItemHtml({...base,open:{deeper:false}}),/data-section="deeper"><summary>/,'a closed section stays closed');
 // Nav: All terms in Previous term's place on the first term; Next term always last in row 1.
 assert.match(before,/<div class="navrow actions scholar-nav"><button id="scholar-list">/);
 const mid=screens.scholarItemHtml({...base,nav:{previous:{id:'p'},next:{id:'n'}},back:'Glossary'});
 assert.match(mid,/<div class="navrow actions scholar-nav"><button id="scholar-prev"[^]*id="scholar-next"[^]*id="scholar-list"[^]*id="scholar-return"/);
 assert.match(before,/id="scholar-prev-q"/,'question 2 can go back to question 1');assert.doesNotMatch(screens.scholarItemHtml({...base,q:0}),/id="scholar-prev-q"/,'question 1 has no Previous question');
 assert.equal(screens.seeLabel('picture:3',{kind:'steps'}),'Picture, step 4');assert.equal(screens.seeLabel('deeper'),'Deeper explanation');
 const list=screens.scholarListHtml({block,units:sc.unitsOf(s,it.block),unit:it.unit,items:sc.itemsFor(s,it.block,it.unit),done:{[it.id]:1}});
 assert.match(list,new RegExp(`data-scholar-item="${it.id}"`));assert.match(list,/1 of 2 right/);
});

test('Open in Scholar shows on a glossary entry and a flipped card only when the term has a Scholar item',()=>{
 const it=[...s.byId.values()][0],entry=g.byId.get(it.entry),block=bank.blocks.find(b=>b.id===it.block);
 // The glossary screen HTML with or without the Open in Scholar button.
 const gl=x=>screens.glossaryHtml({block,g,list:[],query:'',unit:0,entry,questionCount:()=>({standard:0,hard:0}),scholar:x});
 assert.match(gl(true),/id="gloss-open-scholar"/);assert.ok(!gl(false).includes('gloss-open-scholar'));
});

test('teal tone: >= 4.5:1 on sheet, paper and its soft fill, and its button text, in both themes',()=>{
 const css=read('styles.css');
 // The colour value of a CSS token in a scope, as a hex string such as #1a2b3c.
 const tok=(scope,name)=>{const h=css.match(new RegExp(`${scope}\\{[^}]*?--${name}:#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})\\b`))[1];return '#'+(h.length===3?[...h].map(c=>c+c).join(''):h);};
 // The relative luminance of a hex colour (WCAG formula).
 const lum=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(x=>x<=.03928?x/12.92:((x+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2];};
 // The contrast ratio of two hex colours (WCAG formula).
 const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
 for(const scope of [':root',':root\\[data-theme="dark"\\]']){
  const t=tok(scope,'scholar');
  for(const bg of ['sheet','paper','scholar-soft'])assert.ok(ratio(t,tok(scope,bg))>=4.5,`${scope} scholar on ${bg}: ${ratio(t,tok(scope,bg)).toFixed(2)}`);
  assert.ok(ratio(t,tok(scope,'blue-ink'))>=4.5,`${scope} button text on scholar`);
 }
 assert.match(css,/\[data-tone="scholar"\]\{--tone:var\(--scholar\);--tone-soft:var\(--scholar-soft\)\}/);
});

test('review 2026-11-16: a saved item that moved to another unit keeps the place in its new unit',()=>{
 const it=[...s.byId.values()][0];
 const st=sc.restoreScholarState({schema:1,block:it.block,unit:999,item:it.id,q:0,picks:{}},s);
 assert.equal(st.unit,it.unit);assert.equal(st.item,it.id);
});

test('review 2026-11-16: the saved place is restored only in its exact shape; a q past a shortened item is clamped and keeps the picks',()=>{
 const it=[...s.byId.values()][0],st={schema:1,block:it.block,unit:it.unit,item:it.id,q:1,picks:{}};
 assert.ok(sc.restoreScholarState(st,s));
 for(const bad of [{...st,extra:1},{...st,q:-1},{...st,q:1.5},{...st,item:null,q:1}])assert.equal(sc.restoreScholarState(bad,s),null);
 const pk=sc.pickKey(it.questions[1]),kept=sc.restoreScholarState({...st,schema:2,seen:[],q:99,picks:{[pk]:[it.questions[1].key]}},s);
 assert.equal(kept.q,it.questions.length-1,'an item that lost questions keeps the place at its last one');assert.deepEqual(kept.picks,{[pk]:[it.questions[1].key]},'and keeps the picks');
});

// 2.3.0 (the owner, 2026-11-16): question 2 is hands-on; the saved place is schema 2 with an exact migration from schema 1.
const qOf=t=>[...s.byId.values()].map(it=>[it,it.questions[0]]).find(([,q])=>q.type===t);
// A saved Scholar place at an item and one of its questions.
const open=(it,q)=>({...sc.moveScholar(sc.newScholarState(it.block,it.unit),{type:'item',id:it.id},s),q:it.questions.indexOf(q)});
test('2.3.0: every hands-on type is in Block 3 Scholar, as authored',()=>{
 const n={};for(const it of s.byId.values()){const t=it.questions[0].type;n[t]=(n[t]||0)+1;}
 // The authored file (data/scholar/B3.json: 86 items since the Block 3 Scholar plan of 2026-11-19, docs/reviews/2026-11-19-block3-scholar-plan.md)
 // sets the expected counts; one that is disabled (data/publication/disabled.json) is not served, so its type is not counted.
 const authored=JSON.parse(readFileSync(new URL('../content/scholar/B3.json',import.meta.url),'utf8')).items,servedEntries=new Set([...s.byId.values()].map(it=>it.entry));
 const want={};let off=0;for(const a of authored){if(servedEntries.has(a.entry))continue;off++;}
 for(const a of authored)if(servedEntries.has(a.entry)){const t=a.questions.find(q=>q.type).type;want[t]=(want[t]||0)+1;}
 for(const a of authored)if(!servedEntries.has(a.entry))assert.ok(offEntries.has(a.entry),`${a.entry} is missing but not disabled`);
 assert.equal(authored.length-off,s.byId.size);assert.deepEqual(n,want);for(const t of ['tap','order','sort','branch'])assert.ok(n[t]>0,`${t} is used`);
 const [it,q]=qOf('tap');assert.ok(q.answers.every(a=>a.at),'tap answers name picture parts');
});
test('2.3.0 order and sort: a check is an arrangement; two checks at most; the right one ends it; marks show which places are right',()=>{
 for(const t of ['order','sort']){
  const [it,q]=qOf(t);let st=open(it,q);const key=q.key,n=key.length;
  const wrong=t==='order'?[...key].reverse():key.map(g=>1-g),wrong2=t==='order'?[...key.slice(1),key[0]]:key.map((g,i)=>i?g:1-g);
  st=sc.moveScholar(st,{type:'answer',value:wrong},s);assert.equal(sc.resolved(q,st.picks[sc.pickKey(q)]),false);
  assert.deepEqual(sc.checkMarks(q,wrong),wrong.map((x,i)=>x===key[i]));
  assert.equal(sc.moveScholar(st,{type:'answer',value:wrong},s),st,'the same check again changes nothing');
  assert.equal(sc.moveScholar(st,{type:'answer',value:[0]},s),st,'a damaged arrangement is ignored');
  const two=sc.moveScholar(st,{type:'answer',value:wrong2},s);assert.ok(sc.resolved(q,two.picks[sc.pickKey(q)])&&!sc.right(q,two.picks[sc.pickKey(q)]),'a second wrong check ends it');
  assert.equal(sc.moveScholar(two,{type:'answer',value:key},s),two,'no third check');
  const ok=sc.moveScholar(st,{type:'answer',value:key},s);assert.ok(sc.right(q,ok.picks[sc.pickKey(q)]));
  assert.ok(sc.triesFit(q,ok.picks[sc.pickKey(q)])&&!sc.triesFit(q,[[...key,0]]));
  assert.equal(n,t==='order'?q.steps.length:q.items.length);
 }
});
test('2.3.0 branch: one decision at a time; a decision ends on its key or its last allowed try; right needs every key',()=>{
 const [it,q]=qOf('branch');let st=open(it,q);
 assert.equal(sc.currentDecision(q,[]),0);
 const d0=q.steps[0],w=(d0.key+1)%d0.choices.length;
 st=sc.moveScholar(st,{type:'answer',index:w},s);assert.deepEqual(st.picks[sc.pickKey(q)],[[w]]);
 if(d0.choices.length===3)assert.equal(sc.currentDecision(q,st.picks[sc.pickKey(q)]),0,'one wrong pick of three: still this decision');
 st=sc.moveScholar(st,{type:'answer',index:d0.key},s);
 if(d0.choices.length===3)assert.equal(sc.currentDecision(q,st.picks[sc.pickKey(q)]),1,'the key moves on');
 let tries=st.picks[sc.pickKey(q)];for(let k=sc.currentDecision(q,tries);!sc.resolved(q,tries);k=sc.currentDecision(q,tries)){st=sc.moveScholar(st,{type:'answer',index:q.steps[k].key},s);tries=st.picks[sc.pickKey(q)];}
 assert.ok(sc.resolved(q,tries));assert.equal(sc.right(q,tries),d0.choices.length===3,'a revealed decision is not right');
 assert.ok(sc.triesFit(q,tries));
});
test('2.3.0 saved place: schema 1 migrates exactly (place kept, seen [], picks dropped); picks are keyed by content version; seen is kept',()=>{
 const [it,q]=qOf('order'),q1=it.questions[1];
 const v1={schema:1,block:it.block,unit:it.unit,item:it.id,q:1,picks:{[q1.id]:[q1.key],[q.id]:[2]}};
 const st=sc.restoreScholarState(v1,s);
 assert.deepEqual(st,{schema:2,block:it.block,unit:it.unit,item:it.id,q:1,picks:{},seen:[]},'2.2 picks cannot be matched to the content they were made on (fresh review, MAJOR 1)');
 for(const bad of [{...v1,schema:'1'},{...st,schema:'2'},{...v1,picks:{[q1.id]:[0,1,2]}}])assert.equal(sc.restoreScholarState(bad,s),null,'exact schema numbers only; damaged schema 1 picks rejected (MAJOR 2)');
 const ok={...st,picks:{[sc.pickKey(q1)]:[q1.key],[`${q1.id}@00000000`]:[q1.key]}};
 assert.deepEqual(sc.restoreScholarState(ok,s).picks,{[sc.pickKey(q1)]:[q1.key]},'a pick made on another content version of the same question is dropped');
 const v2={...st,seen:[it.id,'S-gone',it.id]};assert.deepEqual(sc.restoreScholarState(v2,s).seen,[it.id],'unknown and repeated ids dropped');
 assert.equal(sc.restoreScholarState({...v1,seen:[]},s),null,'schema 1 has no seen key');
 assert.equal(sc.restoreScholarState({...st,seen:undefined},s),null);
 assert.deepEqual(sc.moveScholar(st,{type:'seen',id:it.id},s).seen,[it.id]);
 const seen=sc.moveScholar(st,{type:'seen',id:it.id},s);assert.equal(sc.moveScholar(seen,{type:'seen',id:it.id},s),seen,'seen once');
});

test('2.3.0 term page: each hands-on type renders without drag (buttons, radios, tiles) and ends with every why and the takeaway',()=>{
 const block=bank.blocks.find(b=>b.id===3),nav={previous:null,next:null};
 for(const t of ['tap','order','sort','branch']){
  const [it,q]=qOf(t),base={block,item:it,q:0,nav,done:()=>false};
  const html=screens.scholarItemHtml(base);
  assert.match(html,new RegExp(`class="scholar-q" data-type="${t}"`));assert.match(html,/<p class="label scholar-task">/);
  assert.doesNotMatch(html,/draggable|ondrag/,'no drag');
  if(t==='tap'){assert.equal((html.match(/data-tap="\d"/g)||[]).length>=4,true,'every answer has a target on the picture');assert.equal((html.match(/class="item"/g)||[]).length,4,'and a tile');}
  if(t==='order'){assert.equal((html.match(/data-move="\d" data-dir="-1"/g)||[]).length,q.steps.length);assert.match(html,/id="scholar-check"[^>]*>Check order</);}
  if(t==='sort'){assert.equal((html.match(/type="radio" name="sort-\d"/g)||[]).length,q.items.length*2);assert.match(html,/id="scholar-check"[^>]*disabled>Check</,'Check waits until every item has a group');}
  if(t==='branch'){assert.equal((html.match(/data-decision=/g)||[]).length,1,'one decision at a time');}
  const tries=t==='tap'?[q.key]:t==='order'||t==='sort'?[q.key]:q.steps.map(d=>[d.key]);
  const done=screens.scholarItemHtml({...base,tries});
  assert.match(done,/class="scholar-takeaway"/);assert.ok(!done.includes('id="scholar-check"'));
  const whys=t==='tap'?4:t==='order'?q.steps.length:t==='sort'?q.items.length:q.steps.reduce((a,d)=>a+d.choices.length,0);
  assert.equal((done.match(/class="back"/g)||[]).length,whys,`${t}: every why shows at the end`);
 }
 const [it,q]=qOf('order'),wrong=[...q.key].reverse();
 const marked=screens.scholarItemHtml({block,item:it,q:0,nav,done:()=>false,tries:[wrong],draft:wrong});
 assert.ok(marked.includes('is-wrong'),'a wrong check marks the rows');assert.match(marked,/scholar-see/,'and points where to look again');
});

test('gentler right / wrong in Scholar (the owner, 2026-11-16): labels keep >= 4.5:1 on the soft fills, in both themes',()=>{
 const css=read('styles.css');
 // The colour value of a CSS token in a scope, as a hex string such as #1a2b3c.
 const tok=(scope,name)=>{const h=css.match(new RegExp(`${scope}\\{[^}]*?--${name}:#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{3})\\b`))[1];return '#'+(h.length===3?[...h].map(c=>c+c).join(''):h);};
 // The relative luminance of a hex colour (WCAG formula).
 const lum=h=>{const c=[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255).map(x=>x<=.03928?x/12.92:((x+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2];};
 // The contrast ratio of two hex colours (WCAG formula).
 const ratio=(a,b)=>{const [x,y]=[lum(a),lum(b)].sort((p,q)=>q-p);return (x+.05)/(y+.05);};
 for(const scope of [':root',':root\\[data-theme="dark"\\]']){
  for(const [fg,bg] of [['good','good-quiet'],['bad','bad-quiet'],['ink','good-quiet'],['ink','bad-quiet'],['muted','good-quiet'],['muted','bad-quiet']])
   assert.ok(ratio(tok(scope,fg),tok(scope,bg))>=4.5,`${scope} ${fg} on ${bg}: ${ratio(tok(scope,fg),tok(scope,bg)).toFixed(2)}`);
  assert.ok(lum(tok(scope,'good-quiet'))!==lum(tok(scope,'good-soft')),'a fill of its own, not the other modes\' one');
 }
 // 2.5.3 (the owner, 2026-11-17): the quiet look is every mode's answer tile, not a Scholar override; labels keep the strong colour.
 assert.match(css,/&\.correct\{border-color:var\(--good-quiet-line\);background:var\(--good-quiet\);& :is\(\.feedback-label,\.letter\)\{color:var\(--good\)/);
 assert.match(css,/&\.wrong\{border-color:var\(--bad-quiet-line\);background:var\(--bad-quiet\);& :is\(\.feedback-label,\.letter\)\{color:var\(--bad\)/);
 assert.match(css,/&\.is-right\{border-color:var\(--good-quiet-line\);background:var\(--good-quiet\)/);
 // Tap picture marks: the picture alone must show the state at 3:1 or more (WCAG 1.4.11; fresh review 2026-11-16).
 for(const scope of [':root',':root\\[data-theme="dark"\\]'])for(const m of ['good-mark','bad-mark'])for(const bg of ['sheet','paper','scholar-soft'])
  assert.ok(ratio(tok(scope,m),tok(scope,bg))>=3,`${scope} ${m} on ${bg}: ${ratio(tok(scope,m),tok(scope,bg)).toFixed(2)}`);
 assert.doesNotMatch(css,/\.scholar-decision\{[^}]*opacity/,'finished decisions are not faded (their why keeps its contrast)');
});
test('reset guided questions (the owner, 2026-11-16, "per-term only"): one term; other terms keep their picks',()=>{
 const [it,q]=qOf('sort'),q1=it.questions[1],other=[...s.byId.values()].find(x=>x.id!==it.id);
 let st=open(it,q1);st=sc.moveScholar(st,{type:'answer',index:q1.key},s);
 st={...st,picks:{...st.picks,[sc.pickKey(other.questions[1])]:[0]}};
 const one=sc.moveScholar({...st,q:0},{type:'reset',item:it.id},s);
 assert.deepEqual(sc.triesOf(one,q1),[]);assert.equal(one.q,0);assert.deepEqual(sc.triesOf(one,other.questions[1]),[0],'another term keeps its picks');
 assert.equal(sc.moveScholar(st,{type:'reset',unit:it.unit},s),st,'no unit-level reset');
 const block=bank.blocks.find(b=>b.id===it.block),nav={previous:null,next:null};
 assert.ok(screens.scholarItemHtml({block,item:it,q:0,nav,done:()=>false,started:true}).includes('id="scholar-reset"'));
 assert.ok(!screens.scholarItemHtml({block,item:it,q:0,nav,done:()=>false}).includes('id="scholar-reset"'));
 assert.ok(!screens.scholarListHtml({block,units:[it.unit],unit:it.unit,items:sc.itemsFor(s,it.block,it.unit)}).includes('reset'),'no reset on the term list');
});
test('fresh review 2026-11-16: a failed order or sort task is visibly revealed, never green; branch keys are spread; damaged tries rejected',()=>{
 const block=bank.blocks.find(b=>b.id===3),nav={previous:null,next:null};
 for(const t of ['order','sort']){
  const [it,q]=qOf(t),w1=t==='order'?[...q.key].reverse():q.key.map(g=>1-g),w2=t==='order'?[...q.key.slice(1),q.key[0]]:q.key.map((g,i)=>i?g:1-g);
  const failed=screens.scholarItemHtml({block,item:it,q:0,nav,done:()=>false,tries:[w1,w2]});
  assert.match(failed,/class="feedback-label scholar-revealed">Answer revealed/,`${t}: a visible revealed line`);
  assert.ok(!failed.includes('is-right')&&failed.includes('is-revealed'),`${t}: rows are not green after two wrong checks`);
  const solved=screens.scholarItemHtml({block,item:it,q:0,nav,done:()=>false,tries:[q.key]});
  assert.ok(solved.includes('is-right')&&!solved.includes('scholar-revealed'),`${t}: a solved task is green`);
  assert.equal(sc.triesFit(q,[w1,w1]),false,`${t}: the same check twice is damage`);
 }
 const keys=[...s.byId.values()].flatMap(it=>it.questions.filter(q=>q.type==='branch').flatMap(q=>q.steps.map(d=>d.key)));
 assert.ok(Math.max(...[0,1,2].map(k=>keys.filter(x=>x===k).length))<=keys.length/2,`branch keys spread: ${keys}`);
 const [,bq]=qOf('branch'),d0=bq.steps[0];
 assert.equal(sc.triesFit(bq,[[d0.key,(d0.key+1)%d0.choices.length]]),false,'a pick after a decision\'s key is damage');
});

// Fresh review 2026-11-16 (MAJOR): at start only the saved place's block file loads; the other blocks' picks and seen
// terms must survive until their block loads, and are then checked against its content.
test('per-block files: progress of a block that is not loaded is kept, then checked when it loads',()=>{
 const blocks=Object.keys(ix0.blocks);assert.ok(blocks.length>=2,'two blocks ship');
 const [b1,b2]=blocks,f1=JSON.parse(read(ix0.blocks[b1].file)),f2=JSON.parse(read(ix0.blocks[b2].file));
 const it1=Object.values(f1.units)[0][0],it2=Object.values(f2.units)[0][0],q1=it1.questions[0],q2=it2.questions[0];
 const raw={...sc.newScholarState(it2.block,it2.unit),item:it2.id,picks:{[sc.pickKey(q1)]:[q1.key],[sc.pickKey(q2)]:[q2.key],[`S-B${b1}-U1-gone-Q1@x`]:[0]},seen:[it1.id,it2.id]};
 const only2=sc.addScholarBlock(idx,f2),st=sc.restoreScholarState(raw,only2);
 assert.deepEqual(Object.keys(st.picks).sort(),[sc.pickKey(q1),sc.pickKey(q2),`S-B${b1}-U1-gone-Q1@x`].sort(),'the unloaded block keeps its picks (shape checked only)');
 assert.deepEqual(st.seen,[it1.id,it2.id],'and its seen terms');
 const both=sc.addScholarBlock(only2,f1),fit=sc.refitScholarState(st,both);
 assert.deepEqual(Object.keys(fit.picks).sort(),[sc.pickKey(q1),sc.pickKey(q2)].sort(),'once loaded, a pick of a removed question is dropped');
 assert.deepEqual(fit.seen,[it1.id,it2.id]);
 assert.deepEqual(Object.keys(sc.restoreScholarState({...raw,picks:{'S-B99-U1-x-Q1@v':[0]}},only2).picks),[],'a block not in the index is dropped');
});
test('2.4.2 (the owner, 2026-11-16): hands-on first, sort names wrap, half-width question nav, rows hold their tallest height',()=>{
 const css=read('styles.css'),app=appSource();
 assert.match(css,/\.scholar-q-nav\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\);& >button\{width:100%;min-width:0;white-space:normal/,'Previous / Next question: each half the box');
 assert.match(css,/\.scholar-sort-seg\{[^}]*& label\{[^}]*min-width:0;[^}]*white-space:normal;overflow-wrap:anywhere/,'a long group name wraps, never cut off');
 assert.match(css,/\.scholar-row\{[^}]*min-height:var\(--row-hold,0px\)/);
 assert.match(app,/function holdScholarHeights\(item,qn\)\{[^]*for\(const li of list\.children\)li\.style\.setProperty\('--row-hold',`\$\{scholarHold\.get\(key\)\}px`\)/,'every row the tallest answered row, on every width (2.5.0)');
 for(const t of ['order','sort']){
  const it=[...s.byId.values()].find(x=>x.questions[0].type===t),qn=it.questions[0],[marked,end]=screens.scholarRowProbes(it,qn),n=(t==='order'?qn.steps:qn.items).length;
  assert.equal((marked.match(/<span class="feedback-label">/g)||[]).length,n,`${t}: the check probe has a mark line on every row`);
  assert.equal((end.match(/class="back"/g)||[]).length,n,`${t}: the end probe has the why on every row`);
 }
});
