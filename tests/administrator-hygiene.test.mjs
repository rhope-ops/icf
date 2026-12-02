import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { onRequest } from '../functions/_middleware.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEXT_EXTS = new Set(['.json', '.mjs', '.js', '.css', '.html', '.yml', '.yaml', '.md', '.txt']);
const EXACT_TEXT_FILES = new Set(['.assetsignore', '_headers']);

function walkRepo(dir, files = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === '.git' || entry.name === 'node_modules') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkRepo(full, files);
    } else {
      files.push(full);
    }
  }
  return files;
}

function isTextFile(filePath) {
  const base = path.basename(filePath);
  if (EXACT_TEXT_FILES.has(base)) return true;
  return TEXT_EXTS.has(path.extname(base).toLowerCase());
}

const ALL_FILES = walkRepo(ROOT);
const ALL_TEXT_FILES = ALL_FILES.filter(isTextFile);

// Build legacy/forbidden token patterns without embedding literal strings in this file.
const STALE_ROLES = [
  new RegExp(`\\b${['the', 'Maintainer'].join(' ')}\\b`, 'i'),
  new RegExp(`\\b${['Content', 'Approver'].join(' ')}\\b`, 'i'),
  new RegExp(`\\b${['Release', 'Manager'].join(' ')}\\b`, 'i'),
];

const FORBIDDEN_INFRA = [
  { label: 'legacy denylist var', rx: new RegExp(`\\b${['PII', 'DENYLIST'].join('_')}\\b`) },
  { label: 'legacy guard var', rx: new RegExp(`\\b${['PII', 'GUARD', 'DENYLIST'].join('_')}\\b`) },
  { label: 'kit repo reference', rx: new RegExp(`\\b${['archimedes', 'lever'].join('_')}\\b`, 'i') },
];

const CLAUDE_ARTIFACT_RX = new RegExp(`${['claude', 'ai'].join('\\.')}\\/${['arti', 'fact'].join('')}`, 'i');
const LMS_URL_RX = new RegExp(`(${['black', 'board'].join('')}|\\.bb\\.)`, 'i');
const SOURCE_REPO_RX = new RegExp(`\\b${['icf', 'source'].join('-')}\\b`, 'i');
const EMAIL_RX = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

test('1. Administrator is the sole role name across docs, scripts, workflows, and hygiene test', () => {
  const targets = [
    'HANDOVER.md',
    'README.md',
    'tests/administrator-hygiene.test.mjs',
    ...ALL_FILES
      .map(f => path.relative(ROOT, f))
      .filter(rel => /^scripts\/[^/]+\.mjs$/.test(rel) || /^\.github\/workflows\/[^/]+\.ya?ml$/.test(rel)),
  ];

  assert.ok(targets.length >= 5, 'Expected docs, scripts, workflows, and hygiene test to exist');

  for (const rel of targets) {
    const text = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    for (const rx of STALE_ROLES) {
      assert.equal(rx.test(text), false, `${rel} must not contain stale role string matching ${rx}`);
    }
  }

  const handover = fs.readFileSync(path.join(ROOT, 'HANDOVER.md'), 'utf8');
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const workflow = fs.readFileSync(path.join(ROOT, '.github/workflows/build.yml'), 'utf8');
  assert.match(handover, /\bAdministrator\b/, 'HANDOVER.md must use Administrator role');
  assert.match(readme, /\bAdministrator\b/, 'README.md must use Administrator role');
  assert.match(workflow, /\bAdministrator\b/, '.github/workflows/build.yml must use Administrator role');
});

test('2. Zero non-noreply personal email addresses across the repository tree', () => {
  const violations = [];
  for (const file of ALL_TEXT_FILES) {
    const rel = path.relative(ROOT, file);
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(EMAIL_RX)) {
      const email = match[0].toLowerCase();
      if (!email.endsWith('@users.noreply.github.com')) {
        violations.push(`${rel}: ${match[0]}`);
      }
    }
  }
  assert.deepEqual(violations, [], `Found non-noreply email addresses:\n${violations.join('\n')}`);
});

test('3. Zero Claude artifact links anywhere in the repository', () => {
  const violations = [];
  for (const file of ALL_TEXT_FILES) {
    const rel = path.relative(ROOT, file);
    const text = fs.readFileSync(file, 'utf8');
    if (CLAUDE_ARTIFACT_RX.test(text)) {
      violations.push(rel);
    }
  }
  assert.deepEqual(violations, [], `Found Claude artifact links in: ${violations.join(', ')}`);
});

function textForHygieneScan(file, rel) {
  const raw = fs.readFileSync(file, 'utf8');
  if (rel === 'scripts/lint.mjs') {
    return raw.replace(/const FORBIDDEN_PATTERNS = \[[\s\S]*?\];/, '');
  }
  return raw;
}

test('4. Zero legacy denylist or kit-repo references anywhere in the repository', () => {
  const violations = [];
  for (const file of ALL_TEXT_FILES) {
    const rel = path.relative(ROOT, file);
    const text = textForHygieneScan(file, rel);
    for (const { label, rx } of FORBIDDEN_INFRA) {
      if (rx.test(text)) violations.push(`${rel} (${label})`);
    }
  }
  assert.deepEqual(violations, [], `Found forbidden infra references:\n${violations.join('\n')}`);
});

test('5. Zero raw PDF/7z files, zero LMS URLs, and zero archived-source path dependencies', () => {
  const forbiddenBinaries = ALL_FILES
    .map(f => path.relative(ROOT, f))
    .filter(rel => /\.(pdf|7z)$/i.test(rel));
  assert.deepEqual(forbiddenBinaries, [], `Found forbidden archive/PDF files: ${forbiddenBinaries.join(', ')}`);

  const scopedFiles = ALL_TEXT_FILES.filter(file => {
    const rel = path.relative(ROOT, file);
    return (
      rel.startsWith('scripts/')
      || rel.startsWith('tests/')
      || rel.startsWith('config/')
      || rel.startsWith('content/')
      || rel.startsWith('.github/')
      || (!rel.includes('/') && /\.(mjs|html|md)$/.test(rel))
    );
  });

  const violations = [];
  for (const file of scopedFiles) {
    const rel = path.relative(ROOT, file);
    const text = textForHygieneScan(file, rel);
    if (LMS_URL_RX.test(text)) violations.push(`${rel} (LMS URL reference)`);
    if (SOURCE_REPO_RX.test(text)) violations.push(`${rel} (archived source repo dependency)`);
  }
  assert.deepEqual(violations, [], `Found forbidden source/LMS references:\n${violations.join('\n')}`);
});

test('6. .assetsignore excludes all non-CDN source, tooling, doc, and CI paths', () => {
  const ignorePath = path.join(ROOT, '.assetsignore');
  assert.ok(fs.existsSync(ignorePath), '.assetsignore must exist');
  const lines = fs.readFileSync(ignorePath, 'utf8')
    .split(/\r?\n/)
    .map(s => s.trim())
    .filter(Boolean);

  const required = [
    'content/',
    'scripts/',
    'styles/',
    'tests/',
    'config/',
    '.github/',
    '*.md',
    'package.json',
  ];
  for (const entry of required) {
    assert.ok(lines.includes(entry), `.assetsignore must include "${entry}"`);
  }
});

test('7. package.json has zero dependencies, Node >=20 engine, and lint/build/test scripts', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.dependencies, undefined, 'package.json must not declare dependencies');
  assert.equal(pkg.devDependencies, undefined, 'package.json must not declare devDependencies');
  assert.deepEqual(pkg.engines, { node: '>=20' }, 'package.json must require Node >=20');
  assert.equal(typeof pkg.scripts?.lint, 'string', 'package.json must define lint script');
  assert.equal(typeof pkg.scripts?.build, 'string', 'package.json must define build script');
  assert.equal(typeof pkg.scripts?.test, 'string', 'package.json must define test script');
});

test('8. HANDOVER.md covers required config, switchboard, self-referential IDs, commands, and Cloudflare Pages', () => {
  const handover = fs.readFileSync(path.join(ROOT, 'HANDOVER.md'), 'utf8');
  const requiredTokens = [
    'config/site.json',
    'content/disabled.json',
    'B1-H-U5-Q047',
    'B4-U1-Q073',
    'B4-H-U1-Q032',
    'npm run lint',
    'npm run build',
    'npm test',
    'Cloudflare Pages',
  ];
  for (const token of requiredTokens) {
    assert.ok(handover.includes(token), `HANDOVER.md must document "${token}"`);
  }
});

test('9. README.md opens with the Purpose line and links to HANDOVER.md', () => {
  const readme = fs.readFileSync(path.join(ROOT, 'README.md'), 'utf8');
  const purpose = 'Source of the ICF Companion, a browser-local study game for new USAF IT personnel, published to the public Site rhope-ops/icf.';
  const nonEmptyLines = readme.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  assert.ok(
    nonEmptyLines[0] === purpose || nonEmptyLines[1] === purpose
      // The Ion layout (the Administrator, 2026-12-01): the card image, then the title, then the Purpose line.
      || (nonEmptyLines[0].startsWith('![') && nonEmptyLines[1].startsWith('# ') && nonEmptyLines[2] === purpose),
    'README.md must open with the exact Purpose line (after the card and the title in the Ion layout)',
  );
  assert.ok(readme.includes('HANDOVER.md'), 'README.md must link to HANDOVER.md');
});

test('10. functions/_middleware.js blocks non-dist source paths with 404 and passes served app paths through', async () => {
  const blockedPaths = [
    '/HANDOVER.md',
    '/handover.md',
    '/README.md',
    '/content',
    '/content/glossary.json',
    '/docs',
    '/docs/assets/icf-social-preview.png',
    '/config',
    '/config/site.json',
    '/scripts/build.mjs',
    '/styles/00-head.css',
    '/tests/sw.test.mjs',
    '/package.json',
    '/.assetsignore',
    '/.agents/notes.txt',
    '/.github/workflows/build.yml',
    '/functions/_middleware.js',
  ];

  for (const p of blockedPaths) {
    let nextCalled = false;
    const res = await onRequest({
      request: new Request(`https://icf-companion.pages.dev${p}`),
      next: async () => {
        nextCalled = true;
        return new Response('OK', { status: 200 });
      },
    });
    assert.equal(res.status, 404, `Expected 404 for blocked path ${p}, got ${res.status}`);
    assert.equal(nextCalled, false, `Expected context.next() NOT to be called for blocked path ${p}`);
  }

  const allowedPaths = [
    '/',
    '/index.html',
    '/styles.css',
    '/questions.json',
    '/questions-B1.json',
    '/glossary.json',
    '/sw.js',
  ];

  for (const p of allowedPaths) {
    let nextCalled = false;
    const sentinel = new Response(`served:${p}`, { status: 200 });
    const res = await onRequest({
      request: new Request(`https://icf-companion.pages.dev${p}`),
      next: async () => {
        nextCalled = true;
        return sentinel;
      },
    });
    assert.equal(nextCalled, true, `Expected context.next() to be called for served path ${p}`);
    assert.equal(res, sentinel, `Expected response passthrough for served path ${p}`);
  }
});
