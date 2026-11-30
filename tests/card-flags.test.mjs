// Card flags: the dialog markup, the flag entry and the write rule, through the pure modules.
// The dialog wiring itself is checked in a browser by scripts/screen_walk.mjs.
// Reads the served bank and uses the card, flag and screen modules from site/dist.
// Run: node --test site/tests/card-flags.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { CATALOG, loadBank } from './fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewFlag, cardFlag, updateFlags} from '../storage.mjs';
import {previewCards, startCards, moveCards} from '../flashcards.mjs';
import {escape} from '../presentation.mjs';
import {cardFlagContext, cardFlagHtml} from '../screens.mjs';
import {diagnosticReport} from '../diagnostics.mjs';

const bank = loadBank();
// The first served non-Hard question with a flash card (data/publication/disabled.json may turn a card off).
const q=bank.questions.find(q=>q.studyMode!=='Hard'&&previewCards([q], CATALOG).length);
// A card session for the test question, with a chosen first side.
const card=(initialSide='term')=>{const state=startCards(previewCards([q], CATALOG),()=>.5);state.cards[0].initialSide=initialSide;return state;};
// A fake store that records writes; with fail set, every write returns a 'Storage full' error.
const store=(fail=false)=>({writes:[],write(key,value){this.writes.push({key,value});return fail?'Storage full':null;}});
const cardKey=`${bank.version}/${q.id}/card`,quizKey=`${bank.version}/${q.id}`;
// A saved quiz flag for the test question.
const quizFlags=()=>({[quizKey]:reviewFlag({version:bank.version,question:q,questionFlag:true,note:'Quiz feedback'})});

test('card flag dialog shows only the visible face and the cue only after the Hint',()=>{
  for(const side of ['term','definition']){
    let state=card(side),c=state.cards[0],body=cardFlagHtml(cardFlagContext(c),{},false);
    assert.ok(body.includes(escape(c[side])));
    assert.ok(!body.includes(escape(c[side==='term'?'definition':'term'])));
    assert.ok(!body.includes(escape(c.reviewCue)));assert.doesNotMatch(body,/id="clear-flag"/);
    state=moveCards(moveCards(state,'flip'),'hint');c=state.cards[0];body=cardFlagHtml(cardFlagContext(c),{},true);
    assert.ok(body.includes(escape(c[side==='term'?'definition':'term'])));
    assert.ok(body.includes(escape(c.reviewCue)));assert.match(body,/id="clear-flag"/);
  }
});

test('card flags save, export, edit and clear independently of quiz flags',()=>{
  const s=store(),c=card().cards[0];let flags=quizFlags();
  let result=updateFlags(s,flags,cardKey,cardFlag({version:bank.version,question:q,note:'The cue needs work',cardFlag:true,card:cardFlagContext(c)}));
  assert.equal(result.error,null);flags=result.flags;const f=flags[cardKey];
  assert.equal(f.version,bank.version);assert.equal(f.target,'card');assert.equal(f.cardFlag,true);
  assert.equal(f.card.text,c.term);assert.equal(f.card.cue,undefined);assert.deepEqual(Array.from(f.answerIds),[]);
  assert.equal(flags[quizKey].note,'Quiz feedback');assert.deepEqual(s.writes.at(-1),{key:'flags',value:flags});
  const report=diagnosticReport({deviceId:'12345678-1234-1234-1234-123456789012',platform:'test',browser:'test',version:bank.version,flags,session:null});
  assert.ok(report.flags.some(r=>r.target==='card'&&r.note==='The cue needs work'));
  assert.ok(cardFlagHtml(cardFlagContext(c),f,true).includes('The cue needs work'),'editing shows the saved note');
  flags=updateFlags(s,flags,cardKey,cardFlag({version:bank.version,question:q,note:'Edited note',cardFlag:true,card:cardFlagContext(c)})).flags;
  assert.equal(flags[cardKey].note,'Edited note');
  flags=updateFlags(s,flags,cardKey,null).flags;assert.equal(flags[cardKey],undefined);assert.ok(flags[quizKey]);
});

test('a failed flag write keeps the saved notes intact and reports the error',()=>{
  const flags=quizFlags(),c=card().cards[0];
  const result=updateFlags(store(true),flags,cardKey,cardFlag({version:bank.version,question:q,note:'Keep this draft',cardFlag:false,card:cardFlagContext(c)}));
  assert.equal(result.error,'Storage full');assert.equal(result.flags,flags);assert.equal(Object.keys(flags).length,1);
  assert.equal(updateFlags(store(true),flags,quizKey,null).flags,flags,'a failed clear keeps the note');
});

test('blank card submissions remove only the card note; user text is escaped',()=>{
  const state=card();state.cards[0].term='<img src=x onerror=alert(1)>';const c=state.cards[0];
  const body=cardFlagHtml(cardFlagContext(c),{},false);assert.ok(body.includes('&lt;img'));assert.ok(!body.includes('<img'));
  let flags=updateFlags(store(),quizFlags(),cardKey,cardFlag({version:bank.version,question:q,note:'Only a note',cardFlag:false,card:cardFlagContext(c)})).flags;
  assert.equal(Object.keys(flags).length,2);
  assert.equal(cardFlag({version:bank.version,question:q,note:'  ',cardFlag:false,card:cardFlagContext(c)}),null);
  flags=updateFlags(store(),flags,cardKey,null).flags;assert.equal(Object.keys(flags).length,1);
});
