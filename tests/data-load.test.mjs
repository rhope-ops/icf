// Behavioral unit tests for site/dist/data-load.mjs (fetchJson path normalization, cache modes, and sourceExcerpt retry).
// Inputs: site/dist/data-load.mjs (run in a node:vm sandbox with stubbed fetch, dynamic import, and app state).
// Outputs: Node test assertions for F7 behaviors.
// Run: node --test --experimental-test-isolation=none site/tests/data-load.test.mjs.
// Network: none.
// Writes: none (all stubs stay in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const DATA_LOAD_SRC = readFileSync(new URL('../data-load.mjs', import.meta.url), 'utf8');

/**
 * Load site/dist/data-load.mjs inside a node:vm sandbox with controllable stubs for fetch, dynImport, and shared state.
 * @param {object} [overrides] optional stub overrides (fetch, dynImport, releaseFiles, FEATURES, shared, EXCERPT_SCREENS).
 * @returns {object} sandbox exports (fetchJson, sourceExcerpt) plus spies (fetches, imports, renders, shared).
 */
function loadDataLoad(overrides = {}) {
  const fetches = [], imports = [];
  let renders = 0;
  const shared = { excerptKit: null, excerptKitLoad: null, linkData: null, linkLoad: null, linkFailed: false, step: 'study', ...overrides.shared };
  const releaseFiles = overrides.releaseFiles ?? { 'questions.json': 'aaaabbbbcccc', 'source-links.json': '111122223333' };
  const FEATURES = { sourceExcerpts: true, cardCatalog: true, ...overrides.FEATURES };
  const EXCERPT_SCREENS = overrides.EXCERPT_SCREENS ?? ['study', 'results', 'missed-review', 'exam-results', 'flash-card'];
  const defaultLogic = { validateLinks: raw => raw, excerptsFor: (data, id) => data[id] ?? [] };
  const defaultView = { excerptHtml: list => `<section class="source-excerpt">${list.join(',')}</section>` };
  // Record each fetch call and delegate to the test's fetch implementation.
  const fetch = async (url, opts) => {
    fetches.push({ url, opts: opts ? { ...opts } : opts });
    if (overrides.fetch) return overrides.fetch(url, opts);
    return { ok: true, status: 200, json: async () => ({ q1: ['Excerpt 1'] }) };
  };
  // Record each dynamic module import and return stubbed sources/reader modules.
  const dynImport = async spec => {
    imports.push(spec);
    if (overrides.dynImport) return overrides.dynImport(spec);
    return spec.includes('sources') ? defaultLogic : defaultView;
  };
  // Placeholder stub for unused side-effect imports.
  const noop = () => {};
  const stripped = DATA_LOAD_SRC
    .replace(/^import\s+[\s\S]*?;\s*$/gm, '')
    .replace(/\bexport\s+(?=(?:async\s+)?function\b|const\b)/g, '')
    .replace(/\bimport\((['"][^'"]+['"])\)/g, 'dynImport($1)');
  const ctx = {
    FEATURES, shared, EXCERPT_SCREENS, releaseFiles, fetch, dynImport,
    keepScroll: fn => fn(), render: () => { renders++; },
    main: { contains: () => false, querySelector: () => null },
    document: { activeElement: null, body: {} }, CSS: { escape: s => s },
    persist: noop, read: () => null, writeWaitingMissed: noop, catalogFromGlossary: g => g?.entries || [],
    mergeBlockQuestions: (b, raw) => { b.questions.push(...raw.questions); return b; },
    restoreGlossary: x => x, focusHeading: noop, syncScreens: noop, loadScholarGroup: async () => false,
    blockLoaded: () => true, restoreScholar: x => x, restoreScholarState: () => null, migrateBookmarks: noop,
    Promise, Error, Map
  };
  const api = vm.runInNewContext(`(() => {\n${stripped}\nreturn { fetchJson, sourceExcerpt, loadCards, loadExtras, loadBlockQuestions, blockQuestionsLoaded };\n})()`, ctx);
  return { ...api, fetches, imports, shared, getRenders: () => renders };
}

// Flush pending microtasks and macrotasks so async chains settle deterministically.
const flush = () => new Promise(resolve => setTimeout(resolve, 10));

test('fetchJson normalizes ./, bare, and leading-slash paths and uses default cache for tagged JSON', async () => {
  const env = loadDataLoad({ fetch: async () => ({ ok: true, status: 200, json: async () => ({ ok: true }) }) });
  for (const path of ['./questions.json', 'questions.json', '/questions.json']) {
    const data = await env.fetchJson(path);
    assert.deepEqual(data, { ok: true });
  }
  assert.deepEqual(env.fetches, [
    { url: './questions.json?v=aaaabbbbcccc', opts: { cache: 'default' } },
    { url: 'questions.json?v=aaaabbbbcccc', opts: { cache: 'default' } },
    { url: '/questions.json?v=aaaabbbbcccc', opts: { cache: 'default' } }
  ]);
});

test('fetchJson uses no-store for untagged paths and throws on non-OK HTTP status', async () => {
  const env = loadDataLoad({
    fetch: async url => url.includes('untagged') ? { ok: true, status: 200, json: async () => ({ untagged: 1 }) } : { ok: false, status: 503 }
  });
  assert.deepEqual(await env.fetchJson('./untagged.json'), { untagged: 1 });
  assert.deepEqual(env.fetches[0], { url: './untagged.json', opts: { cache: 'no-store' } });
  await assert.rejects(() => env.fetchJson('./questions.json'), /questions\.json 503/);
});

test('sourceExcerpt returns empty string and triggers zero loads when feature flag is off', () => {
  const env = loadDataLoad({ FEATURES: { sourceExcerpts: false } });
  assert.equal(env.sourceExcerpt({ id: 'q1' }), '');
  assert.equal(env.fetches.length, 0);
  assert.equal(env.imports.length, 0);
});

test('sourceExcerpt retries cleanly after offline fetch failure once shared.linkFailed is cleared', async () => {
  let online = false;
  const env = loadDataLoad({
    fetch: async () => {
      if (!online) throw new TypeError('offline');
      return { ok: true, status: 200, json: async () => ({ q1: ['Recovered excerpt'] }) };
    }
  });
  assert.match(env.sourceExcerpt({ id: 'q1' }), /aria-busy="true".*Loading source/);
  await flush();
  assert.equal(env.shared.linkFailed, true);
  assert.equal(env.shared.linkLoad, null);
  assert.equal(env.getRenders(), 1);
  assert.match(env.sourceExcerpt({ id: 'q1' }), /Source excerpt unavailable/);
  assert.equal(env.fetches.length, 1, 'no fetch while linkFailed is true');
  // Simulate window online recovery clearing shared.linkFailed.
  online = true;
  env.shared.linkFailed = false;
  assert.match(env.sourceExcerpt({ id: 'q1' }), /aria-busy="true".*Loading source/);
  await flush();
  assert.equal(env.shared.linkFailed, false);
  assert.equal(env.shared.linkLoad, null);
  assert.equal(env.fetches.length, 2);
  assert.equal(env.getRenders(), 2);
  assert.equal(env.sourceExcerpt({ id: 'q1' }), '<section class="source-excerpt">Recovered excerpt</section>');
});

test('sourceExcerpt retries cleanly when dynamic module import fails first', async () => {
  let failImport = true;
  const logic = { validateLinks: raw => raw, excerptsFor: (data, id) => data[id] ?? [] };
  const view = { excerptHtml: list => `<section>${list.join(',')}</section>` };
  const env = loadDataLoad({
    dynImport: async spec => {
      if (failImport && spec.includes('sources')) throw new TypeError('import failed');
      return spec.includes('sources') ? logic : view;
    }
  });
  assert.match(env.sourceExcerpt({ id: 'q1' }), /Loading source/);
  await flush();
  assert.equal(env.shared.excerptKitLoad, null);
  assert.equal(env.shared.linkLoad, null);
  assert.equal(env.shared.linkFailed, true);
  failImport = false;
  env.shared.linkFailed = false;
  assert.match(env.sourceExcerpt({ id: 'q1' }), /Loading source/);
  await flush();
  assert.equal(env.shared.linkFailed, false);
  assert.equal(env.sourceExcerpt({ id: 'q1' }), '<section>Excerpt 1</section>');
});

test('sourceExcerpt deduplicates concurrent calls in one render to one fetch and one redraw', async () => {
  const env = loadDataLoad();
  const htmls = ['q1', 'q2', 'q3'].map(id => env.sourceExcerpt({ id }));
  for (const html of htmls) assert.match(html, /Loading source/);
  await flush();
  assert.equal(env.fetches.length, 1, 'only one source-links.json fetch');
  assert.equal(env.getRenders(), 1, 'only one keepScroll(render) callback');
});

test('sourceExcerpt skips redraw when current screen is outside EXCERPT_SCREENS', async () => {
  const env = loadDataLoad({ shared: { step: 'blocks' } });
  env.sourceExcerpt({ id: 'q1' });
  await flush();
  assert.equal(env.getRenders(), 0, 'no redraw on non-excerpt screen');
});
