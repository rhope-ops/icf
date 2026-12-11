// Tests of the page-count module: the beacon is added on the public Site only, with the attributes Cloudflare
// gives, and index.html loads the module. Inputs: site/dist/pagecount.mjs and index.html. Outputs: test results.
// Run: node --test site/tests/pagecount.test.mjs
// Network: none
// Writes: none
// Credentials: none
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PAGECOUNT_CONFIG, countsHere, beaconAttributes, startPageCount } from '../pagecount.mjs';

const {siteHost: SITE_HOST, sitePath: SITE_PATH, beaconUrl: BEACON_URL, beaconToken: BEACON_TOKEN} = PAGECOUNT_CONFIG;

// A stand-in for the page: it records the script elements that the module adds to the head.
const fakePage = () => {
  const added = [];
  return {added, head: {append: element => added.push(element)},
    createElement: tag => ({tag, attributes: {}, setAttribute(name, value) { this.attributes[name] = value; }})};
};

// Fleet v2 invariants (a) and (c): the live Site values and the beacon stay active. config/site.json is the single
// source of truth so a deliberate owner update (new Site address or token rotation) flows into the build and tests.
test('the config object matches config/site.json and cannot be changed at run time', async () => {
  const siteConfig = JSON.parse(await readFile(new URL('../config/site.json', import.meta.url), 'utf8'));
  assert.ok(typeof siteConfig.siteHost === 'string' && siteConfig.siteHost.length > 0 && !/[\s/]/.test(siteConfig.siteHost));
  assert.ok(typeof siteConfig.sitePath === 'string' && siteConfig.sitePath.startsWith('/') && siteConfig.sitePath.endsWith('/'));
  assert.match(siteConfig.beaconToken, /^[0-9a-f]{32}$/);
  assert.match(siteConfig.siteRepo, /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/);
  assert.deepEqual({...PAGECOUNT_CONFIG}, {siteHost: siteConfig.siteHost, sitePath: siteConfig.sitePath,
    beaconUrl: 'https://static.cloudflareinsights.com/beacon.min.js', beaconToken: siteConfig.beaconToken});
  assert.ok(Object.isFrozen(PAGECOUNT_CONFIG));
});

test('only the public Site is counted', () => {
  assert.equal(countsHere({hostname: SITE_HOST, pathname: SITE_PATH}), true);
  assert.equal(countsHere({hostname: SITE_HOST, pathname: '/index.html'}), true);
  assert.equal(countsHere({hostname: SITE_HOST, pathname: '/refresh'}), true);
  // A former host, a preview deploy, a third-party host, a local copy and a look-alike host are not counted.
  for (const address of [{hostname: 'rhope-ops.github.io', pathname: '/icf/'}, {hostname: `a1b2c3d4.${SITE_HOST}`, pathname: '/'},
    {hostname: 'preview.example.com', pathname: '/'}, {hostname: 'localhost', pathname: '/'}, {hostname: '', pathname: '/'},
    {hostname: `${SITE_HOST}.example.com`, pathname: '/'}]) assert.equal(countsHere(address), false, JSON.stringify(address));
});

test('the beacon element is the one Cloudflare gives, with only the token as its settings', () => {
  const attributes = beaconAttributes();
  assert.deepEqual(Object.keys(attributes), ['type', 'src', 'data-cf-beacon']);
  assert.equal(attributes.src, BEACON_URL);
  assert.equal(new URL(BEACON_URL).hostname, 'static.cloudflareinsights.com');
  assert.deepEqual(JSON.parse(attributes['data-cf-beacon']), {token: BEACON_TOKEN});
  assert.match(BEACON_TOKEN, /^[0-9a-f]{32}$/);
});

test('the beacon is added one time on the Site and never elsewhere', () => {
  const site = fakePage();
  assert.equal(startPageCount(site, {hostname: SITE_HOST, pathname: SITE_PATH}), true);
  assert.equal(site.added.length, 1);
  assert.equal(site.added[0].tag, 'script');
  assert.deepEqual(site.added[0].attributes, beaconAttributes());
  const other = fakePage();
  assert.equal(startPageCount(other, {hostname: 'localhost', pathname: '/'}), false);
  assert.equal(other.added.length, 0);
});

test('index.html loads the module after the app, and names no analytics host itself', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const app = html.indexOf("<script type=\"module\">import './app.mjs';</script>");
  const count = html.indexOf("<script type=\"module\">import './pagecount.mjs';</script>");
  assert.ok(app > 0 && count > app);
  assert.doesNotMatch(html, /cloudflareinsights/);
});
