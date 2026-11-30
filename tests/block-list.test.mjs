// 2.1.27 (the owner, 2026-11-10): the Blocks screen is a collapsible list, one block open at a time; it opens the last
// studied block (icf:lastBlock); only blocks with questions show anywhere in the app.
// Reads app.mjs, storage.mjs and screens.mjs as text and calls the screen functions on test data.
// Run: node --test site/tests/block-list.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { appSource, screensSource } from './fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as screens from '../screens.mjs';
import {pool,blocks} from './fixtures.mjs';
// Read a file of site/dist as text.
const read=name=>readFileSync(new URL(`../${name}`,import.meta.url),'utf8');
const app=appSource(),storage=read('storage.mjs');
const emptyStats={schema:1,questions:{},sessions:{}};
const two={...blocks[0],id:5,title:'Second block'};
const bank={schema:2,version:'synthetic',blocks:[blocks[0],two],questions:[...pool(3),...pool(2).map(q=>({...q,id:`5-${q.id}`,block:5}))]};
// The Blocks screen HTML with the given block marked as the current one.
const html=current=>screens.blocksHtml({bank,nickname:'',open:false,understanding:{},missedReview:null,stats:emptyStats,current});

test('each block is a details row in one exclusive group; only one is open',()=>{
  const h=html(null);
  assert.equal((h.match(/<details class="panel block-card" data-tone="blue" name="block-list"/g)||[]).length,2);
  assert.equal((h.match(/name="block-list" open>/g)||[]).length,1);
  assert.match(h,/<summary><span class="step-head"><span class="num">Block 4<\/span><h2>Synthetic block<\/h2><\/span><\/summary>/);
});

test('the open block is the last studied block, else the first block',()=>{
  assert.match(html(null),/name="block-list" open><summary><span class="step-head"><span class="num">Block 4</);
  assert.match(html(5),/name="block-list" open><summary><span class="step-head"><span class="num">Block 5</);
  assert.match(html(99),/name="block-list" open><summary><span class="step-head"><span class="num">Block 4</,'unknown block falls back to the first');
});

test('blocks without questions are dropped at load; no pending card exists',()=>{
  assert.match(app,/shared\.bank\.blocks=shared\.bank\.blocks\.filter\(b=>\(b\.questionCount\?\?0\)>0\|\|shared\.bank\.questions\.some\(q=>q\.block===b\.id\)\);/);
  assert.doesNotMatch(screensSource()+read('styles.css'),/is-pending|>Pending</);
});

test('lastBlock: saved only by study starts, validated on load, and cleared with local data',()=>{
  for(const call of ['noteGroup(shared.session.questions[0]?.block??shared.groupId)','noteGroup(shared.exam.block)','noteGroup(shared.groupId);','noteGroup(shared.bank.questions.find(q=>q.id===ids[0])?.block??shared.groupId)'])assert.ok(app.includes(call),call);
  assert.match(app,/shared\.lastGroup=servedGroup\(read\('lastBlock',null\)\)\?read\('lastBlock',null\):null;/);
  assert.match(app,/current:shared\.lastGroup\}/);
  assert.match(storage,/'glossaryBookmarks','lastBlock','scholar'\]/);
});

// 2.1.28 (the owner, 2026-11-10): For Review is tied to the open block; opening a block closes the others in script too.
test('For Review shows only the open block: its marks, its exam and its attempts',()=>{
  const q4=bank.questions.find(q=>q.block===4),q5=bank.questions.find(q=>q.block===5);
  const understanding={};
  const stats={schema:1,questions:{[q5.id]:{asked:1}},sessions:{}};
  // The For Review box HTML for a block, with the exam block optionally set.
  const box=(block,examBlock=null)=>screens.forReviewHtml({bank,block,understanding,stats,examBlock});
  assert.match(box(4,5),/data-review-for="4"[^]*Block 4 · Nothing marked/);
  assert.doesNotMatch(box(4,5),/exam-results-link|saved-results|data-review-block="5"/,'Block 5 data never shows under Block 4');
  assert.match(box(5,5),/data-review-for="5"[^]*id="exam-results-link"[^]*id="saved-results"/);
  assert.match(box(null),/is-empty/);
  const h=screens.blocksHtml({bank,nickname:'',open:false,understanding,missedReview:null,stats,current:5});
  assert.match(h,/data-review-for="5"/);
  assert.ok(q4);
});

test('app: opening a block closes the others and redraws For Review for it; Attempts opens that block only',()=>{
  assert.match(app,/if \(card\.open\) cards\.forEach\(other => \{ if \(other !== card && other\.open\) other\.open = false; \}\);/);
  assert.match(app,/box\.outerHTML = screens\.forReviewHtml\(\{bank:shared\.bank, block:id,/);
  assert.match(app,/shared\.attemptsGroup = shown; navigate\('previous-attempts'\)/);
  const pa=screens.previousAttemptsHtml({bank,stats:emptyStats,hasResults:false,history:[{block:4,at:0,correct:20,size:30,pass:false},{block:5,at:0,correct:25,size:30,pass:true}],block:5});
  assert.match(pa,/On this device · Block 5/);
  assert.doesNotMatch(pa,/Synthetic block<\/h2>/);
});
