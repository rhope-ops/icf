// Exam forms (2.0.0 code, 2.1.0 data). The rotation tests run on a fixture: the shipped study bank (its real Exam
// items and forms removed) plus 60 synthetic Exam-tier items and forms A and B (30 each, units 4/9/4/5/2/2/2/2).
// Synthetic data only; never served. The shipped 2.1.0 forms are checked separately below.
// Inputs: site/dist/questions.json (read as text and copied in memory) and synthetic data.
// Run: node --test site/tests/exam-forms.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { CATALOG, loadBank, makeQuestion, seeded } from './fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as ex from '../exam.mjs';
import * as screens from '../screens.mjs';
import { validateBank } from '../storage.mjs';
import { questionsForMode, STUDY_MODES, eligible } from '../engine.mjs';
import { previewCards, cardForQuestion } from '../flashcards.mjs';
import { markMissed, notUnderstoodQuestions } from '../learning.mjs';

const shipped = loadBank();
const PER_UNIT = { 1: 4, 2: 7, 3: 5, 4: 6, 5: 2, 6: 3, 7: 1, 8: 2 };
// The shipped bank without the Exam tier: what a bank without examForms looks like (the 2.0.0 shape).
function studyOnly() {
  const raw = validateBank(structuredClone(shipped));
  raw.questions = raw.questions.filter(q => q.studyMode !== 'Exam'); delete raw.examForms;
  for (const b of raw.blocks) delete b.examFormOrder;
  return raw;
}
/**
 * Build a synthetic bank: the study-only bank plus 60 Exam-tier items in forms A and B (30 each, by unit as PER_UNIT).
 * @returns {object} the validated bank with examForms for block 4.
 */
function fixtureBank() {
  const raw = studyOnly(), forms = { A: [], B: [] };
  for (const form of ['A', 'B']) for (const [unit, n] of Object.entries(PER_UNIT)) for (let i = 0; i < n; i++) {
    const q = makeQuestion(`${form}${unit}${i}`, [Number(unit)]), id = `B4-X-U${unit}-Q${form === 'A' ? 1 : 2}${String(i).padStart(2, '0')}`;
    q.id = id; q.stem = `Synthetic choice, exam ${form} ${unit} ${i}?`; q.difficulty = 'Exam'; q.studyMode = 'Exam';
    q.answers = q.answers.map((a, k) => ({ ...a, id: `${id}-A${k + 1}` })); q.correctAnswerId = `${id}-A1`;
    raw.questions.push(q); forms[form].push(id);
  }
  raw.examForms = { 4: { order: ['A', 'B'], forms } };
  return validateBank(raw);
}
const bank = fixtureBank(), forms = ex.formsFor(bank, 4);
// Take one exam of the next form: start it, then submit it (or let it time out) and return the exam.
const take = (cycles, { timedOut = false, random, at }) => {
  const s = ex.formStatus(cycles, forms, 4);
  let exam = ex.startExam(bank.questions, { version: bank.version, block: 4, form: s.next, formIds: forms.forms[s.next], cycle: s.cycle, now: at, id: `e-${s.cycle}-${s.next}`, random });
  exam = timedOut ? ex.settleExam(exam, exam.deadline + 5) : ex.examEvent(exam, { type: 'submit' }, at + 1000);
  assert.ok(exam.submitted);
  return { exam, cycles: ex.countExam(cycles, exam, forms) };
};

test('all 5 blocks (B1-B5) ship Forms A and B: 30 + 30 Exam items each, none in a study pool or flashcards', () => {
  const real = validateBank(structuredClone(shipped));
  assert.deepEqual(Object.keys(real.examForms), ['1', '2', '3', '4', '5']);
  const byId = new Map(real.questions.map(q => [q.id, q]));
  const cardQids = new Set(previewCards(real.questions, CATALOG).map(c => c.questionId));
  for (const block of [1, 2, 3, 4, 5]) {
    const f = ex.formsFor(real, block);
    assert.ok(f, `Block ${block} examForms present`);
    assert.deepEqual(f.order, ['A', 'B'], `Block ${block} form order`);
    assert.equal(f.forms.A.length, 30, `Block ${block} Form A length`);
    assert.equal(f.forms.B.length, 30, `Block ${block} Form B length`);
    const all = [...f.forms.A, ...f.forms.B];
    assert.equal(new Set(all).size, 60, `Block ${block} 60 unique exam items`);
    const idRe = new RegExp(`^B${block}-X-U\\d{1,2}-Q\\d{3}$`);
    for (const n of f.order) {
      const units = {};
      for (const id of f.forms[n]) {
        const q = byId.get(id);
        assert.ok(q && q.studyMode === 'Exam' && q.difficulty === 'Exam' && q.block === block && idRe.test(id), id);
        units[q.units[0]] = (units[q.units[0]] || 0) + 1;
      }
      if (block === 4) assert.deepEqual(units, PER_UNIT, `Block 4 Form ${n} per-unit counts`);
    }
    const exam = real.questions.filter(q => q.studyMode === 'Exam' && q.block === block).map(q => q.id);
    assert.deepEqual(new Set(exam), new Set(all), `every Block ${block} Exam item is on exactly one form`);
    assert.ok(!ex.standardPool(real.questions, block).some(q => q.studyMode === 'Exam'), `Block ${block} not in Standard draw`);
    assert.ok(!exam.some(id => cardQids.has(id)), `Block ${block} Exam items have no flash cards`);
    assert.ok(f.rules.length >= 4, `Block ${block} exam rules`);
  }
  for (const mode of STUDY_MODES) assert.ok(!questionsForMode(real.questions, mode).some(q => q.studyMode === 'Exam'), mode);
  // The first exam on a fresh device is Form A; after it is submitted, Form B.
  const f4 = ex.formsFor(real, 4);
  let cycles = ex.restoreCycles(null, [], real);
  assert.equal(ex.formStatus(cycles, f4, 4).next, 'A');
  const e = ex.examEvent(ex.startExam(real.questions, { version: real.version, block: 4, form: 'A', formIds: f4.forms.A, cycle: 1, now: 0, id: 'a1', random: seeded(1) }), { type: 'submit' }, 1000);
  assert.equal(ex.formStatus(ex.countExam(cycles, e, f4), f4, 4).next, 'B');
});

// Block 5 spec 3 bank, 2026-11-16: two forms of 30, units 7/6/2/1/3/3/8 (2026-11-15: 7/7/3/1/3/3/6; 2.1.33: Forms A, B and C).
test('Block 5 ships Forms A and B: 30 each, units 7/6/2/1/3/3/8, every B5 Exam item on one form, A then B then a new cycle', () => {
  const real = validateBank(structuredClone(shipped)), f = ex.formsFor(real, 5), PER_UNIT_5 = { 1: 7, 2: 6, 3: 2, 4: 1, 5: 3, 6: 3, 7: 8 };
  assert.ok(f); assert.deepEqual(f.order, ['A', 'B']);
  const byId = new Map(real.questions.map(q => [q.id, q])), all = f.order.flatMap(n => f.forms[n]);
  assert.equal(all.length, 60); assert.equal(new Set(all).size, 60);
  for (const n of f.order) {
    const units = {};
    for (const id of f.forms[n]) {
      const q = byId.get(id);
      assert.ok(q && q.studyMode === 'Exam' && q.difficulty === 'Exam' && q.block === 5 && /^B5-X-U\d-Q\d{3}$/.test(id), id);
      units[q.units[0]] = (units[q.units[0]] || 0) + 1;
    }
    assert.deepEqual(units, PER_UNIT_5, `Block 5 Form ${n} per-unit counts`);
  }
  const exam = real.questions.filter(q => q.studyMode === 'Exam' && q.block === 5).map(q => q.id);
  assert.deepEqual(new Set(exam), new Set(all), 'every Block 5 Exam item is on exactly one form');
  assert.ok(!ex.standardPool(real.questions, 5).some(q => q.studyMode === 'Exam'), 'not in the Standard draw');
  assert.ok(!previewCards(real.questions, CATALOG).some(c => exam.includes(c.questionId)), 'no flash cards');
  let cycles = ex.restoreCycles(null, [], real);
  assert.equal(ex.formStatus(cycles, f, 5).next, 'A');
  for (const [form, next, n] of [['A', 'B', 1], ['B', 'A', 2]]) {
    const e = ex.examEvent(ex.startExam(real.questions, { version: real.version, block: 5, form, formIds: f.forms[form], cycle: 1, now: 0, id: 'b5' + n, random: seeded(n) }), { type: 'submit' }, 1000);
    cycles = ex.countExam(cycles, e, f);
    assert.equal(ex.formStatus(cycles, f, 5).next, next);
  }
  assert.equal(ex.formStatus(cycles, f, 5).cycle, 2, 'after Form B a new cycle starts');
});

test('examForms absent: the exam is the Standard draw and the setup shows the blueprint, not forms', () => {
  const real = validateBank(studyOnly()), block = real.blocks[0];
  const status = ex.formStatus({ schema: 1, blocks: {} }, ex.formsFor(real, 4), 4);
  assert.equal(status.next, null);
  const e = ex.startExam(real.questions, { version: real.version, block: 4, now: 0, id: 'std', random: seeded(3) });
  assert.equal(e.form, undefined); assert.equal(e.mix, 'standard'); assert.equal(e.pool.length, ex.EXAM.size);
  assert.ok(e.pool.every(id => { const q = real.questions.find(x => x.id === id); return ['Easy', 'Medium'].includes(q.difficulty) && !q.studyMode; }));
  const html = screens.examSetupHtml({ block, forms: null, status, plan: ex.blueprint(ex.standardPool(real.questions, 4)), last: null, studyOpen: false });
  assert.match(html, /Blueprint · 30 questions from \d+/); assert.match(html, /<dt>Easy<\/dt>/); assert.match(html, /<dt>Medium<\/dt>/);
  assert.doesNotMatch(html, /<dt>Hard<\/dt>|exam-mix|id="exam-mix"|Version A|form-status/);
  // A Standard exam never counts toward a form cycle.
  const done = ex.examEvent(e, { type: 'submit' }, 1000);
  assert.deepEqual(ex.countExam({ schema: 1, blocks: {} }, done, forms).blocks, {});
  assert.equal(ex.examLabel(done), 'Standard');
});

test('examForms present: forms rotate A, B, then a new cycle; auto-submit counts; order is random each cycle', () => {
  assert.deepEqual(forms.order, ['A', 'B']);
  for (const n of forms.order) {
    assert.equal(forms.forms[n].length, 30);
    const units = {}; for (const id of forms.forms[n]) { const u = bank.questions.find(q => q.id === id).units[0]; units[u] = (units[u] || 0) + 1; }
    assert.deepEqual(units, PER_UNIT, `Form ${n} per-unit counts`);
  }
  let cycles = ex.restoreCycles(null, [{ id: 'old1', at: 1, block: 4, includeHard: false, mix: 'standard', correct: 20, size: 30, pass: false, timedOut: false, timeUsedMs: 1 }], bank);
  assert.deepEqual(ex.formStatus(cycles, forms, 4), { cycle: 1, taken: [], next: 'A' }, 'earlier Standard exams do not count');
  const random = seeded(42);
  const a1 = take(cycles, { random, at: 1e6 }); cycles = a1.cycles;
  assert.equal(a1.exam.form, 'A'); assert.deepEqual(new Set(a1.exam.pool), new Set(forms.forms.A));
  assert.deepEqual(ex.formStatus(cycles, forms, 4), { cycle: 1, taken: ['A'], next: 'B' });
  assert.deepEqual(ex.countExam(cycles, a1.exam, forms), cycles, 'counting the same exam twice changes nothing');
  const b1 = take(cycles, { timedOut: true, random, at: 1e7 }); cycles = b1.cycles;
  assert.ok(b1.exam.timedOut); assert.equal(b1.exam.form, 'B');
  assert.deepEqual(ex.formStatus(cycles, forms, 4), { cycle: 2, taken: [], next: 'A' }, 'auto-submit at 0:00 counts');
  const a2 = take(cycles, { random, at: 1e8 }); cycles = a2.cycles;
  assert.equal(a2.exam.cycle, 2); assert.deepEqual(new Set(a2.exam.pool), new Set(a1.exam.pool));
  assert.notDeepEqual(a2.exam.pool, a1.exam.pool, 'question order differs');
  assert.ok(a1.exam.pool.some(id => a2.exam.orders[id].join() !== a1.exam.orders[id].join()), 'answer order differs');
  const live = ex.startExam(bank.questions, { version: bank.version, block: 4, form: 'B', formIds: forms.forms.B, cycle: 2, now: 5, id: 'live', random });
  assert.deepEqual(ex.countExam(cycles, live, forms), cycles, 'an exam in progress does not count');
  const history = [a1, b1, a2].map(({ exam }) => ex.historyEntry(exam, ex.examResults(exam, bank.questions, bank.blocks)));
  assert.deepEqual(ex.restoreCycles(undefined, ex.restoreHistory(history), bank).blocks, cycles.blocks, 'rebuilds from history');
  assert.deepEqual(ex.restoreCycles({ schema: 9 }, history, bank).blocks, cycles.blocks, 'unknown state rebuilds from history');
  assert.deepEqual(ex.restoreCycles(JSON.parse(JSON.stringify(cycles)), [], bank), cycles, 'schema 1 round-trips');
  assert.equal(ex.examLabel(history[0]), 'Version A');
  assert.throws(() => ex.startExam(bank.questions, { version: bank.version, block: 4, form: 'A', formIds: forms.forms.A.slice(1), now: 1, id: 'x' }));
  assert.ok(ex.restoreExam(JSON.parse(JSON.stringify(live)), bank));
  assert.equal(ex.restoreExam({ ...live, pool: [...live.pool.slice(1), bank.questions[0].id] }, bank), null, 'a form exam with a foreign question is refused');
  const html = screens.examSetupHtml({ block: bank.blocks[0], forms, status: ex.formStatus(cycles, forms, 4), plan: null, last: null, studyOpen: false });
  assert.doesNotMatch(html, /of 2 ·/); assert.match(html, /<p class="label">Cycle 2<\/p>/); assert.match(html, /data-tone="violet">Version B</); assert.doesNotMatch(html, /Blueprint/);
});

test('Exam-tier items never appear in study modes, flash cards or marked review', () => {
  const ids = new Set(bank.questions.filter(q => q.studyMode === 'Exam').map(q => q.id));
  assert.equal(ids.size, 60);
  for (const mode of STUDY_MODES) {
    assert.ok(!questionsForMode(bank.questions, mode).some(q => ids.has(q.id)), mode);
    assert.ok(!eligible(questionsForMode(bank.questions, mode), bank.blocks[0].units.map(u => u.id), 'Slides and Text', 4).some(q => ids.has(q.id)));
  }
  const catalog = previewCards(bank.questions, CATALOG);
  assert.ok([...ids].every(id => !cardForQuestion(catalog, id)) && !catalog.some(c => ids.has(c.questionId)));
  assert.equal(notUnderstoodQuestions(bank, markMissed({}, bank.version, [...ids], 'now'), null, 4).length, 0);
  assert.ok(!ex.standardPool(bank.questions, 4).some(q => ids.has(q.id)), 'nor in the Standard draw');
});
