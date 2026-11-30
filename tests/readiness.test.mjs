// Readiness (the owner, 2026-11-19): the facts of a block, the weak and new units and the card's two lines.
// Inputs: site/dist/readiness.mjs with synthetic data. Outputs: test results only. Run: node --test site/tests/readiness.test.mjs
// Network: none
// Writes: none
// Credentials: none
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeQuestion } from './fixtures.mjs';
import { readiness, readinessHtml, weakButtonHtml, WEAK_SESSION_SIZE, MIN_ASKED, NAMED_UNITS, FALLBACK_UNITS } from '../readiness.mjs';

// A block of 3 units: unit 1 has questions 1-4, unit 2 has 5-7, unit 3 has 8-10; a fifth unit is added per test.
// unitOf: the unit of question i.
const unitOf = i => i <= 4 ? 1 : i <= 7 ? 2 : 3;
const questions = Array.from({ length: 10 }, (_, k) => makeQuestion(k + 1, [unitOf(k + 1)]));
// hard, examItem: a Hard and an Exam question of unit 1; they never count in the card.
const hard = { ...makeQuestion(90, [1]), studyMode: 'Hard' }, examItem = { ...makeQuestion(91, [1]), studyMode: 'Exam' };
const blocks = [{ id: 4, title: 'Synthetic block', units: [{ id: 1, title: 'Unit <one>' }, { id: 2, title: 'Unit two' }, { id: 3, title: 'Unit three' }] }];
const bank = { questions: [...questions, hard, examItem], blocks };
// answered: a stats record for question i with the given first answers (and, of those, exam answers).
const answered = (i, correct, asked, exam = {}) => [`TEST-${i}`, { seen: Math.max(1, asked), correct, asked, misses: asked - correct, units: [unitOf(i)], block: 4, ...exam }];
// stats: saved stats made of the given records.
const stats = (...records) => ({ questions: Object.fromEntries(records), sessions: {} });
// facts: the readiness result of block 4 for those stats.
const facts = (s, examHistory = []) => readiness({ stats: s, bank, examHistory, block: 4 });
// states: the unit states in unit order, as one string.
const states = r => r.units.map(u => u.state).join(' ');

test('the constants are the approved values', () => {
  assert.deepEqual([WEAK_SESSION_SIZE, MIN_ASKED, NAMED_UNITS, FALLBACK_UNITS], [10, 3, 3, 2]);
});

test('a block without history shows 0 seen, an unknown first try and what to do first, and no button', () => {
  const r = facts(stats());
  assert.equal(r.history, false);
  assert.equal(states(r), 'new new new');
  assert.equal(readinessHtml(r), '<div class="readiness" data-readiness="4"><dl class="block-figures readiness-figures"><div><dt>Seen</dt><dd>0<small> of 10</small></dd></div><div><dt>First try</dt><dd>Unknown</dd></div></dl><p class="readiness-next"><span class="label">Weak or new</span> Take at least one quiz first</p></div>');
  assert.equal(weakButtonHtml(r), '');
  assert.equal(readinessHtml({ ...r, total: 0 }), '', 'a block without Standard questions shows nothing');
  assert.equal(r.started, false);
  const hardOnly = facts(stats(answered(90, 1, 1)));
  assert.deepEqual([hardOnly.history, hardOnly.started], [false, true]);
  assert.equal(readinessHtml(hardOnly), '', 'a block with Hard answers only shows nothing: the player has taken a quiz');
  assert.equal(weakButtonHtml(hardOnly), '');
});

test('seen counts questions, first try counts first answers, units get their state', () => {
  // Unit 1: 3 answers, 1 right (weak). Unit 2: 3 answers, 3 right (ok). Unit 3: not seen (new).
  const r = facts(stats(answered(1, 0, 1), answered(2, 0, 1), answered(3, 1, 1), answered(5, 1, 1), answered(6, 1, 1), answered(7, 1, 1)));
  assert.deepEqual([r.seen, r.total, r.correct, r.asked], [6, 10, 4, 6]);
  assert.equal(states(r), 'weak ok new');
  assert.deepEqual(r.targets.map(u => u.id), [1, 3], 'weak first, then new');
  assert.equal(r.fallback, false);
});

test('0% accuracy (0/1, 0/2) ranks weak immediately; non-zero under 3 answers stays ok until 3 first answers', () => {
  assert.equal(states(facts(stats(answered(1, 0, 1)))), 'weak new new', '0 right of 1 is 0% -> weak');
  assert.equal(states(facts(stats(answered(1, 0, 1), answered(2, 0, 1)))), 'weak new new', '0 right of 2 is 0% -> weak');
  assert.equal(states(facts(stats(answered(1, 0, 1), answered(2, 1, 1)))), 'ok new new', '1 right of 2 stays ok');
  assert.equal(states(facts(stats(answered(1, 0, 1), answered(2, 0, 1), answered(3, 1, 1)))), 'weak new new', '1 right of 3');
  assert.equal(states(facts(stats(answered(1, 2, 3)))), 'weak new new', '2 right of 3 is 67%, under the 70% pass mark');
  assert.equal(states(facts(stats(answered(1, 3, 4)))), 'ok new new', '3 right of 4 is 75%');
});

test('Practice Exam attempts and Exam-tier misses count toward accuracy and weak units, and an exam is history', () => {
  const r = facts(stats(answered(1, 1, 2, { examAsked: 1, examCorrect: 0 })), [{ block: 4, correct: 19, size: 30, pass: false, at: 1 }, { block: 5, correct: 30, size: 30, pass: true, at: 2 }]);
  assert.deepEqual([r.correct, r.asked], [1, 2], 'exam attempt is kept in accuracy rather than subtracted');
  assert.deepEqual(r.exam, { correct: 19, size: 30, pass: false }, 'the newest exam of this block only');
  const onlyExam = facts(stats(), [{ block: 4, correct: 24, size: 30, pass: true, at: 1 }]);
  assert.equal(onlyExam.history, true);
  assert.match(readinessHtml(onlyExam), /<div data-tone="good"><dt>Last exam<\/dt><dd>80%<span class="sr-only"> passed<\/span><\/dd><\/div>/);
  assert.match(readinessHtml(r), /<div data-tone="bad"><dt>Last exam<\/dt><dd>63%<span class="sr-only"> not passed<\/span><\/dd><\/div>/);
  const two = facts(stats(), [{ block: 4, correct: 10, size: 30, pass: false, at: 1 }, { block: 4, correct: 27, size: 30, pass: true, at: 2 }]);
  assert.deepEqual(two.exam, { correct: 27, size: 30, pass: true }, 'the newest of two exams');
  assert.doesNotMatch(readinessHtml(onlyExam), /First try/);
  // Exam-tier miss on unit 1 marks unit 1 weak without inflating Standard unit total.
  const examMiss = facts(stats(['TEST-91', { seen: 1, correct: 0, asked: 1, misses: 1, examAsked: 1, examCorrect: 0, units: [1], block: 4 }]));
  assert.equal(examMiss.units[0].state, 'weak', '0/1 Exam-tier miss marks unit weak');
  assert.equal(examMiss.units[0].total, 4, 'Standard unit total excludes Exam-tier questions');
  assert.deepEqual(examMiss.targets.map(u => u.id), [1, 2, 3], 'weak unit from Practice Exam comes before new units');
});

test('all units seen and strong: the two lowest stand in', () => {
  const r = facts(stats(answered(1, 4, 4), answered(5, 3, 4), answered(8, 4, 5)));
  assert.equal(states(r), 'ok ok ok');
  assert.equal(r.fallback, true);
  assert.deepEqual(r.targets.map(u => u.id), [2, 3], '75% and 80% before 100%');
  assert.match(readinessHtml(r), /<span class="label">Lowest<\/span> Unit two, Unit three</);
});

test('the card lines: exact words, escaped titles, a tone only after 3 answers, new units up to 3 names', () => {
  const html = readinessHtml(facts(stats(answered(1, 0, 1), answered(2, 0, 1), answered(3, 1, 1))));
  assert.match(html, /^<div class="readiness" data-readiness="4"><dl class="block-figures readiness-figures"><div><dt>Seen<\/dt><dd>3<small> of 10<\/small><\/dd><\/div><div data-tone="bad"><dt>First try<\/dt><dd>33%<\/dd><\/div><\/dl>/);
  assert.match(html, /<span class="label">Weak or new<\/span> Unit &lt;one&gt;, Unit two, Unit three<\/p><\/div>$/);
  assert.match(readinessHtml(facts(stats(answered(1, 1, 1)))), /<div><dt>First try<\/dt><dd><span class="perfect">100%<\/span><\/dd><\/div>/, 'no tone for 1 answer');
  const many = { questions: Array.from({ length: 5 }, (_, k) => makeQuestion(k + 1, [k + 1])), blocks: [{ id: 4, title: 'B', units: Array.from({ length: 5 }, (_, k) => ({ id: k + 1, title: `U${k + 1}` })) }] };
  const r = readiness({ stats: stats(['TEST-1', { seen: 1, correct: 1, asked: 1, misses: 0, units: [1], block: 4 }]), bank: many, examHistory: [], block: 4 });
  assert.match(readinessHtml(r), /Weak or new<\/span> U2, U3, U4 and 1 more</);
  assert.equal(weakButtonHtml(r), '<button type="button" data-weak-block="4">Study weak units</button>');
  assert.equal(weakButtonHtml(r, true), '', 'no button while a session is open: a start would replace it');
});

test('only Standard questions count; a question that was only shown is not seen', () => {
  const shownOnly = ['TEST-1', { seen: 1, correct: 0, asked: 0, misses: 0, units: [1], block: 4 }];
  assert.equal(facts(stats(shownOnly)).history, false, 'shown but not answered is no history');
  const hardAnswers = ['TEST-90', { seen: 5, correct: 0, asked: 5, misses: 5, units: [1], block: 4 }], gone = ['TEST-77', { seen: 3, correct: 0, asked: 3, misses: 3, units: [1], block: 4 }];
  const r = facts(stats(hardAnswers, gone, answered(5, 1, 1)));
  assert.deepEqual([r.seen, r.total, r.correct, r.asked], [1, 10, 1, 1], 'Hard answers and a withdrawn question change nothing');
  assert.equal(r.units[0].state, 'new', 'unit 1 has only Hard and withdrawn answers');
  assert.equal(r.units[0].total, 4, 'Hard and Exam questions are not in the unit total');
});

test('the pass mark: exactly 70% is not weak, and a number under it never reads as 70%', () => {
  assert.equal(states(facts(stats(answered(1, 7, 10)))), 'ok new new', '7 of 10');
  const under = facts(stats(answered(1, 139, 200)));
  assert.equal(under.units[0].state, 'weak', '139 of 200 is 69.5%');
  assert.match(readinessHtml(under), /<div data-tone="bad"><dt>First try<\/dt><dd>69%<\/dd>/);
  assert.match(readinessHtml(facts(stats(answered(1, 7, 10)))), /<div data-tone="good"><dt>First try<\/dt><dd>70%<\/dd>/);
});

test('every weak unit is named; equal units go by number; the fallback leaves out units with no answer', () => {
  const five = { questions: Array.from({ length: 15 }, (_, k) => makeQuestion(k + 1, [Math.floor(k / 3) + 1])), blocks: [{ id: 4, title: 'B', units: Array.from({ length: 5 }, (_, k) => ({ id: k + 1, title: `U${k + 1}` })) }] };
  // wrong: one wrong first answer on question i of the five-unit bank.
  const wrong = i => [`TEST-${i}`, { seen: 1, correct: 0, asked: 1, misses: 1, units: [Math.floor((i - 1) / 3) + 1], block: 4 }];
  const allWeak = readiness({ stats: stats(...Array.from({ length: 15 }, (_, k) => wrong(k + 1))), bank: five, examHistory: [], block: 4 });
  assert.deepEqual(allWeak.targets.map(u => u.id), [1, 2, 3, 4, 5], 'equal accuracy: by unit number');
  assert.match(readinessHtml(allWeak), /Weak or new<\/span> U1, U2, U3, U4, U5<\/p>/, 'five weak units, five names, no "more"');
  const oneStrong = facts(stats(answered(1, 4, 4)));
  assert.equal(oneStrong.fallback, false, 'units 2 and 3 are new, so no fallback');
  const seenAll = { questions: questions.slice(0, 4), blocks: [{ id: 4, title: 'B', units: [{ id: 1, title: 'Only' }, { id: 9, title: 'Empty' }] }] };
  const r = readiness({ stats: stats(answered(1, 4, 4)), bank: seenAll, examHistory: [], block: 4 });
  assert.equal(r.fallback, true);
  assert.deepEqual(r.targets.map(u => u.id), [1], 'a unit with no question and no answer is not a target');
  const none = readiness({ stats: stats(), bank: seenAll, examHistory: [{ block: 4, correct: 30, size: 30, pass: true, at: 1 }], block: 4 });
  assert.deepEqual(none.targets.map(u => u.id), [1], 'exam only: the unit with questions is new');
  assert.equal(weakButtonHtml({ ...none, targets: [] }), '', 'no targets, no button');
});

test('rounding: first try never rounds up or loses a whole percent; the exam reads as on Exam results', () => {
  assert.match(readinessHtml(facts(stats(answered(1, 57, 100)))), /<div data-tone="bad"><dt>First try<\/dt><dd>57%</, '57 of 100 is 57%, not 56%');
  assert.match(readinessHtml(facts(stats(answered(1, 696, 1000)))), /<div data-tone="bad"><dt>First try<\/dt><dd>69%</, '69.6% is 69%: the guard against float error is tiny');
  assert.match(readinessHtml(facts(stats(), [{ block: 4, correct: 23, size: 30, pass: true, at: 1 }])), /<div data-tone="good"><dt>Last exam<\/dt><dd>77%</, '23 of 30 is 76.7%: 77% as on Exam results');
});

test('exam answers stay counted in unit accuracy: passing exam unit is ok, missed exam unit is weak', () => {
  const r = facts(stats(answered(1, 3, 4, { examAsked: 2, examCorrect: 2 }), answered(5, 1, 1, { examAsked: 1, examCorrect: 1 }), answered(8, 0, 1, { examAsked: 1, examCorrect: 0 })));
  assert.deepEqual([r.correct, r.asked], [4, 6], 'all first answers including exam answers stay counted');
  assert.deepEqual([r.units[1].seen, r.units[1].asked, r.units[1].state], [1, 1, 'ok'], '1/1 in exam: ok');
  assert.deepEqual([r.units[2].seen, r.units[2].asked, r.units[2].state], [1, 1, 'weak'], '0/1 in exam: weak');
});

test('the weakest unit comes first; another block and a second unit of a question are handled', () => {
  // Unit 1: 1 of 3 (33%). Unit 2: 0 of 3 (0%). Unit 2 is weaker and comes first.
  const r = facts(stats(answered(1, 1, 1), answered(2, 0, 1), answered(3, 0, 1), answered(5, 0, 1), answered(6, 0, 1), answered(7, 0, 1)));
  assert.deepEqual(r.targets.map(u => u.id), [2, 1, 3], 'weak by accuracy, then the new unit');
  const elsewhere = { ...makeQuestion(50, [1]), block: 5 }, shared = makeQuestion(60, [3, 2]);
  const wide = { questions: [...questions, elsewhere, shared], blocks: [...blocks, { id: 5, title: 'Other', units: [{ id: 1, title: 'X' }] }] };
  const s = stats(['TEST-50', { seen: 1, correct: 0, asked: 1, misses: 1, units: [1], block: 5 }], ['TEST-60', { seen: 1, correct: 1, asked: 1, misses: 0, units: [3, 2], block: 4 }]);
  const w = readiness({ stats: s, bank: wide, examHistory: [], block: 4 });
  assert.deepEqual([w.seen, w.total], [1, 11], 'a question of another block is not in this block');
  assert.deepEqual(w.units.map(u => u.seen), [0, 1, 1], 'a question in two units counts in both, also as its second unit');
});

test('the figures take the tones of the app: good and bad around the pass mark, gold above 96%, none before 3 answers', () => {
  assert.match(readinessHtml(facts(stats(answered(1, 29, 30)))), /<div data-tone="gold"><dt>First try<\/dt><dd>96%<\/dd>/, '29 of 30 is over 96%: gold, shown rounded down');
  assert.match(readinessHtml(facts(stats(answered(1, 2, 2)))), /<div><dt>First try<\/dt><dd><span class="perfect">100%<\/span><\/dd>/, '2 answers: no tone yet');
  assert.doesNotMatch(readinessHtml(facts(stats(answered(1, 3, 3)))), /class="(?:correct|incorrect)-label"|<strong/, 'tones come from data-tone, as in the counts row');
});

// 2.13.0 (the owner, 2026-11-24): a score shown as 100% shines; any other text stays as it is.
test('shine wraps only the text "100%"', async () => {
  const { shine } = await import('../analytics.mjs');
  assert.equal(shine('100%'), '<span class="perfect">100%</span>');
  for (const text of ['99%', '0%', '—', '100', '1000%']) assert.equal(shine(text), text);
});
