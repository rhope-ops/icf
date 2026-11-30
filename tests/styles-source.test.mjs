// The stylesheet is generated (DEC 11, fleet v2): site/styles/*.css, joined in name order and without their comments,
// must equal site/dist/styles.css (scripts/refresh_site.sh does the same with perl).
// Inputs: site/styles/*.css and site/dist/styles.css. Outputs: test results.
// Run: node --test site/tests/styles-source.test.mjs
// Network: none
// Writes: none
// Credentials: none
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';

const source = new URL('../styles/', import.meta.url), dist = new URL('../', import.meta.url);

test('site/dist/styles.css is the join of the source partials without comments (run bash scripts/refresh_site.sh)', async () => {
  const parts = (await readdir(source)).filter(name => name.endsWith('.css')).sort();
  assert.ok(parts.length >= 5, `${parts.length} partials`);
  const joined = (await Promise.all(parts.map(name => readFile(new URL(name, source), 'utf8')))).join('')
    .replace(/\/\*[\s\S]*?\*\/\n?/g, '');
  assert.equal(joined, await readFile(new URL('styles.css', dist), 'utf8'));
});

// The comment strip (perl in refresh_site.sh, the regex above) does not parse CSS: a "/*" inside a quoted string would
// be cut as a comment. No partial may hold one.
test('no source partial has "/*" inside a quoted string', async () => {
  const parts = (await readdir(source)).filter(name => name.endsWith('.css'));
  for (const name of parts) assert.doesNotMatch(await readFile(new URL(name, source), 'utf8'), /["'][^"'\n]*\/\*/, name);
});
