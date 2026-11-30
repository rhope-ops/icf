// Tests for the saved data layer (site/dist/storage.mjs): restoring a saved session, rejecting corrupt or forged saves,
// storage failures, flags and migrations. Uses the engine module and fixtures.
// Run: node --test site/tests/storage.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BANK_SCHEMA, MANUAL_SET, MISSED_SET, SESSION_SCHEMA, mergeBlockQuestions, persistence, restoreSession, reviewFlag, sessionSnapshot, validateBank, validateBlockQuestions } from '../storage.mjs';
import { recordSession, restoreStats } from '../analytics.mjs';
import { start, transition } from '../engine.mjs';
import { pool, seeded, blocks } from './fixtures.mjs';
const bank = { schema: BANK_SCHEMA, blocks, version: 'test-v2', questions: pool(3) };
// Start a session on the test bank with a fixed random source.
const session = () => start(bank.questions, { version: bank.version, random: seeded() });
test('saved appearance restores paused with answer order, mistakes, timers and retry obligation', () => {
 let s = session(); s = transition(s, { type: 'tick', ms: 21000 }, seeded()); s = transition(s, { type: 'answer', id: 'TEST-1-A2' }, seeded());
 const restored = restoreSession(JSON.parse(JSON.stringify(s)), bank);
 assert.deepEqual(restored, { ...s, paused: true });
 const compact = restoreSession(JSON.parse(JSON.stringify(sessionSnapshot(s))), bank);
 assert.deepEqual(compact, { ...s, paused: true });
});
test('corrupt, older schema, stale or forged saved state is rejected without affecting content/flags', () => {
 const cases = [s => s.schema = 1, s => s.schema = 99, s => s.version = 'old', s => s.queue.push('not-in-pool'), s => s.pool.push(s.pool[0]), s => s.current.order[0] = 'fake',
 s => s.current.stage = 9, s => s.activeMs = -1, s => s.questions[0].correctAnswerId = 'TEST-1-A2', s => s.correctIds.push('TEST-1'),
 s => s.current = null, s => s.current.eliminated = ['TEST-1-A1'], s => s.current.retryScheduled = true];
 for (const mutate of cases) { const s = session(); mutate(s); assert.equal(restoreSession(s, bank), null); }
 assert.equal(restoreSession(null, bank), null); assert.equal(restoreSession('garbage', bank), null);
});
test('storage access/quota/JSON failure has explicit temporary-data recovery', () => {
 const bad = persistence({ getItem() { throw Error('denied'); }, setItem() { throw Error('quota'); }, removeItem() { throw Error(); } });
 assert.equal(bad.read('session').value, null); assert.match(bad.read('profile').error, /temporary/); assert.match(bad.write('flags', {}), /temporary/); assert.ok(bad.clear());
 assert.ok(persistence({ getItem: () => '{broken' }).read('session').error);
});
test('question/individual-answer feedback stays independent from grading and includes pinned assessments', () => {
 const q = bank.questions[0], s = session(), before = structuredClone(s);
 const f = reviewFlag({ version: bank.version, question: q, questionFlag: true, answerIds: [q.answers[2].id], note: '<b>Literal note</b>', now: '2026-11-05T18:00:00Z' });
 assert.deepEqual(s, before); assert.deepEqual(f.answerIds, ['TEST-1-A3']); assert.equal(f.note, '<b>Literal note</b>');
 assert.deepEqual(f.assessment, q.testing); assert.equal(f.version, bank.version);
 assert.throws(() => reviewFlag({ version: bank.version, question: q, answerIds: ['foreign-answer'] }));
});
test('served content enforces schema 2, rejects legacy schema 1/textDictionary, and validates split block files', () => {
 assert.equal(BANK_SCHEMA, 2); assert.equal(SESSION_SCHEMA, 2);
 assert.deepEqual(MISSED_SET, { id: 'missed', name: 'Missed Questions' });
 assert.deepEqual(MANUAL_SET, { id: 'manual', name: 'Manual' });
 assert.equal(validateBank(bank), bank);
 assert.throws(() => validateBank({ ...bank, schema: 1 }), /Invalid study content/);
 assert.throws(() => validateBank({ ...bank, textDictionary: [] }), /Invalid study content/);
 for (const mutate of [q => q.testing.status = null, q => q.testing.quality_assessment.status = 'held', q => q.answers[0].id = q.answers[1].id, q => q.correctAnswerId = 'fake']) {
  const b = structuredClone(bank); mutate(b.questions[0]); assert.throws(() => validateBank(b));
 }
 const catalog = validateBank({ schema: 2, blocks, version: 'test-v2', questions: [] });
 const part = { schema: 2, bankVersion: 'test-v2', block: 4, questions: pool(3) };
 assert.equal(validateBlockQuestions(part, catalog), part);
 mergeBlockQuestions(catalog, part);
 assert.equal(catalog.questions.length, 3);
 assert.throws(() => validateBlockQuestions({ ...part, schema: 1 }, catalog), /Invalid block study content/);
 assert.throws(() => validateBlockQuestions({ ...part, bankVersion: 'wrong' }, catalog), /Invalid block study content/);
});
test('recordSession caps stats.sessions at the newest 100 entries', () => {
 let stats = restoreStats(null);
 for (let i = 1; i <= 105; i++) {
  const s = start(bank.questions, { version: bank.version, random: seeded() });
  s.id = `sess-${i}`;
  stats = recordSession(stats, s);
 }
 const keys = Object.keys(stats.sessions);
 assert.equal(keys.length, 100);
 assert.equal(stats.sessions['sess-1'], undefined, 'oldest sessions are evicted');
 assert.equal(stats.sessions['sess-5'], undefined, 'fifth oldest session is evicted');
 assert.ok(stats.sessions['sess-6'], 'sixth session is kept');
 assert.ok(stats.sessions['sess-105'], 'newest session is kept');
});
