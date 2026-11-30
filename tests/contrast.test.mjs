// Contrast of the theme tokens (fleet v2 DEC 5, 2026-11-23), computed from the stylesheet, never by hand: WCAG 2.2
// relative luminance. Text and answer marks need at least 4.5:1, borders of controls and quiet answer lines at least
// 3:1, on the real grounds (paper, sheet and the fill each one sits on), in the light and the dark theme.
// Also holds invariant (d): only the 4 accessibility !important declarations exist.
// Inputs: site/dist/styles.css. Outputs: test results. Run: node --test site/tests/contrast.test.mjs
// Network: none
// Writes: none
// Credentials: none
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const css = await readFile(new URL('../styles.css', import.meta.url), 'utf8');
// The custom properties of one token rule (the first rule whose selector is exactly this text).
const tokens = selector => {
  const start = css.indexOf(`\n${selector}{`);
  assert.ok(start >= 0, `no rule ${selector}`);
  const body = css.slice(start + selector.length + 2, css.indexOf('\n', start + 1));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):(#[0-9A-Fa-f]{3,6})\b/g)].map(([, name, value]) => [name, value]));
};
const light = tokens(':root'), dark = {...light, ...tokens(':root[data-theme="dark"]')};
// The relative luminance of a #rgb or #rrggbb colour (WCAG 2.2).
const luminance = hex => {
  const h = hex.slice(1).length === 3 ? [...hex.slice(1)].map(c => c + c).join('') : hex.slice(1);
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
    .map(c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
// The contrast ratio of two colours, 1 to 21.
export const ratio = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const TEXT = 4.5, UI = 3;
// [foreground token, background token, minimum]: the pairs the app draws.
const PAIRS = [
  ...['--ink', '--muted', '--blue', '--good', '--bad', '--gold', '--warn', '--violet', '--scholar', '--focus']
    .flatMap(fg => [[fg, '--paper', TEXT], [fg, '--sheet', TEXT]]),
  ['--blue-ink', '--blue', TEXT], ['--blue', '--blue-soft', TEXT], ['--violet', '--violet-soft', TEXT],
  ['--good', '--good-soft', TEXT], ['--bad', '--bad-soft', TEXT], ['--gold', '--gold-soft', TEXT], ['--scholar', '--scholar-soft', TEXT],
  ['--good-mark', '--good-quiet', TEXT], ['--bad-mark', '--bad-quiet', TEXT], ['--good-mark', '--sheet', TEXT], ['--bad-mark', '--sheet', TEXT],
  ['--control', '--paper', UI], ['--control', '--sheet', UI],
  ['--good-quiet-line', '--good-quiet', UI], ['--bad-quiet-line', '--bad-quiet', UI],
];
// A token value; --warn is var(--gold).
const value = (set, name) => set[name] ?? (name === '--warn' ? set['--gold'] : undefined);

for (const [theme, set] of [['light', light], ['dark', dark]]) {
  test(`${theme} theme: every text, mark and control border pair meets its minimum`, () => {
    const low = [];
    for (const [fg, bg, min] of PAIRS) {
      const a = value(set, fg), b = value(set, bg);
      assert.ok(a && b, `${theme}: ${fg} or ${bg} is not a colour token`);
      const r = ratio(a, b);
      if (r < min) low.push(`${fg} ${a} on ${bg} ${b}: ${r.toFixed(2)} < ${min}`);
    }
    assert.deepEqual(low, []);
  });
}

// The exact DEC 5 values pin the look: scripts/test.sh (a change by hand; ICF_LOOK_WARN=1) prints a WARN line for each
// difference and goes on; scripts/check_project.sh fails on it (option B, the owner, 2026-11-25).
test('DEC 5 values: blue #00539F, light control #6C7B8E, dark control #64758E, warn is the gold token', () => {
  const pinned = [['light --blue', light['--blue'], '#00539F'], ['light --control', light['--control'], '#6C7B8E'],
    ['dark --control', dark['--control'], '#64758E']];
  const differ = pinned.filter(([, value, expected]) => value !== expected)
    .map(([name, value, expected]) => `${name} is ${value}, not ${expected}`);
  if (!/--warn:var\(--gold\)/.test(css)) differ.push('--warn is not var(--gold)');
  if (differ.length && process.env.ICF_LOOK_WARN === '1') {
    console.log(`WARN look test "DEC 5 values": ${differ.join('; ')}`);
    return;
  }
  assert.deepEqual(differ, []);
  assert.ok(ratio('#64758E', '#121C2B') > ratio('#5C6F8A', '#121C2B'), 'the kept dark control is higher than Option A');
});

test('the ratio function matches known WCAG values', () => {
  assert.equal(ratio('#000', '#FFF').toFixed(2), '21.00');
  assert.equal(ratio('#777', '#FFF').toFixed(2), '4.48');
  assert.equal(ratio('#0E1A2B', '#FFF').toFixed(2), '17.48');
});

test('the no-JS dark rule repeats the dark tokens exactly', () => {
  const dark = css.match(/\n:root\[data-theme="dark"\]\{([^\n]*)\}\n/)[1];
  assert.ok(css.includes(`@media (prefers-color-scheme:dark){:root:not([data-theme]){${dark}}}`));
});

test('invariant (d): only the 4 accessibility !important declarations', () => {
  const found = [...css.matchAll(/[\w-]+:[^;{}]*!important/g)].map(m => m[0]);
  assert.deepEqual(found, ['animation:none!important', 'transition:none!important', 'display:none!important', 'position:absolute!important']);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{\*,\*::before,\*::after\{animation:none!important;transition:none!important\}\}/);
  assert.match(css, /\[hidden\]\{display:none!important\}/);
  assert.match(css, /\.sr-only\{position:absolute!important;/);
});

// The prismatic 100% (2.13.0): every colour of each gradient is text, so each needs 4.5:1 on the paper and the sheet.
test('prismatic 100%: each gradient colour meets 4.5:1 on its theme grounds; reduced motion stops it', () => {
  const rule = css.slice(css.indexOf('.perfect{'), css.indexOf('@keyframes prism'));
  const lists = [...rule.matchAll(/--prism:([^;}]+)/g)].map(m => m[1].split(','));
  assert.equal(lists.length, 3, 'the light list and the dark list (with JavaScript and without)');
  const low = [];
  for (const [i, list] of lists.entries()) {
    const grounds = i === 0 ? [light] : [dark];
    for (const c of list) for (const set of grounds) for (const bg of ['--paper', '--sheet'])
      if (ratio(c, set[bg]) < TEXT) low.push(`${c} on ${set[bg]}: ${ratio(c, set[bg]).toFixed(2)}`);
  }
  assert.deepEqual(low, []);
  assert.match(rule, /@media \(prefers-reduced-motion:reduce\)\{animation:none;background-size:100% 100%\}/);
});
