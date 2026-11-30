// Clean-slate handover save schema tests: verify round-trip save/load/copy-paste on schema 2 and strict rejection
// of legacy schema 1, unknown versions, and corrupt saves. Also verifies migrations.json and storage-migrate.mjs are retired.
// Inputs: site/dist/questions.json + questions-B1..B5.json.
// Run: node --test site/tests/save-migrations.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (in-memory only).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { BANK_SCHEMA, SESSION_SCHEMA, restoreSession, sessionSnapshot } from '../storage.mjs';
import { start, transition } from '../engine.mjs';
import { restoreExam, startExam, formsFor } from '../exam.mjs';
import { restoreCardSets } from '../flashcards.mjs';
import { loadBank, seeded } from './fixtures.mjs';

const bank = loadBank();
const isStandard = q => !['Hard', 'Exam'].includes(q.studyMode);
const isHard = q => q.studyMode === 'Hard';

test('migrations.json and storage-migrate.mjs are retired on the clean handover schema', () => {
  assert.equal(existsSync(new URL('../migrations.json', import.meta.url)), false);
  assert.equal(existsSync(new URL('../storage-migrate.mjs', import.meta.url)), false);
  assert.equal(bank.schema, BANK_SCHEMA);
  assert.equal('migrations' in bank, false);
  assert.equal('migrationVersions' in bank, false);
  assert.equal('textDictionary' in bank, false);
});

test('clean schema 2 study sessions (Assisted, Unassisted, Hard) round-trip cleanly via full and compact snapshots', () => {
  for (const [mode, pred] of [['Assisted', isStandard], ['Unassisted', isStandard], ['Hard', isHard]]) {
    const pool = bank.questions.filter(pred).slice(0, 3);
    let s = start(pool, { version: bank.version, mode, random: seeded(7) });
    assert.equal(s.schema, SESSION_SCHEMA);
    s = transition(s, { type: 'tick', ms: 1500 }, seeded(8));
    const q = pool.find(x => x.id === s.current.id);
    s = transition(s, { type: 'answer', id: q.correctAnswerId }, seeded(9));
    for (const saved of [JSON.parse(JSON.stringify(s)), JSON.parse(JSON.stringify(sessionSnapshot(s)))]) {
      const restored = restoreSession(saved, bank);
      assert.ok(restored, `${mode} restores`);
      assert.equal(restored.schema, SESSION_SCHEMA);
      assert.equal(restored.version, bank.version);
      assert.deepEqual(restored.correctIds, s.correctIds);
    }
  }
});

test('legacy schema 1, unknown versions, and corrupt study/exam/card-set saves are strictly rejected', () => {
  const pool = bank.questions.filter(isStandard).slice(0, 3);
  const s = start(pool, { version: bank.version, mode: 'Assisted', random: seeded(1) });
  assert.equal(restoreSession({ ...s, schema: 1 }, bank), null, 'legacy schema 1 session rejected');
  assert.equal(restoreSession({ ...s, schema: 99 }, bank), null, 'unknown schema session rejected');
  assert.equal(restoreSession({ ...s, version: 'sha256:legacy-version' }, bank), null, 'older bank version rejected');
  assert.equal(restoreSession({ ...sessionSnapshot(s), schema: 1 }, bank), null, 'legacy compact snapshot rejected');

  const f4 = formsFor(bank, 4);
  const ex = startExam(bank.questions, { version: bank.version, block: 4, form: 'A', formIds: f4.forms.A, cycle: 1, now: 1000, id: 'e1', random: seeded(2) });
  assert.equal(ex.schema, 2);
  assert.ok(restoreExam(JSON.parse(JSON.stringify(ex)), bank), 'schema 2 exam restores');
  assert.equal(restoreExam({ ...ex, schema: 1 }, bank), null, 'legacy schema 1 exam rejected');
  assert.equal(restoreExam({ ...ex, version: 'sha256:legacy-version' }, bank), null, 'older bank version exam rejected');

  assert.throws(() => restoreCardSets({ schema: 1, sets: [{ id: 'missed', name: 'Missed Questions', questionIds: [] }] }), /could not be read/);
  assert.throws(() => restoreCardSets({ schema: 2, sets: [{ id: 'missed', name: 'Missed Questions', questionIds: [], cards: [] }] }), /could not be read/);
  assert.throws(() => restoreCardSets({ schema: 99, sets: [] }), /could not be read/);
  const cleanSets = restoreCardSets();
  assert.equal(cleanSets.schema, 3);
  assert.deepEqual(restoreCardSets(JSON.parse(JSON.stringify(cleanSets))), cleanSets);
});
