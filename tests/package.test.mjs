// Tests for the packaged site in site/dist: only the approved files, a derived bank, preloads, asset hashes and the
// import map. Reads the files in site/dist and the approval counts.
// Run: node --test site/tests/package.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir,readFile } from 'node:fs/promises';
import { validateBank } from '../storage.mjs';
import { loadBank } from './fixtures.mjs';
import {STANDARD,HARD,EXAM,SERVED} from './expected-counts.mjs'; // derived from the approval files (system audit 2026-11-09)
const root=new URL('../',import.meta.url);
const siteCfg=JSON.parse(await readFile(new URL('../config/site.json',import.meta.url),'utf8'));
const publicSiteUrl=`https://${siteCfg.siteHost}`;
test('packaged site contains only exact shell modules and approved derived bank',async()=>{
 const nonCdn=new Set(['.assetsignore','.git','.github','.nojekyll','HANDOVER.md','README.md','config','content','docs','functions','package.json','scripts','styles','tests']);
 assert.deepEqual((await readdir(root)).filter(n=>!nonCdn.has(n)).sort(),['_headers','_routes.json','analytics.mjs','app-state.mjs','app.mjs','cards-ui.mjs','data-load.mjs','diagnostics.mjs','drill-ui.mjs','engine.mjs','exam-draw.mjs','exam-ui.mjs','exam.mjs','faststart.mjs','features.mjs','flags.mjs','flashcards-sets.mjs','flashcards.mjs','font-body-400.woff2','font-body-500.woff2','font-body-600.woff2','font-body-700.woff2','font-body-italic-400.woff2','font-display-500.woff2','font-display-600.woff2','font-display-700.woff2','font-display-italic-500.woff2','glossary-ui.mjs','glossary.json','glossary.mjs','index.html','learning.mjs','nav.mjs','pagecount.mjs','pictures-svg.mjs','pictures.mjs','presentation.mjs','questions-B1.json','questions-B2.json','questions-B3.json','questions-B4.json','questions-B5.json','questions.json','reader.mjs','readiness.mjs','refresh.html','scholar-B1.json','scholar-B2.json','scholar-B3.json','scholar-B4.json','scholar-B5.json','scholar-data.mjs','scholar-ui.mjs','scholar.json','scholar.mjs','screens-exam.mjs','screens-glossary.mjs','screens-scholar.mjs','screens-setup.mjs','screens.mjs','session.mjs','settings.mjs','setup-ui.mjs','source-links.json','sources.mjs','srs.mjs','storage.mjs','study-ui.mjs','styles.css','sw.js','usaf-comm-badge.webp']);
 // The glossary is a derived asset too: it carries course excerpts with document labels and pages, never paths, hashes or URLs.
 for(const name of ['scholar.json','scholar-B1.json','scholar-B2.json','scholar-B3.json','scholar-B4.json','scholar-B5.json'])assert.doesNotMatch(await readFile(new URL(name,root),'utf8'),/data\/sources|data\/coverage|data\/scholar|\.pdf"|"raw_path"|https?:\/\//);
 assert.doesNotMatch(await readFile(new URL('glossary.json',root),'utf8'),/data\/sources|data\/coverage|\.pdf"|"sha256"|"raw_path"|"evidence_ids"|https?:\/\//);
 const bank=loadBank();
 assert.equal(bank.schema,2);
 assert.equal(bank.questions.length,SERVED);assert.equal(new Set(bank.questions.map(q=>q.id)).size,SERVED);
 assert.equal(bank.questions.filter(q=>q.studyMode==='Hard').length,HARD);
 assert.equal(bank.questions.filter(q=>!q.studyMode).length,STANDARD);
 assert.deepEqual(bank.hardMode,{status:'approved',questionCount:HARD});
 const exam=bank.questions.filter(q=>q.studyMode==='Exam');
 assert.equal(exam.length,EXAM);assert.ok(exam.every(q=>q.difficulty==='Exam'&&/^B[12345]-X-U\d{1,2}-Q\d{3}$/.test(q.id)&&q.reviewCue===undefined));
 assert.deepEqual(Object.keys(bank.examForms),['1','2','3','4','5']);assert.deepEqual(bank.examForms['1'].order,['A','B']);assert.deepEqual(bank.examForms['2'].order,['A','B']);assert.deepEqual(bank.examForms['3'].order,['A','B']);assert.deepEqual(bank.examForms['4'].order,['A','B']);assert.deepEqual(bank.examForms['5'].order,['A','B']);
 assert.ok(bank.questions.every(q=>q.sourceGroup==='slides'));
 for(const q of bank.questions){assert.equal('evidence' in q,false);assert.equal('evidence_ids' in q.answers[0],false);assert.equal(q.testing.status,'pending_player_testing');}
 for(const name of ['questions.json','questions-B1.json','questions-B2.json','questions-B3.json','questions-B4.json','questions-B5.json']){
  const text=(await readFile(new URL(name,root),'utf8')).replaceAll(publicSiteUrl,'');
  assert.doesNotMatch(text,/"excerpt"|"evidence_ids"|"evidence_refs"|"previous_content"|data\/sources\/raw|https:\/\//,name);
 }
});
// The static graph: every import ... from and export ... from (a re-export loads its module too, as screens.mjs does).
test('index preloads exactly the static module graph and the badge mask stays within budget',async()=>{
 const imports=new Set(['app.mjs']),queue=['app.mjs'];
 while(queue.length){const src=await readFile(new URL(queue.pop(),root),'utf8');for(const [,dep] of src.matchAll(/^(?:import|export)[^;]*?from\s*'\.\/([\w-]+\.mjs)'/gm))if(!imports.has(dep)){imports.add(dep);queue.push(dep);}}
 const html=await readFile(new URL('index.html',root),'utf8');
 const preloads=[...html.matchAll(/<link rel="modulepreload" href="\.\/([\w-]+\.mjs)\?v=[0-9a-f]{12}">/g)].map(m=>m[1]);
 assert.deepEqual([...preloads].sort(),[...imports].sort());
 const {size}=await import('node:fs/promises').then(fs=>fs.stat(new URL('usaf-comm-badge.webp',root)));
 assert.ok(size<=100_000,`badge mask is ${size} bytes`);
});

// A refresh must load the current build even where the host or a browser ignores no-store (desktop kept
// Site 38 after the 1.0.0 release): every script, stylesheet and module import URL carries its content hash.
test('index asset URLs and the import map carry each file\'s current content hash',async()=>{
 const {createHash}=await import('node:crypto');
 // The first 12 hex characters of the SHA-256 of a file of site/dist.
 const tag=async name=>createHash('sha256').update(await readFile(new URL(name,root))).digest('hex').slice(0,12);
 const html=await readFile(new URL('index.html',root),'utf8');
 const refs=[...html.matchAll(/(?:href|src)="\.\/([\w-]+\.(?:mjs|css))(?:\?v=([0-9a-f]+))?"/g)];
 assert.ok(refs.length>=11);
 for(const [,name,v] of refs)assert.equal(v,await tag(name),`${name}: run bash scripts/refresh_site.sh`);
 const map=JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/)[1]).imports;
 const modules=(await readdir(root)).filter(n=>n.endsWith('.mjs')).sort();
 assert.deepEqual(Object.keys(map).sort(),modules.map(n=>`./${n}`));
 for(const n of modules)assert.equal(map[`./${n}`],`./${n}?v=${await tag(n)}`);
 assert.ok(html.indexOf('type="importmap"')<html.indexOf('rel="modulepreload"'),'import map precedes module loading');
});

// 2.14.5: a browser that does not apply the import map (Firefox on Android) loaded app.mjs twice, once as the page's
// src="./app.mjs?v=" and once as './app.mjs' from the other modules, so each one-time listener ran twice (a drop-down
// opened and closed on one tap). Each entry module loads through an inline import, the same specifier as every other import.
test('entry modules load through the import map, never by a module src URL',async()=>{
 const html=await readFile(new URL('index.html',root),'utf8');
 assert.doesNotMatch(html,/<script type="module" src=/);
 for(const entry of ['app','pagecount'])assert.ok(html.includes(`<script type="module">import './${entry}.mjs';</script>`),entry);
 assert.ok(html.indexOf('type="importmap"')<html.indexOf("import './app.mjs'"),'import map precedes the entry import');
});

// Delivery headers: security headers on /* plus Cache-Control rules per path. A year-long immutable cache is safe only for
// files that are always requested with their content hash: every .mjs, .css and .json file must be tagged in the page
// (script and link tags, the import map) or in the release list that data-load.fetchJson reads.
test('_headers sets security headers and Cache-Control, and every immutable file is always requested with its hash',async()=>{
 const lines=(await readFile(new URL('_headers',root),'utf8')).trim().split('\n');
 const blocks=[];
 for(const line of lines){
  if(!line.startsWith('  '))blocks.push({path:line,headers:[]});
  else blocks.at(-1).headers.push(line.slice(2));
 }
 assert.equal(blocks[0].path,'/*');
 const secMap=Object.fromEntries(blocks[0].headers.map(h=>{const idx=h.indexOf(': ');return [h.slice(0,idx),h.slice(idx+2)];}));
 assert.equal(secMap['X-Content-Type-Options'],'nosniff');
 assert.equal(secMap['Referrer-Policy'],'no-referrer');
 assert.match(secMap['Content-Security-Policy'],/frame-ancestors 'none'/);
 assert.match(secMap['Content-Security-Policy'],/https:\/\/static\.cloudflareinsights\.com/);
 assert.match(secMap['Permissions-Policy'],/camera=\(\)/);
 const pairs=[];
 for(const b of blocks.slice(1)){
  assert.equal(b.headers.length,1,b.path);
  assert.match(b.headers[0],/^Cache-Control: /,b.headers[0]);
  pairs.push([b.path,b.headers[0].slice(15)]);
 }
 const fresh='no-cache, must-revalidate',year='public, max-age=31536000, immutable';
 assert.deepEqual(pairs,[['/',fresh],['/index.html',fresh],['/refresh.html',fresh],['/refresh',fresh],['/sw.js',fresh],['/*.mjs',year],['/*.css',year],['/*.json',year]]);
 const html=await readFile(new URL('index.html',root),'utf8');
 const listed=JSON.parse(html.match(/<script type="application\/json" id="release-files">(.*?)<\/script>/)[1]);
 const imports=JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/)[1]).imports;
 for(const name of await readdir(root)){
  if(!/\.(mjs|css|json)$/.test(name)||name==='package.json'||name==='_routes.json')continue;
  assert.ok(name in listed,`${name} is not in the release list`);
  if(name.endsWith('.mjs'))assert.equal(imports[`./${name}`],`./${name}?v=${listed[name]}`);
 }
 // No page names a script or stylesheet without its hash.
 for(const page of ['index.html','refresh.html']){
  const text=await readFile(new URL(page,root),'utf8');
  assert.deepEqual([...text.matchAll(/(?:href|src)="\.\/[\w-]+\.(?:mjs|css|json)"/g)].map(m=>m[0]),[],page);
 }
});

test('config/site.json fields match diagnostics.mjs, pagecount.mjs, and served self-referential question IDs',async()=>{
 const {APP_VERSION}=await import('../diagnostics.mjs');
 const {PAGECOUNT_CONFIG}=await import('../pagecount.mjs');
 assert.equal(siteCfg.version,APP_VERSION,'config/site.json version matches diagnostics.mjs APP_VERSION');
 assert.equal(siteCfg.siteUrl,`https://${siteCfg.siteHost}${siteCfg.sitePath}`);
 assert.equal(siteCfg.siteHost,PAGECOUNT_CONFIG.siteHost);
 assert.equal(siteCfg.sitePath,PAGECOUNT_CONFIG.sitePath);
 assert.equal(siteCfg.beaconToken,PAGECOUNT_CONFIG.beaconToken);
 assert.equal(siteCfg.siteRepo,'rhope-ops/icf');
 assert.deepEqual(siteCfg.selfReferentialIds,['B1-H-U5-Q047','B4-U1-Q073','B4-H-U1-Q032']);
 const byId=new Map(loadBank().questions.map(q=>[q.id,q]));
 for(const id of siteCfg.selfReferentialIds){
  const q=byId.get(id);
  assert.ok(q,`self-referential question ${id} exists in served bank`);
  assert.ok(JSON.stringify(q).includes(siteCfg.siteHost),`${id} references ${siteCfg.siteHost}`);
 }
});
