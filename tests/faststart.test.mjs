// Fast start (the owner, 2026-11-18): the first-run rule, the block screen and the study answer keys.
// Inputs: site/dist/faststart.mjs and app.mjs. Outputs: test results only. Run: node --test site/tests/faststart.test.mjs
// Network: none
// Writes: none
// Credentials: none
import { appSource } from './fixtures.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIRST_SESSION_SIZE, FIRST_SESSION_MODE, FIRST_SESSION_ORDER, DOUBLE_TAP_MS, firstRun, firstBlockHtml, answerKeyTile, studyShortcutTarget } from '../faststart.mjs';
import { POOL_KINDS } from '../analytics.mjs';

// tile: a stand-in for an answer button. off 'removed': the timed help took it away (the disabled attribute);
// off 'resolved': the question is answered or an earlier one is on screen (aria-disabled).
const tile = (id, off = '') => ({ id, disabled: off === 'removed', getAttribute: name => name === 'aria-disabled' && off === 'resolved' ? 'true' : null });

test('first run: only a player with no history at all', () => {
  const fresh = { visited: false, answered: 0, session: null, exams: 0, lastBlock: null };
  assert.equal(firstRun(fresh), true);
  assert.equal(firstRun({ ...fresh, visited: undefined }), true, 'a profile without the field is a new device');
  for (const change of [{ visited: true }, { answered: 1 }, { session: {} }, { exams: 1 }, { lastBlock: 4 }]) assert.equal(firstRun({ ...fresh, ...change }), false, JSON.stringify(change));
});

test('the first session is 10 Assisted questions, unseen first', () => {
  assert.equal(FIRST_SESSION_SIZE, 10);
  assert.ok(DOUBLE_TAP_MS >= 500 && DOUBLE_TAP_MS <= 1000, 'longer than a double tap, short enough not to be felt');
  assert.equal(FIRST_SESSION_MODE, 'Assisted');
  assert.ok(POOL_KINDS.includes(FIRST_SESSION_ORDER) && FIRST_SESSION_ORDER === 'smart');
});

test('the block screen: one heading, one button per block, the two links, escaped titles', () => {
  const html = firstBlockHtml([{ id: 1, title: 'Network <Fundamentals>' }, { id: 5, title: 'Cyber Security' }]);
  assert.equal(html.match(/<h1>/g).length, 1);
  assert.match(html, /^<div class="page-head hub-head"><p class="label">Cyber Fundamentals<\/p><h1>Which block are you in\?<\/h1><span class="comm-badge"[^>]*><\/span><\/div>\s*<p class="lede first-lede">Pick your block to start 10 practice questions\.<\/p>/, 'the head of the Blocks screen: greeting, heading, badge; then the line');
  assert.match(firstBlockHtml([], 'A<b>'), /<p class="label">Welcome, A&lt;b&gt;<\/p>/, 'the greeting with an escaped nickname');
  assert.match(html, /<button type="button" class="panel block-card first-block" data-tone="blue" data-first-block="1"><span class="step-head"><span class="num">Block 1<\/span><span class="first-title">Network &lt;Fundamentals&gt;<\/span><\/span><\/button>/, 'a block card as a button: the classes of the Blocks screen');
  assert.equal(html.match(/practice questions/g).length, 1);
  assert.deepEqual([...html.matchAll(/data-first-block="(\d)"/g)].map(m => m[1]), ['1', '5']);
  assert.match(html, /Network &lt;Fundamentals&gt;/);
  assert.match(html, /id="first-setup">Set up my own session</);
  assert.match(html, /id="first-help">How to use</);
});

test('answer keys: 1 to 4 pick the tile at that place; nothing else does', () => {
  const tiles = [tile('a'), tile('b', 'removed'), tile('c', 'resolved'), tile('d')];
  assert.equal(answerKeyTile('1', tiles).id, 'a');
  assert.equal(answerKeyTile('4', tiles).id, 'd');
  assert.equal(answerKeyTile('2', tiles), null, 'a tile the timed help removed takes no key');
  assert.equal(answerKeyTile('3', tiles), null, 'a tile of an answered question takes no key');
  for (const key of ['0', '5', '9', 'a', 'Enter', ' ', '11']) assert.equal(answerKeyTile(key, tiles), null, key);
  assert.equal(answerKeyTile('4', tiles.slice(0, 2)), null, 'no tile at that place');
});

test('the app starts Fast start only from Welcome and keys only on a live question', () => {
  const app = appSource();
  assert.match(app, /const visited=shared\.profile\.visited; keepName\(\); navigate\(firstRun\(\{visited,answered:Object\.keys\(shared\.stats\.questions\)\.length,session:shared\.session,exams:shared\.examHistory\.length,lastBlock:shared\.lastGroup\}\)\?'first-block':'blocks'\)/);
  assert.match(app, /if\(!pool\.length\)return navigate\('blocks'\);startSession\(pool,/, 'an empty block opens Blocks, not a broken session');
  assert.equal(app.match(/'first-block'/g).length, 3, 'the Welcome exit, the render branch and the nav section');
  assert.match(app, /installStudyKeys\(\(\)=>shared\.step==='study'&&sessionOpen\(\)&&!shared\.session\.paused&&shared\.session\.viewIndex==null&&!dialog\.open&&!tools\.isOpen\(\)/);
});

test('silent study shortcuts map H, S, F, ArrowLeft, ArrowRight to enabled controls only', () => {
  const controls = {
    '#hint': tile('hint'),
    '[data-drop="source"]': tile('source'),
    '#flag-question': tile('flag'),
    '#previous': tile('prev', 'removed'),
    '#next': tile('next', 'resolved'),
  };
  const root = { querySelector: sel => controls[sel] || null };
  assert.equal(studyShortcutTarget('h', root).id, 'hint');
  assert.equal(studyShortcutTarget('H', root).id, 'hint');
  assert.equal(studyShortcutTarget('s', root).id, 'source');
  assert.equal(studyShortcutTarget('F', root).id, 'flag');
  assert.equal(studyShortcutTarget('ArrowLeft', root), null, 'disabled control is ignored');
  assert.equal(studyShortcutTarget('ArrowRight', root), null, 'aria-disabled control is ignored');
  controls['#previous'] = tile('prev');
  controls['#next'] = tile('next');
  assert.equal(studyShortcutTarget('ArrowLeft', root).id, 'prev');
  assert.equal(studyShortcutTarget('ArrowRight', root).id, 'next');
  assert.equal(studyShortcutTarget('Enter', root).id, 'next');
  controls['#next'] = tile('next', 'removed');
  assert.equal(studyShortcutTarget('Enter', root), null, 'disabled #next is ignored by Enter');
  assert.equal(studyShortcutTarget('x', root), null);
});
