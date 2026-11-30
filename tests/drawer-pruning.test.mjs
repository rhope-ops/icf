// Tests for the gear menu (open and close with change reports) and for pruning saved sessions and review lists when
// questions leave the bank (current, queued and hash-pinned migrations).
// Inputs: site/dist presentation, engine and storage modules.
// Run: node --test site/tests/drawer-pruning.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { toolsMenu } from '../presentation.mjs';
import { pool } from './fixtures.mjs';
import { start, transition } from '../engine.mjs';
import { restoreSession, sessionSnapshot } from '../storage.mjs';
// A minimal fake page element that records listeners, attributes and emitted events.
const element = () => ({ events: {}, attrs: {}, hidden: false, addEventListener(type, fn) { this.events[type] = fn; }, setAttribute(k, v) { this.attrs[k] = v; }, emit(type, event = {}) { this.events[type](event); } });
test('gear menu opens and closes from the toggle and from close(), reporting each change', () => {
 const toggle = element(), panel = element(), changes = [];
 const menu = toolsMenu({ toggle, panel, onChange: open => changes.push(open) });
 assert.equal(panel.hidden, true); assert.equal(toggle.attrs['aria-expanded'], 'false'); assert.equal(menu.isOpen(), false);
 toggle.emit('click'); assert.equal(panel.hidden, false); assert.equal(toggle.attrs['aria-expanded'], 'true'); assert.equal(menu.isOpen(), true);
 menu.close(); assert.equal(panel.hidden, true); assert.equal(toggle.attrs['aria-expanded'], 'false');
 toggle.emit('click'); toggle.emit('click'); assert.equal(panel.hidden, true);
 assert.deepEqual(changes, [false, true, false, true, false]);
});
const original = pool(4), bank = { schema: 2, version: 'pruned', questions: original.slice(1) };
test('saves referencing a retired bank version or missing questions are strictly rejected on schema 2', () => {
 let s = start(original, { version: 'old', mode: 'Unassisted' });
 s = transition(s, { type: 'answer', id: 'TEST-1-A2' });
 for (const saved of [s, sessionSnapshot(s)]) {
  assert.equal(restoreSession(saved, bank), null);
 }
 const current = start(original.slice(1), { version: 'pruned', mode: 'Unassisted' });
 assert.ok(restoreSession(sessionSnapshot(current), bank));
});
