// Scholar umbrellas, picture part buttons, the 2.6.0 review (G2-G5), the term list, sort and order row shuffle, and the
// unit flow and term search (2.5.3 and later), through the real exported APIs. The earlier Scholar tests are in
// scholar.test.mjs.
// Inputs: site/dist scholar.json and its block files, glossary.json, questions.json, styles.css, data/scholar/B5.json
// and the app sources.
// Run: node --test site/tests/scholar-flow.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as sc from '../scholar.mjs';
import * as screens from '../screens.mjs';
import {pictureHtml} from '../pictures.mjs';
import {restoreGlossary} from '../glossary.mjs';
import {validateBank} from '../storage.mjs';
import {offEntries} from './expected-counts.mjs';

const dist=new URL('../',import.meta.url);
// Read a file of site/dist as text.
const read=name=>readFileSync(new URL(name,dist),'utf8');
// scholar.json is the index (schema 2); each block's items are in its own file, added with addScholarBlock (the owner, 2026-11-16, "2 a").
const ix0=JSON.parse(read('scholar.json')),idx=sc.restoreScholar(ix0),first='3',raw=JSON.parse(read(ix0.blocks[first].file)),s=sc.addScholarBlock(idx,raw),g=restoreGlossary(JSON.parse(read('glossary.json')));
const bank=validateBank(JSON.parse(read('questions.json')));

// Umbrella terms (2.5.3, the owner 2026-11-17: thin concepts "merged into overarching concepts like an umbrella").
test('umbrellas: a covered entry opens its umbrella at the picture part that shows it; damaged covers are rejected',()=>{
 const b5=JSON.parse(read(ix0.blocks['5'].file)),s5=sc.addScholarBlock(idx,b5),covers=ix0.blocks['5'].covers;
 // The authored umbrellas (data/scholar/B5.json) are all approved; a pair whose entry or umbrella is disabled is not served, so it is not checked.
 const authored=Object.fromEntries(JSON.parse(readFileSync(new URL('../content/scholar/B5.json',import.meta.url),'utf8')).items.flatMap(x=>(x.covers||[]).map(c=>[c.entry,[x.entry,c.part]])));
 assert.ok(Object.keys(authored).length>=14,'Block 5 has the approved umbrellas');
 const live=Object.fromEntries(Object.entries(authored).filter(([e,[h]])=>!offEntries.has(e)&&!offEntries.has(h)));
 if(!offEntries.size)assert.deepEqual(live,authored);
 assert.deepEqual(covers||{},live,'the index serves exactly the approved umbrellas that are not disabled');
 assert.ok(s5&&covers&&Object.keys(covers).length>0);
 // The approved pairs by name (2.5.3), each checked while neither side is disabled.
 for(const [e,want] of [['adware','malware'],['repudiation','stride'],['top-secret','classified-information'],['patching','availability-b5']])
  if(!offEntries.has(e)&&!offEntries.has(want))assert.equal(covers[e]?.[0],want,e);
 for(const [e,[host,part]] of Object.entries(covers)){
  const before=sc.itemForEntry(idx,5,e),after=sc.itemForEntry(s5,5,e);
  assert.equal(before.entry,host);assert.equal(before.part,part,'the index alone answers Open in Scholar');
  assert.equal(after.entry,host);assert.equal(after.part,part);assert.ok(after.covers.some(c=>c.entry===e&&c.part===part));
  assert.ok(!Object.values(ix0.blocks['5'].units).flat().includes(e),'a covered entry has no item of its own');
  assert.ok(g.byId.get(e),'the covered entry stays in the glossary');
 }
 const hosts=[...new Set(Object.values(covers).map(([h])=>h))],h=hosts.includes('malware')?'malware':hosts[0],ce=Object.keys(covers).find(e=>covers[e][0]===h);
 const mine=Object.keys(covers).filter(e=>covers[e][0]===h),terms=mine.map(e=>g.byId.get(e).term),esc=t=>t.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
 const it=s5.byId.get(sc.itemForEntry(s5,5,ce).id),html=screens.scholarItemHtml({block:{id:5},item:it,q:0,nav:{},done:()=>false});
 assert.match(html,/class="scholar-also"><span class="label">Also covers<\/span> <button type="button" class="link-button" data-see="picture:\d+">[^<]+<\/button>/);
 mine.forEach((e,k)=>assert.ok(html.includes(`data-see="picture:${covers[e][1]}">${esc(terms[k])}</button>`),`${terms[k]}: a button to its picture part`));
 const list=screens.scholarListHtml({block:{id:5,units:[{id:1,title:'U1'}]},units:[1],unit:1,items:[it]});
 assert.deepEqual(list.match(/scholar-also">Also: ([^<]*)</)[1].split(' · ').sort(),terms.map(esc).sort());
 if(h==='malware'&&!offEntries.has('adware')&&!offEntries.has('spyware'))assert.match(list,/scholar-also">Also: (Adware · Spyware|Spyware · Adware)</);
 const other=Object.values(ix0.blocks['5'].units).flat().find(x=>x!==h);
 // The Scholar index with the covers of block 5 replaced by the given value.
 const put=c=>({...ix0,blocks:{...ix0.blocks,5:{...ix0.blocks['5'],covers:c}}});
 const bad=[put({[ce]:['nope',0]}),put({[h]:[other,0]}),put([])];
 for(const x of bad)assert.equal(sc.restoreScholar(x),null);
 const ixm=sc.restoreScholar(put({...covers,[ce]:[covers[ce][0],covers[ce][1]+1]}));
 assert.equal(sc.addScholarBlock(ixm,b5),null,'a block file whose covers differ from the index is rejected');
 const dropped=structuredClone(b5);for(const items of Object.values(dropped.units))for(const x of items)if(x.entry===h)delete x.covers;
 assert.equal(sc.addScholarBlock(idx,dropped),null,'a block file that drops an umbrella\'s covers is rejected (fresh review 2.5.3)');
 const twice=structuredClone(b5);for(const items of Object.values(twice.units))for(const x of items)if(x.entry===h)x.covers=[x.covers[0],x.covers[0]];
 assert.equal(sc.addScholarBlock(idx,twice),null,'a block file that lists one cover twice is rejected (second fresh review)');
});

test('picture part buttons (the owner, 2026-11-17: "buttons are varying width"): an equal-width grid on its own line',()=>{
 const css=read('styles.css');
 assert.match(css,/\.pic-parts\{display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(css,/\.pic-controls\{[^\n]*\n  &:has\(\.pic-parts\)\{flex-wrap:wrap;& \.pic-parts\{flex:1 0 100%\}\}\}/);
 // Play/pause comes first in the page as on screen, so keyboard focus follows the visual order (fresh review 2.5.3, WCAG 2.4.3).
 const ex=[...sc.addScholarBlock(idx,JSON.parse(read(ix0.blocks['5'].file))).byId.values()].find(it=>it.picture.kind==='explore');
 assert.match(pictureHtml(ex.picture,-1),/<div class="pic-controls"><button type="button" id="pic-play"[^]*<div class="pic-parts"/);
});

test('2.6.0 Scholar review G2-G5: Study in Scholar, unit progress and next term, related terms, unit review deck and screen',()=>{
 const items=[...s.byId.values()].filter(it=>it.block===Number(first)),unit=items[0].unit,inUnit=items.filter(it=>it.unit===unit);
 const block=bank.blocks.find(b=>b.id===Number(first));
 // G2: the term pop-up offers Scholar only when asked to.
 const content={title:'T',expansion:'',entry:null,see:[]};
 assert.match(screens.termPopoverHtml(content,{scholar:true}),/id="term-pop-scholar"[^>]*>Study in Scholar</);
 assert.doesNotMatch(screens.termPopoverHtml(content),/term-pop-scholar/);
 // G3: unit count of done terms; the next term not done is a button; Review this unit only when asked.
 const done={[inUnit[0].id]:inUnit[0].questions.length};
 const list=screens.scholarListHtml({block,units:[unit],unit,items:inUnit,done,todo:inUnit[1],review:true});
 assert.match(list,new RegExp(`${inUnit.length} terms · 1 done`));
 assert.match(list,new RegExp(`class="actions scholar-todo"><button[^>]*data-scholar-next="${inUnit[1].id}"`));
 assert.match(list,/id="scholar-review"/);
 assert.doesNotMatch(screens.scholarListHtml({block,units:[unit],unit,items:inUnit}),/scholar-todo|scholar-review"/);
 // G5: a related term with an item opens it in Scholar; one without opens its glossary pop-up.
 const it=inUnit[0],nav={previous:null,next:null};
 const page=screens.scholarItemHtml({block,item:it,q:0,nav,done:()=>false,related:[{id:'x',term:'Other Term',item:inUnit[1].id,part:2},{id:'y',term:'Glossary Only',item:null}]});
 assert.match(page,new RegExp(`class="scholar-related"><span class="label">Related</span> <button[^>]*data-scholar-item="${inUnit[1].id}" data-part="2">Other Term</button>\u00a0· <button[^>]*term-link" data-term="y"`));
 assert.doesNotMatch(screens.scholarItemHtml({block,item:it,q:0,nav,done:()=>false}),/scholar-related/);
 // G4: a deck holds at most n questions, at most one per term, from the unit's own terms.
 let r=0;const rnd=()=>((r=(r*9301+49297)%233280)/233280);
 const deck=sc.reviewDeck(inUnit,10,rnd);
 assert.equal(deck.length,Math.min(10,inUnit.length));
 assert.equal(new Set(deck.map(d=>d.item)).size,deck.length,'one question per term');
 for(const d of deck){const x=inUnit.find(y=>y.id===d.item);assert.ok(x&&d.q>=0&&d.q<x.questions.length);}
 assert.deepEqual(sc.reviewDeck([],10),[]);
 const d0=deck[0],x0=inUnit.find(y=>y.id===d0.item),qn=x0.questions[d0.q];
 const scr=screens.scholarReviewHtml({block,unit,item:x0,qn,k:0,total:deck.length});
 assert.match(scr,new RegExp(`Review: question 1 of ${deck.length}`));
 assert.match(scr,/id="scholar-stem"/);assert.doesNotMatch(scr,/id="scholar-see"/,'no Look again: the reading sections are not on screen');
 assert.match(screens.scholarReviewHtml({block,unit,item:x0,qn,k:deck.length-1,total:deck.length}),/id="scholar-review-end"/);
});

test('term list (2.6.3, the owner 2026-11-17): each entry shows its glossary definition; a long term shows its glossary short form',()=>{
 const block={id:5,units:[{id:1,title:'U1'}]},glossOf=id=>g.byId.get(id)||null;
 const it={id:'S-B5-U1-x',entry:'x',term:'Complementary Metal-Oxide-Semiconductor',summary:'Scholar summary',questions:[]};
 // A fake glossary lookup: it knows one entry id ('x') and returns nothing for any other.
 const fake=id=>id==='x'?{aliases:['CMOS'],short:'The setup program.'}:null;
 const html=screens.scholarListHtml({block,units:[1],unit:1,items:[it],glossOf:fake});
 assert.match(html,/<strong>CMOS<span class="sr-only"> \(Complementary Metal-Oxide-Semiconductor\)<\/span><\/strong><span>The setup program\.<\/span>/);
 const short={...it,term:'CIA Triad'},plain=screens.scholarListHtml({block,units:[1],unit:1,items:[short],glossOf:fake});
 assert.match(plain,/<strong>CIA Triad<\/strong><span>The setup program\.<\/span>/,'a term of 24 characters or fewer keeps its name');
 assert.match(screens.scholarListHtml({block,units:[1],unit:1,items:[it]}),/<strong>Complementary Metal-Oxide-Semiconductor<\/strong><span>Scholar summary<\/span>/,'without the glossary: the Scholar texts');
 for(const x of s.byId.values())assert.ok(glossOf(x.entry)?.short,`${x.id}: a glossary definition exists`);
});

// Sort and order row order (the owner, 2026-11-18: "toggles in guided questions always are left-right-left [...] and
// lack variety"): the app shuffles the rows once per question id; picks stay keyed by item index.
test('sort rows and order cards: a fixed shuffled order per question, no tell-tale pattern, picks keyed by item',()=>{
 const all=[];for(const b of Object.values(ix0.blocks))for(const it of Object.values(JSON.parse(read(b.file)).units).flat())all.push(...it.questions);
 const sorts=all.filter(q=>sc.typeOf(q)==='sort'),orders=all.filter(q=>sc.typeOf(q)==='order');
 assert.ok(sorts.length>=20&&orders.length>=20,`enough tasks (${sorts.length} sort, ${orders.length} order)`);
 let strict=0,left=0;
 for(const q of sorts){const p=sc.rowOrder(q);
  assert.deepEqual([...p].sort((a,b)=>a-b),[...q.items.keys()],`${q.id}: a permutation of the rows`);
  assert.deepEqual(sc.rowOrder({...q}),p,`${q.id}: the same order every time`);
  const g=p.map(i=>q.key[i]);if(g.every((x,i)=>!i||x!==g[i-1]))strict++;if(g[0]===0)left++;
  assert.notEqual(g.join(),[...g].sort().join(),`${q.id}: not listed group by group`);}
 assert.ok(strict/sorts.length<=0.2,`strict alternation ${strict} of ${sorts.length}`);
 assert.ok(left/sorts.length>=0.35&&left/sorts.length<=0.65,`first row left ${left} of ${sorts.length}`);
 for(const q of orders){const p=sc.rowOrder(q);assert.notDeepEqual(p,q.key,`${q.id}: an order task never starts solved`);}
 assert.equal(sc.rowOrder(all.find(q=>sc.typeOf(q)==='choose')),null,'A-D questions keep their answer order');
 // The page lists the rows in that order, each with its own item index as the radio name.
 const it=[...s.byId.values()].find(x=>x.questions.some(q=>sc.typeOf(q)==='sort')),q=it.questions.find(x=>sc.typeOf(x)==='sort');
 const html=screens.scholarItemHtml({block:Number(first),item:it,q:0,nav:{}});
 const names=[...html.matchAll(/name="sort-(\d+)"/g)].map(m=>+m[1]).filter((v,i,a)=>a.indexOf(v)===i);
 assert.deepEqual(names,sc.rowOrder(q),'the page shows the rows in the shuffled order');
});

// Unit flow and term search (the owner, 2026-11-18, polish scope).
test('list: unit buttons carry done/total, a done unit offers the next unit, the search lists matches from every unit',()=>{
 const block={id:5,title:'Test',units:[{id:1,title:'One'},{id:2,title:'Two'}]};
 const a={id:'a',entry:'a',unit:1,term:'Alpha firewall',summary:'Filters traffic.',questions:[{}]},b={id:'b',entry:'b',unit:2,term:'Beta',summary:'Firewall rules.',questions:[{}]};
 const base={block,units:[1,2],unit:1,items:[a],done:{a:1},todo:null,unitDone:{1:{done:1,total:1},2:{done:0,total:1}},nextUnit:2};
 const html=screens.scholarListHtml(base);
 assert.match(html,/<span class="sr-only">Unit 1, 1 of 1 done<\/span><small class="scholar-unit-done" aria-hidden="true">1\/1<\/small>/);
 assert.match(html,/Unit 1 done\./);assert.match(html,/id="scholar-next-unit"[^>]*data-unit="2"/);
 assert.doesNotMatch(screens.scholarListHtml({...base,nextUnit:null}),/scholar-next-unit/,'no Next unit on the last unit');
 const found=screens.scholarListHtml({...base,query:'firewall',matches:[a,b]});
 assert.match(found,/2 matches in Block 5/);assert.match(found,/data-scholar-item="b"><strong>Beta<\/strong><span class="scholar-also">Unit 2<\/span>/);
 assert.doesNotMatch(found,/Unit 1 done/,'the search replaces the unit list');
 assert.match(screens.scholarListHtml({...base,query:'zzz',matches:[]}),/No term matches/);
});

test('term page: the last term of a unit offers Next unit (the first term of the next unit); the Mode card shows no term count',()=>{
 const it=[...s.byId.values()][0];
 const nu={id:'S-B5-U3-x',unit:3,term:'First of three'};
 const last=screens.scholarItemHtml({block:Number(first),item:it,q:0,nav:{previous:null,next:null,nextUnit:nu}});
 assert.match(last,/id="scholar-next-unit"[^>]*data-scholar-item="S-B5-U3-x" aria-label="Next unit: Unit 3, First of three"/,'Next unit opens the first term of the next unit');
 assert.doesNotMatch(screens.scholarItemHtml({block:Number(first),item:it,q:0,nav:{previous:null,next:it,nextUnit:nu}}),/scholar-next-unit/,'Next term wins while there is one');
 const blk={id:5,title:'T'};
 // 2.13.0 (the owner, 2026-11-24): the Scholar card on the Mode screen no longer shows "N of M terms done".
 assert.doesNotMatch(screens.studyHubHtml({block:blk,scholar:true}),/terms done/);
});

test('picture step time, unit progress, next unit and term search (pure helpers)',()=>{
 assert.equal(sc.picMs('Short.'),2500,'never under 2.5 s');assert.equal(sc.picMs(Array(40).fill('w').join(' ')),6000,'never over 6 s');
 assert.equal(sc.picMs(Array(20).fill('w').join(' ')),800+180*20);
 const b=Number(first),units=sc.unitsOf(s,b),st={block:b,unit:units[0],item:null,q:0,picks:{},seen:[]};
 const m=sc.listModel(s,st,'',()=>'');
 assert.deepEqual(m.units,units);assert.equal(m.unitDone[units[0]].done,0);assert.equal(m.unitDone[units[0]].total,sc.itemsFor(s,b,units[0]).length);
 assert.equal(m.nextUnit,units[1]??null);assert.equal(sc.nextUnit(s,{...st,unit:units.at(-1)}),null,'none after the last unit');
 const it=m.items[0],word=it.term.split(' ')[0];
 assert.ok(sc.listModel(s,st,word.toUpperCase()).matches.some(x=>x.id===it.id),'search ignores case');
 assert.deepEqual(sc.listModel(s,st,'zzqqxx').matches,[]);assert.deepEqual(m.matches,[],'no query, no matches');
});
