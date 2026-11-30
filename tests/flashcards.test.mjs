// Tests for Flash Cards (site/dist/flashcards.mjs): the catalog, card order and sides, hidden faces, card sets, card-set
// migration and saving. Reads the served cards.json and questions.json.
// Run: node --test site/tests/flashcards.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { CATALOG, loadBank, seeded } from './fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { eligible } from '../engine.mjs';
import { previewCards, startCards, moveCards, cardHtml, restoreCardSets, addCardToSet, removeSavedCard, cardsInSet, savedSetsHtml, setEntries, MERGED_CARDS, MANUAL_ID, MISSED_ID, manualHas } from '../flashcards.mjs';
import * as flashcardsModule from '../flashcards.mjs';
import {HARD,CARDS,offCards} from './expected-counts.mjs'; // derived from the approval files (system audit 2026-11-09)
const bank = loadBank();
const cards = previewCards(bank.questions, CATALOG);
// A question whose card or term is disabled (content/disabled.json) has no card.
const cardOff = q => offCards.has(q.id);

test('catalog covers every scoped normal Easy/Medium record and excludes Hard', () => {
  // 189 normal questions, 2 approved merges (2026-11-07): 187 cards; merged questions study the kept card.
  assert.equal(cards.length,CARDS); // withdrawal 2026-11-09 (the owner): B4-U1-Q023, B4-H-U1-Q009, B4-H-U6-Q001
  assert.deepEqual(cards.map(c=>c.questionId).sort(),bank.questions.filter(q=>q.studyMode!=='Hard' && ['Easy','Medium'].includes(q.difficulty) && !MERGED_CARDS[q.id] && !cardOff(q)).map(q=>q.id).sort());
  assert.deepEqual(MERGED_CARDS,{}); // Block 5 new bank, 2026-11-15: the Block 5 Firewall merge (the owner, 2026-11-10, D9) left with the old bank, as the two Block 4 merges did (Block 4 new bank, 2026-11-15)
  assert.equal(new Set(cards.map(c=>c.questionId)).size,cards.length);
  for (const card of cards) {
    const q=bank.questions.find(q=>q.id===card.questionId);
    assert.notEqual(q.studyMode,'Hard');
    assert.ok(['Easy','Medium'].includes(q.difficulty));
    assert.equal(card.reviewCue,q.reviewCue);
    assert.ok(card.term.trim() && card.definition.trim());
  }
  for (let unit=1;unit<=8;unit++) {
    const scope=eligible(bank.questions,[unit],'Slides and Text',4);
    // A merged question in scope brings the kept card (Unit 3 shows the Unit 1 Domain card).
    assert.deepEqual(previewCards(scope, CATALOG).map(c=>c.questionId).sort(),[...new Set(scope.filter(q=>q.studyMode!=='Hard' && ['Easy','Medium'].includes(q.difficulty) && !cardOff(q)).map(q=>MERGED_CARDS[q.id]||q.id))].sort());
  }
  // Block 5 is served since 2026-11-10 (the owner bank approval): each unit's scope brings its own cards; an unknown block brings none.
  for (let unit=1;unit<=7;unit++) {
    const scope=eligible(bank.questions,[unit],'Slides and Text',5);
    assert.ok(scope.length,`B5 unit ${unit}`);
    assert.deepEqual(previewCards(scope, CATALOG).map(c=>c.questionId).sort(),[...new Set(scope.filter(q=>q.studyMode!=='Hard' && ['Easy','Medium'].includes(q.difficulty) && !cardOff(q)).map(q=>MERGED_CARDS[q.id]||q.id))].sort());
  }
  assert.deepEqual(previewCards(eligible(bank.questions,[1],'Slides and Text',6), CATALOG),[]);
  for (const altered of [{studyMode:'Hard'},{difficulty:'Hard'},{difficulty:'Unknown'}])
    assert.deepEqual(previewCards(bank.questions.map(q=>({...q,...altered})), CATALOG),[]);
});

test('seeded card order and starting sides vary; flip and history preserve sides and hints', () => {
  const orders=new Set(),sides=new Set();
  for(let seed=1;seed<=40;seed++) {
    const s=startCards(cards,seeded(seed));
    orders.add(s.cards.map(c=>c.questionId).join());
    s.cards.forEach(c=>sides.add(c.initialSide));
    assert.equal(new Set(s.cards.map(c=>c.questionId)).size,cards.length);
  }
  assert.ok(orders.size>1);assert.deepEqual([...sides].sort(),['definition','term']);
  const before=startCards(cards,seeded()),snapshot=structuredClone(before);
  let s=moveCards(before,'hint');s=moveCards(s,'flip');
  s=moveCards(moveCards(s,'next'),'previous');
  assert.deepEqual(before,snapshot);
  assert.equal(s.cards[0].hintUsed,true);assert.equal(s.cards[0].flipped,true);
  assert.equal(s.cards[0].initialSide,before.cards[0].initialSide);
  assert.deepEqual(moveCards(s,'hint'),s);
  assert.equal(moveCards(s,'previous').index,0);
  assert.throws(()=>startCards([]));
});

test('hidden face and cue stay out of markup until requested; content is escaped', () => {
  let s=startCards([{...cards[0],term:'<unsafe term>',definition:'<unsafe definition>',reviewCue:'<unsafe cue>'}],()=>0.9);
  let html=cardHtml(s);
  assert.match(html,/&lt;unsafe term&gt;/);assert.doesNotMatch(html,/unsafe definition|unsafe cue/);
  s=moveCards(s,'flip');html=cardHtml(s);
  assert.match(html,/&lt;unsafe definition&gt;/);assert.doesNotMatch(html,/unsafe term|unsafe cue/);
  html=cardHtml(moveCards(s,'hint'));
  assert.match(html,/&lt;unsafe cue&gt;/);assert.doesNotMatch(html,/<unsafe/);
  assert.match(html,/Review cue/);
  assert.doesNotMatch(html,/Question ·|Answer ·/);
});

test('card faces are short factual text and require a valid shared cue', () => {
  for (const c of cards) {
    assert.ok(c.term.split(/\s+/).length <= 8);
    assert.ok(c.definition.split(/\s+/).length <= 25);
    assert.doesNotMatch(c.term+c.definition,/\?/);
  }
  const malformed=bank.questions.map(q=>({...q,reviewCue:''}));
  assert.deepEqual(previewCards(malformed, CATALOG),[]);
});

// 2.0.0 (the owner, 2026-11-08): exactly two fixed sets, Missed Questions (automatic) and Manual (the SAVE button).
test('the two fixed sets survive serialization, avoid duplicate saves, and keep only IDs', () => {
  const original=restoreCardSets();
  assert.deepEqual(original,{schema:3,sets:[{id:'missed',name:'Missed Questions',questionIds:[],cards:[]},{id:'manual',name:'Manual',questionIds:[],cards:[]}]});
  let library=addCardToSet(original,MANUAL_ID,cards[0]);
  library=addCardToSet(library,MANUAL_ID,cards[0]);
  library=addCardToSet(library,MANUAL_ID,cards[1]);
  library=addCardToSet(library,MISSED_ID,cards[0]);
  library=restoreCardSets(JSON.parse(JSON.stringify(library)));
  assert.equal(library.sets.length,2);
  assert.deepEqual(library.sets[1].questionIds,[cards[0].questionId,cards[1].questionId]);
  assert.doesNotMatch(JSON.stringify(library),/definition|reviewCue|initialSide/);
  assert.deepEqual(cardsInSet(library.sets[1],cards),cards.slice(0,2));
  const removed=removeSavedCard(library,MANUAL_ID,cards[0].questionId);
  assert.deepEqual(removed.sets[1].questionIds,[cards[1].questionId]);
  assert.deepEqual(removed.sets[0],library.sets[0]);
  assert.throws(()=>addCardToSet(library,'set-1',cards[2]),/does not exist/,'no other set can be written');
});

test('old sets resolve only currently available cards; corruption fails safely', () => {
  const library=addCardToSet(restoreCardSets(),MANUAL_ID,cards[0]);
  assert.deepEqual(cardsInSet(library.sets[1],[]),[]);
  const html=savedSetsHtml(library,[]);
  assert.match(html,/1 unavailable/);
  assert.match(html,/data-open-set="manual" disabled/);
  for(const corrupt of [null,{}, {schema:4,sets:[]}, {schema:3,sets:[]}, {schema:3,sets:[...library.sets,...library.sets]},
    {schema:3,sets:[library.sets[1],library.sets[0]]},
    {schema:1,sets:[{id:'set-1',name:'Name',questionIds:['x','x']}]},
    {schema:1,sets:[{id:'set-1',name:'Name',questionIds:[17]}]}])
    assert.throws(()=>restoreCardSets(corrupt));
});

test('set list lets each card be removed, including unavailable and highlight cards; no create, rename or delete', () => {
  let library=addCardToSet(restoreCardSets(),MANUAL_ID,cards[0]);
  library=addCardToSet(library,MANUAL_ID,cards[1]);
  library=addCardToSet(library,MANUAL_ID,{kind:'highlight',id:'h-1',term:'<Port>',definition:'A numbered endpoint.',source:{doc:'D1',label:'Doc',page:2,start:0,end:4}});
  const catalog=[cards[0]];
  assert.deepEqual(setEntries(library.sets[1],catalog).map(e=>[e.key,e.term]),[[cards[0].questionId,cards[0].term],[cards[1].questionId,null],['h-1','<Port>']]);
  const html=savedSetsHtml(library,catalog);
  assert.match(html,/Edit cards \(3\)/);
  assert.match(html,/Unavailable card/);
  assert.match(html,/&lt;Port&gt;/);
  assert.equal((html.match(/data-remove-card=/g)||[]).length,3);
  assert.doesNotMatch(html,/create-set|new-set-name|data-rename-set|data-delete-set|rename-set/);
  assert.equal((html.match(/class="panel set-panel"/g)||[]).length,2,'two set panels');
  assert.ok(html.indexOf('Missed Questions')<html.indexOf('>Manual<'),'Missed Questions first');
  let next=removeSavedCard(library,MANUAL_ID,cards[1].questionId);
  next=removeSavedCard(next,MANUAL_ID,'h-1');
  assert.deepEqual(next.sets[1].questionIds,[cards[0].questionId]);
  assert.deepEqual(next.sets[1].cards,[]);
  assert.doesNotMatch(savedSetsHtml(removeSavedCard(next,MANUAL_ID,cards[0].questionId),catalog),/class="set-cards"/);
});

test('every active question has a flash card; Hard questions reuse normal cards only', async () => {
  const { cardForQuestion, HARD_CARD_MAP } = await import('../flashcards.mjs');
  // Exam-tier items (2.1.0) are exam-only and have no card.
  for (const q of bank.questions.filter(q => q.studyMode === 'Exam')) assert.equal(cardForQuestion(cards, q.id), null, `${q.id} has no card`);
  for (const q of bank.questions.filter(q => q.studyMode !== 'Exam')) {
    const card = cardForQuestion(cards, q.id);
    if (cardOff(q)) { assert.equal(card, null, `${q.id}: its card is disabled`); continue; }
    assert.ok(card, `${q.id} has a card`);
    if (q.studyMode === 'Hard') { assert.equal(card.questionId, HARD_CARD_MAP[q.id]); assert.doesNotMatch(card.questionId, /-H-/); }
    else assert.equal(card.questionId, MERGED_CARDS[q.id] || q.id);
  }
  const hard = bank.questions.filter(q => q.studyMode === 'Hard');
  assert.equal(hard.length, HARD); // withdrawal 2026-11-09 (the owner): B4-U1-Q023, B4-H-U1-Q009, B4-H-U6-Q001
  assert.equal(Object.keys(HARD_CARD_MAP).length, hard.filter(q => !cardOff(q)).length);
  assert.equal(cards.length, CARDS, 'no Hard-only cards were added'); // withdrawal 2026-11-09 (the owner): B4-U1-Q023
  for (const q of hard.filter(q => !cardOff(q))) assert.ok(cards.find(c => c.questionId === HARD_CARD_MAP[q.id]).units.some(u => q.units.includes(u)), `${q.id} card shares a unit`);
  // Block 5 new bank, 2026-11-15: no merge is served (MERGED_CARDS is empty; the Block 5 merge B5-U1-Q046 -> B5-U3-Q002
  // stood in for the retired Block 4 merges until it left with the old bank). The shipped module with one invented merge of
  // two served cards of one block and unit keeps the merge rules tested; the shipped map is checked to be empty first.
  const src = await readFile(new URL('../flashcards.mjs', import.meta.url), 'utf8'), EMPTY = 'MERGED_CARDS = Object.freeze({  })';
  assert.equal(src.split(EMPTY).length, 2, 'the shipped merge map is empty');
  const [from, to] = (() => { for (const a of cards) for (const b of cards) if (a !== b && a.questionId.slice(0, 5) === b.questionId.slice(0, 5) && a.units.join() === b.units.join()) return [a.questionId, b.questionId]; })();
  assert.ok(from && to && !MERGED_CARDS[from] && !MERGED_CARDS[to], 'two served cards that are not merged');
  const dist = new URL('../', import.meta.url);
  const m = await import('data:text/javascript,' + encodeURIComponent(src.replace(/from '\.\/([\w-]+\.mjs)'/g, (_, f) => `from '${new URL(f, dist).href}'`)
    .replace(EMPTY, `MERGED_CARDS = Object.freeze({ '${from}': '${to}' })`)));
  assert.deepEqual(m.MERGED_CARDS, { [from]: to });
  assert.equal(m.cardForQuestion(m.previewCards(bank.questions, CATALOG), from).questionId, to, 'a merged question studies the kept card');
  const other = cards.find(c => ![from, to].includes(c.questionId)).questionId;
  const s3 = (manualIds) => ({ schema: 3, sets: [{ id: 'missed', name: 'Missed Questions', questionIds: [], cards: [] }, { id: 'manual', name: 'Manual', questionIds: manualIds, cards: [] }] });
  const mergedSet = m.restoreCardSets(s3([from, to, other]));
  assert.deepEqual(mergedSet.sets[1].questionIds, [to, other], 'saved sets remap merged IDs to the kept card');
  assert.deepEqual(m.restoreCardSets(s3([from])).sets[1].questionIds, [to]);
  // The shipped module, with no merge, keeps saved IDs as they are.
  assert.deepEqual(restoreCardSets(s3([from, to])).sets[1].questionIds, [from, to]);
});

// A highlight card with the given id and term, a fixed source and a generated definition.
const hl=(id,term)=>({id,kind:'highlight',term,definition:`${term} definition.`,source:{doc:'BT',label:'Block Text',page:3,start:0,end:10}});
test('card sets enforce clean schema 3 and strictly reject legacy schemas 1, 2, or corrupt data', () => {
  const v3={schema:3,sets:[
    {id:'missed',name:'Missed Questions',questionIds:['B4-U1-Q001','B4-U2-Q003'],cards:[]},
    {id:'manual',name:'Manual',questionIds:['B4-U1-Q001','B4-U3-Q004'],cards:[hl('h1','Alpha'),hl('h2','Beta')]}]};
  const lib=restoreCardSets(structuredClone(v3));
  assert.equal(lib.schema,3);
  assert.deepEqual(lib.sets.map(s=>[s.id,s.name]),[['missed','Missed Questions'],['manual','Manual']]);
  assert.deepEqual(restoreCardSets(JSON.parse(JSON.stringify(v3))),lib,'schema 3 round-trips deterministically');
  // Legacy schemas 1 and 2, unknown schemas, and malformed sets are strictly refused.
  for(const bad of [
    {schema:1,sets:[{id:'old',name:'Missed Questions',questionIds:['B4-U1-Q002']}]},
    {schema:2,sets:[{id:'missed',name:'Missed Questions',questionIds:['B4-U1-Q001'],cards:[]}]},
    {schema:4,sets:[]},
    'x',
  ]) assert.throws(()=>restoreCardSets(bad));
});

// 2.0.0: SAVE in Quiz review writes Manual only; Missed Questions is an independent automatic set.
test('review SAVE adds to and removes from Manual only; the card stays in Missed Questions', () => {
  let library = addCardToSet(restoreCardSets(), MISSED_ID, cards[0]);
  const store = { library: () => library, commit: next => { library = next; return true; }, fail: m => { throw Error(m); } };
  const { writeSetCard } = flashcardsModule, missedOf = lib => lib.sets.find(s => s.id === MISSED_ID).questionIds;
  assert.ok(writeSetCard(store, MANUAL_ID, cards[0], true));
  assert.ok(manualHas(library, cards[0])); assert.deepEqual(missedOf(library), [cards[0].questionId]);
  assert.ok(writeSetCard(store, MANUAL_ID, cards[0], false));
  assert.ok(!manualHas(library, cards[0])); assert.deepEqual(missedOf(library), [cards[0].questionId]);
});

test('two fixed sets: Missed Questions is automatic and listed first; Manual takes SAVE; none can be created, renamed or deleted', async () => {
  const f = await import('../flashcards.mjs');
  for (const name of ['createSet','renameSet','deleteSet','userSetCount','saveCard','saveTargets','toggleSaveBox','moveSaveBox']) assert.equal(f[name], undefined, `${name} is gone`);
  let l = f.addCardToSet(f.restoreCardSets(), f.MISSED_ID, cards[0]);
  assert.deepEqual(l.sets.map(s => [s.id, s.name]), [['missed', 'Missed Questions'], ['manual', 'Manual']]);
  assert.ok(!manualHas(l, cards[0]), 'a missed card is not a Manual card');
  l = f.addCardToSet(l, MANUAL_ID, cards[0]); assert.ok(manualHas(l, cards[0]));
  const html = f.savedSetsHtml(l, cards);
  assert.match(html, /Missed Questions <span class="tag">Auto<\/span>/); assert.doesNotMatch(html, /Manual <span class="tag">Auto/);
  assert.match(html, /data-open-set="missed"/); assert.match(html, /data-open-set="manual"/);
});
