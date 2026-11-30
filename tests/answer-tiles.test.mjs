// Tests for the answer tiles and the saved-session snapshot: the red label states, escaping of authored text, units above
// eight, compact snapshots and large targeted pools. Reads site/dist/presentation, engine, storage and learning modules.
// Run: node --test site/tests/answer-tiles.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { answersHtml, highlightedStem, unitChoices } from '../presentation.mjs';
// Build the answer tiles of a question in Assisted or Unassisted mode.
const answerTiles = (q,c,mode) => answersHtml(q,c,{assisted:mode==='Assisted'});
import { eligible, start, transition } from '../engine.mjs';
import { sessionSnapshot, restoreSession, validateBank } from '../storage.mjs';
import { notUnderstoodQuestions, markMissed } from '../learning.mjs';
import { pool, blocks, seeded, shown } from './fixtures.mjs';

const bank = {schema:2, version:'test-refresh', blocks, questions:pool(40)};
// Start a session on the first three questions of the test bank, with a fixed random seed.
const fresh = mode => start(bank.questions.slice(0,3), {version:bank.version,mode,random:seeded()});

test('all incorrect answer-tile states carry explicit red-label class and retain stable targets', () => {
  for (const mode of ['Assisted','Unassisted']) {
    let s = fresh(mode);
    s = transition(s,{type:'answer',id:'TEST-1-A2'},seeded());
    const markup = answerTiles(s.questions[0],s.current,s.mode);
    assert.match(markup,/data-answer="TEST-1-A2"/);
    assert.match(markup,/class="letter incorrect-label" aria-hidden="true"><svg[^>]*data-marker="incorrect"/);
    assert.doesNotMatch(markup,/class="letter correct-label"/);
    assert.equal((markup.match(/data-answer=/g)||[]).length,4);
  }
  let s = transition(fresh('Assisted'),{type:'tick',ms:40000},seeded());
  assert.equal(s.current.eliminated.length,2);
  assert.doesNotMatch(shown(answerTiles(s.questions[0],s.current,s.mode)),/incorrect-label|Test rationale/);
  s=transition(s,{type:'answer',id:'TEST-1-A1'},seeded());
  assert.equal((answerTiles(s.questions[0],s.current,s.mode).match(/incorrect-label/g)||[]).length,3);
});

test('question fronts do not reveal the correct answer or answer-specific concern details', () => {
  const s = fresh('Unassisted'), q = s.questions[0];
  q.testing.quality_assessment.concerns = [{category:'distractor_quality',reason:'PRIVATE ANSWER DETAIL',detail_visibility:'answer_review_only'}];
  assert.doesNotMatch(shown(answerTiles(q,s.current,s.mode)),/correct-label|Test rationale/);
  assert.match(highlightedStem(q),/<mark>choice<\/mark>/);
});

test('markup escapes authored text and leaves assessment details keyboard/touch reachable', () => {
  const s = fresh('Assisted'), q = s.questions[0];
  q.answers[1].text='<img src=x onerror=alert(1)>';
  q.testing.notice='<script>bad</script>';
  assert.doesNotMatch(answerTiles(q,s.current,s.mode),/<img/);
  assert.match(answerTiles(q,s.current,s.mode),/&lt;img/);
});

test('catalog supports another block and units above eight without mixing equal unit numbers', () => {
  const other = structuredClone(bank.questions[0]);other.id='OTHER';other.block=5;other.units=[1,12];
  const multi={...structuredClone(bank),blocks:[...blocks,{id:5,title:'Another block',units:[{id:1,title:'One'},{id:12,title:'Twelve'}]}],questions:[...bank.questions,other]};
  assert.equal(validateBank(multi),multi);
  assert.deepEqual(eligible(multi.questions,[1],'Slides',5).map(q=>q.id),['OTHER']);
  assert.equal(eligible(multi.questions,[12],'Slides',4).length,0);
  const records=markMissed({},multi.version,['TEST-1','OTHER'],'now');
  assert.deepEqual(notUnderstoodQuestions(multi,records,null,5).map(q=>q.id),['OTHER']);
  const markup=unitChoices(multi.blocks[1],[12]);
  assert.match(markup,/value="12" checked/);
  assert.doesNotMatch(markup,/value="8"/);
});

test('catalog membership, missing key terms and overlapping spans fail safely', () => {
  for (const mutate of [b=>b.questions[0].block=99,b=>b.questions[0].units=[99],b=>b.questions[0].keywords=[],
    b=>b.questions[0].keywords[0].end=999,b=>b.questions[0].keywords.push({...b.questions[0].keywords[0]}),b=>b.blocks[0].units.push(b.blocks[0].units[0])]) {
    const b=structuredClone(bank);mutate(b);assert.throws(()=>validateBank(b));
  }
});

test('compact snapshots restore full question identity and reject stale or forged content', () => {
  let s=fresh('Assisted');s=transition(s,{type:'answer',id:'TEST-1-A2'},seeded());
  const snapshot=JSON.parse(JSON.stringify(sessionSnapshot(s)));
  assert.equal('questions' in snapshot,false);
  assert.ok(JSON.stringify(snapshot).length < JSON.stringify(s).length);
  assert.deepEqual(restoreSession(snapshot,bank),{...s,paused:true});
  assert.equal(restoreSession({...snapshot,contentRef:'old'},bank),null);
  assert.equal(restoreSession({...snapshot,questions:s.questions},bank),null);
  assert.equal(restoreSession({...snapshot,pool:['foreign']},bank),null);
});

test('large targeted pools save compactly and timer transitions reuse immutable content', () => {
  const s=start(bank.questions,{version:bank.version,kind:'not_understood',random:seeded()});
  const next=transition(s,{type:'tick',ms:1000},seeded());
  assert.equal(next.questions,s.questions);
  assert.notEqual(next.current,s.current);
  assert.equal(s.activeMs,0);
  const restored=restoreSession(JSON.parse(JSON.stringify(sessionSnapshot(next))),bank);
  assert.equal(restored.pool.length,40);
  assert.deepEqual(restored.questions,next.questions);
});
