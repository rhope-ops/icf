// Course feature switches (site/dist/features.mjs): with every feature on the question file is unchanged; each switch
// off leaves out only its own part, and the result still passes validateBank. Synthetic switches; the served file.
// Inputs: site/dist/questions.json. Outputs: test results only. Run: node --test site/tests/features.test.mjs
// Network: none. Writes: none. Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadBank } from './fixtures.mjs';
import { withFeatures, studyModes } from '../features.mjs';
import { FEATURES } from '../settings.mjs';
import { validateBank } from '../storage.mjs';
import { eligible, sample, STUDY_MODES } from '../engine.mjs';
import { formsFor } from '../exam.mjs';

// A fresh copy of the served question bank (catalog + per-block files).
const raw = () => structuredClone(loadBank());
const ON = Object.fromEntries(Object.keys(FEATURES).map(name => [name, true]));
// The switches with every feature on except the named ones.
const off = (...names) => ({ ...ON, ...Object.fromEntries(names.map(name => [name, false])) });

test('this course ships with every feature on, and then the question file is unchanged', () => {
  assert.deepEqual(FEATURES, ON);
  const file = raw();
  assert.equal(withFeatures(file), file, 'the same object');
  assert.deepEqual(studyModes(), STUDY_MODES);
});

test('hard off: no Hard question and no Hard help level; the file stays valid', () => {
  const bank = validateBank(withFeatures(raw(), off('hard')));
  assert.ok(raw().questions.some(q => q.studyMode === 'Hard'), 'the served file has Hard questions to leave out');
  assert.ok(!bank.questions.some(q => q.studyMode === 'Hard'));
  assert.deepEqual(studyModes(off('hard')), STUDY_MODES.filter(m => m !== 'Hard'));
});

test('examForms off: no exam forms, so every exam is a Standard draw; the file stays valid', () => {
  const bank = validateBank(withFeatures(raw(), off('examForms')));
  assert.ok(formsFor(validateBank(raw()), 4), 'the served file has forms to leave out');
  assert.equal(bank.examForms, undefined);
  assert.equal(formsFor(bank, 4), null);
});

test('sourceFilter off: a question without a source group is read as slides, and sampling still works', () => {
  const file = raw();
  file.questions = file.questions.map(({ sourceGroup, ...q }) => q);
  assert.throws(() => validateBank(file), /Invalid question content/, 'with the filter on the source group is required');
  const bank = validateBank(withFeatures(file, off('sourceFilter')));
  assert.ok(bank.questions.every(q => q.sourceGroup === 'slides'));
  const pool = eligible(bank.questions.filter(q => q.block === 4 && !q.studyMode), [1, 2, 3], 'Slides and Text', 4);
  assert.equal(sample(pool, () => 0.5, 30).length, Math.min(30, pool.length));
});

test('every feature off at once: the file stays valid and has study questions', () => {
  const bank = validateBank(withFeatures(raw(), off(...Object.keys(FEATURES))));
  assert.ok(bank.questions.length > 0 && !bank.questions.some(q => q.studyMode === 'Hard') && bank.examForms === undefined);
});
