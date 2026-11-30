// Offline copy worker (sw.js, 2.1.68): logic tests against a static host that ignores the ?v= query, as GitHub
// Pages does. Real-browser proof: node scripts/cache_walk.mjs (release check; needs Playwright).
// Inputs: site/dist/sw.js (run in a node:vm sandbox with a fake cache storage, fetch and host) and the app sources.
// Run: node --test site/tests/offline.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { appSource } from './fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile,readdir} from 'node:fs/promises';
import { SCOPE, build, device, dist, fullBuild, numbered, sameBuild, start, tag, text, visit, worker, asOlderWorkerLeft } from './offline-harness.mjs';
test('first visit stores the build; the next visit works with no network',async()=>{
  const a=build('A'),host={live:a,online:true},d=device(host);
  sameBuild(await visit(d),a);
  host.online=false;
  sameBuild(await visit(d),a);
  assert.equal(await text(await d.get('font.woff2')),a.files['font.woff2'],'an untagged file comes from the stored build');
});

test('update then refresh: the device gets the new build, complete, online and offline',async()=>{
  const a=build('A'),b=build('B'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.live=b;
  sameBuild(await visit(d),b);
  host.online=false;
  sameBuild(await visit(d),b);
});

test('a host that still serves an old file after an update: nothing wrong is stored, and the next refresh is whole',async()=>{
  const a=build('A'),b=build('B'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.live=b;host.stale={'app.mjs':a.files['app.mjs']}; // new page, old module: the failure of the retired worker
  const mixed=await visit(d);
  assert.equal(mixed.page,b.html);assert.equal(mixed.bodies['app.mjs'],a.files['app.mjs'],'shown once, as without a worker');
  const old=await d.get(`app.mjs?v=${b.list['app.mjs']}`);
  assert.equal(old.headers.get('cache-control'),'no-store','the browser does not keep the old body under the new hash');
  assert.equal(old.headers.get('content-type'),'text/plain','the old body keeps its other headers');
  assert.equal((await d.get(`styles.css?v=${b.list['styles.css']}`)).headers.get('cache-control'),null,'a right file keeps the host headers');
  const keys=[...d.stores.get('icf-assets-1').keys()];
  assert.ok(!keys.includes(`${SCOPE}app.mjs?v=${b.list['app.mjs']}`),'the old body is not stored under the new hash');
  host.online=false;
  assert.equal((await visit(d)).page,null,'no offline start from a build that is not whole');
  host.online=true;delete host.stale;
  sameBuild(await visit(d),b);
  host.online=false;
  sameBuild(await visit(d),b);
});

test('a stale file the worker passes on loses its old encoding and length, and an empty stale answer keeps no body',async()=>{
  const a=build('A'),b=build('B'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.live=b;host.stale={'app.mjs':a.files['app.mjs']};host.staleHeaders={'content-encoding':'gzip','content-length':'999','x-host':'kept'};
  const old=await d.get(`app.mjs?v=${b.list['app.mjs']}`);
  assert.equal(await old.text(),a.files['app.mjs']);
  assert.deepEqual([old.headers.get('content-encoding'),old.headers.get('content-length'),old.headers.get('x-host'),old.headers.get('cache-control')],[null,null,'kept','no-store']);
  for(const status of [204,205]){
    host.staleStatus=status;
    const empty=await d.get(`app.mjs?v=${b.list['app.mjs']}`);
    assert.ok(empty instanceof Response,`a ${status} answer reaches the page`);
    assert.deepEqual([empty.status,await empty.text(),empty.headers.get('cache-control')],[status,'','no-store']);
  }
});

test('never back to an older build: offline after a new page was seen but not fully stored gives no page',async()=>{
  const a=build('A'),b=build('B'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.live=b;host.stale={'questions.json':'{"build":"cut off"}'};
  assert.ok(await d.open() instanceof Response);
  host.online=false;
  const page=await d.open();
  assert.ok(!(page instanceof Response),'the stored build A is not served after build B was seen');
});

test('an open tab of the previous build keeps its files after an update; two builds back are removed',async()=>{
  const a=build('A'),b=build('B'),c=build('C'),host={live:a,online:true},d=device(host);
  await visit(d);host.live=b;await visit(d);
  host.online=false;
  assert.equal(await text(await d.get(`app.mjs?v=${a.list['app.mjs']}`)),a.files['app.mjs'],'previous build still stored');
  host.online=true;host.live=c;await visit(d);
  const keys=[...d.stores.get('icf-assets-1').keys()];
  assert.ok(!keys.includes(`${SCOPE}app.mjs?v=${a.list['app.mjs']}`),'build A removed');
  assert.ok(keys.includes(`${SCOPE}app.mjs?v=${b.list['app.mjs']}`)&&keys.includes(`${SCOPE}app.mjs?v=${c.list['app.mjs']}`));
  assert.equal(keys.filter(k=>k.includes('font.woff2')).length,1,'an unchanged file is stored once');
});

test('a server error gives way to a whole stored build; with no stored build the error shows',async()=>{
  const a=build('A'),host={live:a,online:true},d=device(host);
  host.pageStatus=503;
  assert.equal((await d.open()).status,503);
  delete host.pageStatus;await visit(d);
  host.pageStatus=503;
  sameBuild(await visit(d),a);
});

test('two builds loading at the same time: the record ends on the newer build and it is whole',async()=>{
  const a=build('A'),b=build('B'),c=build('C'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.live=b;const first=d.openStart();
  host.live=c;const second=d.openStart();
  assert.equal(await text(await first.reply),b.html);assert.equal(await text(await second.reply),c.html);
  await Promise.all([first.done(),second.done()]);
  host.online=false;
  sameBuild(await visit(d),c);
});

test('two pages whose hashes finish in reverse order: the record still ends on the page that arrived last',async()=>{
  const a=build('A'),b=build('B'),c=build('C'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.holdHash='B';
  host.live=b;const first=d.openStart();
  await new Promise(resolve=>setTimeout(resolve,0)); // page B reaches the worker first
  host.live=c;const second=d.openStart();
  assert.equal(await text(await second.reply),c.html);await second.done();
  host.letHash();
  assert.equal(await text(await first.reply),b.html);await first.done();
  host.online=false;
  sameBuild(await visit(d),c);
});

test('a page whose hash is still running when the record is removed does not write it back',async()=>{
  const a=build('A'),b=build('B'),c=build('C'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.holdHash='B';
  host.live=b;const first=d.openStart();
  await new Promise(resolve=>setTimeout(resolve,0)); // page B reaches the worker; its hash waits
  host.online=false;await d.message({type:'stage',files:c.list}); // a tab runs C: the record goes, the host is out of reach
  host.online=true;host.letHash(); // B's files could now be stored whole
  assert.equal(await text(await first.reply),b.html);await first.done();
  host.online=false;
  assert.equal((await visit(d)).page,null); // no offline start of B after C ran
});

test('a stored file that went missing is restored on the next visit; until then there is no offline start',async()=>{
  const a=build('A'),host={live:a,online:true},d=device(host),font=`${SCOPE}font.woff2?v=${a.list['font.woff2']}`;
  await visit(d);
  d.stores.get('icf-assets-1').delete(font);
  await d.message({type:'fill'});
  assert.ok(d.stores.get('icf-assets-1').has(font),'restored when the page asks again');
  d.stores.get('icf-assets-1').delete(font);host.stale={'font.woff2':'wrong bytes'};
  await d.open();
  host.online=false;
  assert.ok(!((await d.open()) instanceof Response),'a build with a missing file is not started offline');
});

test('the worker stops and starts again: the copy and its record are still used',async()=>{
  const a=build('A'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.online=false;
  const again=device(host,d.stores);
  sameBuild(await visit(again),a);
  assert.deepEqual([...d.stores.get('icf-release-1').keys()],[`${SCOPE}release`],'one record holds the page and its file list');
});

test('storage failure never fails a request: page and files come from the network',async()=>{
  const a=build('A'),host={live:a,online:true,brokenStorage:true},d=device(host);
  sameBuild(await visit(d),a);
  assert.equal(await text(await d.get('font.woff2')),a.files['font.woff2']);
});

test('an open tab that asks for repair never makes the worker learn a new build: the stored build still starts offline',async()=>{
  const a=build('A'),b=build('B'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.live=b;
  await d.message({type:'fill'});
  assert.equal(d.requests.filter(url=>url===SCOPE).length,1,'no page request for a repair');
  host.online=false;
  sameBuild(await visit(d),a);
});

test('a tab that loaded a newer build past the worker: no older build starts offline afterwards',async()=>{
  const a=build('A'),b=build('B'),c=build('C'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.live=b;host.stale={'questions.json':'{"build":"cut off"}'};
  await d.message({type:'stage',files:b.list}); // the tab runs B; B cannot be stored whole
  host.online=false;
  assert.ok(!((await d.open()) instanceof Response),'A is not started after B ran');
  host.online=true;delete host.stale;host.live=a;await visit(d);
  host.live=c;
  await d.message({type:'stage',files:b.list}); // the tab runs B, the host already has C: the worker cannot describe B
  host.online=false;
  assert.ok(!((await d.open()) instanceof Response),'the record is removed');
});

test('two updates that both stay unfinished: no older build starts offline',async()=>{
  const a=build('A'),b=build('B'),c=build('C'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.live=b;host.stale={'questions.json':'{"build":"cut off"}'};
  assert.equal(await text(await d.open()),b.html);
  host.live=c;
  await d.message({type:'fill'});
  host.online=false;
  assert.ok(!((await d.open()) instanceof Response));
});

test('the record cannot be written: the tab still gets the new page, and no older build starts offline afterwards',async()=>{
  const a=build('A'),b=build('B'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.live=b;host.failRecord=true;
  assert.equal(await text(await d.open()),b.html);
  host.online=false;host.failRecord=false;
  assert.ok(!((await d.open()) instanceof Response));
});

test('a background download that never answers does not touch the page: each page request is its own',async()=>{
  const a=build('A'),host={live:a,online:true,stall:'app.mjs'},d=device(host),url=`app.mjs?v=${a.list['app.mjs']}`;
  d.messageStart({type:'stage',files:a.list}); // the background store asks for app.mjs first, and that request hangs
  await new Promise(resolve=>setTimeout(resolve,50));
  assert.equal(host.stall,null,'the background request is the one that hangs');
  const before=d.requests.length,first=d.getStart(url);
  assert.equal(await text(await first.reply),a.files['app.mjs']);
  assert.equal(d.requests.length,before+1,'the page request is its own network request, not the hung one');
  await first.done(); // the worker checked the bytes before it answered, and now stores them
  assert.equal(await text(await d.getStart(url).reply),a.files['app.mjs']);
  assert.equal(d.requests.length,before+1,'the next page request gets the stored copy, not the hung request');
  d.stores.get('icf-assets-1').delete(`${SCOPE}${url}`); // two page requests at the same time, before either is stored
  const [one,two]=[d.getStart(url),d.getStart(url)];
  assert.deepEqual([await text(await one.reply),await text(await two.reply)],[a.files['app.mjs'],a.files['app.mjs']]);
  assert.equal(d.requests.length,before+3,'each of the two page requests is its own network request');
});

test('storage that never answers: the page is not held, and after that the worker leaves every request to the network',async()=>{
  const a=build('A'),host={live:a,online:true,hangStorage:true,noWait:true},d=device(host);
  assert.equal(await text(await d.openStart().reply),a.html);
  assert.equal(d.getStart(`app.mjs?v=${a.list['app.mjs']}`).reply,undefined);
  assert.equal(await text(await d.openStart().reply),a.html,'a later page load is a plain network request');
});

test('a newer page that the worker cannot record (unknown file list form) removes the record: the old build does not start',async()=>{
  const a=build('A'),b=build('B'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.live={...b,html:b.html.replace('"app.mjs"','"img/app.mjs"')};
  assert.ok(await d.open() instanceof Response);
  host.online=false;
  assert.ok(!((await d.open()) instanceof Response));
});

test('a page with no file list at all (a network sign-in page) leaves the stored build usable',async()=>{
  const a=build('A'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.live={...a,html:'<!doctype html><title>Sign in to this network</title>'};
  assert.ok(await d.open() instanceof Response);
  host.online=false;
  sameBuild(await visit(d),a);
});

test('storage stops answering during a file lookup: a later page load removes the record, so no old build is left behind',async()=>{
  const a=build('A'),b=build('B'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.hangStorage=true;host.noWait=true;
  await d.getStart(`app.mjs?v=${a.list['app.mjs']}`).reply; // the lookup does not answer
  host.hangStorage=false;host.noWait=false;host.live=b;
  const loaded=d.openStart();
  assert.equal(await text(await loaded.reply),b.html,'the page comes from the network, unrecorded');
  await loaded.done();
  host.online=false;
  const again=device(host,d.stores); // worker restart
  assert.ok(!((await again.open()) instanceof Response),'A does not start after B ran unrecorded');
});

test('a tab reports a build the record does not name and the host cannot be asked: the record goes',async()=>{
  const a=build('A'),b=build('B'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.online=false;
  await d.message({type:'stage',files:b.list});
  assert.ok(!((await d.open()) instanceof Response));
});

test('one slow storage answer while offline does not destroy the copy',async()=>{
  const a=build('A'),host={live:a,online:true},d=device(host);
  await visit(d);
  host.online=false;host.hangStorage=true;host.noWait=true;
  await d.openStart().reply; // the record read does not answer; this start fails
  host.hangStorage=false;host.noWait=false;
  sameBuild(await visit(device(host,d.stores)),a); // after a worker restart the copy starts
});

test('another copy of the app on the same origin keeps its stored files and record',async()=>{
  const a=build('A'),b=build('B'),host={live:a,online:true},d=device(host);
  const other='https://study.test/icf-beta/app.mjs?v=000000000000';
  await d.caches.open('icf-assets-1').then(c=>c.put(other,new Response('beta')));
  await d.caches.open('icf-release-1').then(c=>c.put('https://study.test/icf-beta/release',new Response('{}')));
  await visit(d);host.live=b;await visit(d);
  host.failRecord=true;host.live=build('C');await d.open(); // forces a record removal
  assert.ok(d.stores.get('icf-assets-1').has(other));
  assert.ok(d.stores.get('icf-release-1').has('https://study.test/icf-beta/release'));
});

test('a page with an empty file list is never recorded as a build',async()=>{
  const a=build('A'),host={live:{...a,html:a.html.replace(/id="release-files">.*?</s,'id="release-files">{}<')},online:true},d=device(host);
  assert.ok(await d.open() instanceof Response);
  host.online=false;
  assert.ok(!((await d.open()) instanceof Response));
});

test('first visit without control: the page names its build, and the worker stores it',async()=>{
  const a=build('A'),host={live:a,online:true},d=device(host);
  await d.message({type:'stage',files:a.list});
  host.online=false;
  sameBuild(await visit(d),a);
  await d.message({type:'other'});await d.message({type:'stage'});await d.message({type:'stage',files:{}});
  sameBuild(await visit(d),a);
});

test('the worker leaves alone: other paths, the recovery page, itself, other methods, odd tags',async()=>{
  const d=device({live:build('A'),online:true});
  for(const [path,mode] of [['refresh.html','navigate'],['refresh.html','cors'],['sw.js','cors'],['sub/app.mjs','cors'],['app.mjs?v=not-a-hash','cors']])
    assert.equal(await d.get(path,mode),undefined,path);
  assert.equal(d.requests.length,0);
  const before=d.requests.length;
  await d.get('unlisted.txt');assert.equal(d.requests.length,before+1,'a file outside the build goes to the network');
});

test('activation removes only this app\'s older caches',async()=>{
  const d=device({live:build('A'),online:true});
  for(const name of ['icf-old','icf-assets-1','icf-release-1','other-app'])await d.caches.open(name);
  await d.activate();
  assert.deepEqual([...d.stores.keys()].sort(),['icf-assets-1','icf-release-1','other-app']);
});

test('the shipped page lists every stored file with its current hash; the app uses the list and the worker',async()=>{
  const html=await readFile(new URL('index.html',dist),'utf8'),app=appSource();
  const list=JSON.parse(html.match(/<script type="application\/json" id="release-files">(.*?)<\/script>/s)[1]);
  const { BASE_ALLOWED } = await import('../scripts/build.mjs');
  const expected=(await readdir(dist)).filter(n=>(BASE_ALLOWED.has(n)||/^(?:questions|scholar)-B[1-9]\d*\.json$/.test(n))&&!['index.html','sw.js','refresh.html','_headers'].includes(n)).sort();
  assert.deepEqual(Object.keys(list),expected);
  for(const name of expected)assert.equal(list[name],tag(await readFile(new URL(name,dist))),`${name}: run npm run build`);
  assert.ok(html.indexOf('id="release-files"')<html.indexOf('type="importmap"'));
  assert.match(app,/navigator\.serviceWorker\.register\('\.\/sw\.js',\{updateViaCache:'none'\}\)/);
  assert.match(app,/if\(fresh\)tell\(\{type:'stage',files:releaseFiles,build:Number\(document\.querySelector\('meta\[name="icf-build"\]'\)\?\.content\)\|\|0\}\)/);assert.match(app,/window\.addEventListener\('online',[\s\S]*?tell\(\{type:'fill'\}\)/);
  assert.match(app,/bank=validateBank\(withFeatures\(await fetchJson\('\.\/questions\.json'\)\)\)/);
  assert.match(app,/const tag=releaseFiles\[path\.replace\(\/\^\\.\?\\\/\/,''\)\],response=await fetch\(tag\?`\$\{path\}\?v=\$\{tag\}`:path,\{cache:tag\?'default':'no-store'\}\)/);
  assert.doesNotMatch(worker,/localStorage|sessionStorage|indexedDB/,'the worker never touches saved progress');
});

test('recovery page removes the worker and this app\'s caches, and keeps saved progress',async()=>{
  const html=await readFile(new URL('refresh.html',dist),'utf8');
  assert.doesNotMatch(html,/localStorage\.(clear|removeItem)|sessionStorage\.(clear|removeItem)/);
  assert.match(html,/registration.scope===scope/);assert.match(html,/name.startsWith\('icf-'\)/);
  assert.match(html,/cache:'no-store'/);assert.match(html,/location.replace/);
});

test('sw.js has zero migrations.json or cards.json references; lazy block questions and glossary cache on demand',async()=>{
  assert.doesNotMatch(worker,/migrations\.json|cards\.json/,'sw.js never references retired migrations.json or cards.json');
  const a=fullBuild('A',1),host={live:a,online:true},d=device(host);
  assert.equal(await start(d),a.html);
  assert.ok(!d.requests.some(url=>/questions-B|scholar-B|glossary\.json|source-links\.json/.test(url)),'no request for optional data at initial start');
  host.online=false;
  assert.equal(await start(d),a.html,'the build is whole without optional files: offline start works');
  assert.match(await text(await d.get(`questions-B1.json?v=${a.list['questions-B1.json']}`)),/^error: /,'block questions not stored yet');
  assert.match(await text(await d.get(`glossary.json?v=${a.list['glossary.json']}`)),/^error: /,'glossary not stored yet');
  host.online=true;
  assert.equal(await text(await d.get(`questions-B1.json?v=${a.list['questions-B1.json']}`)),a.files['questions-B1.json']);
  assert.equal(await text(await d.get(`glossary.json?v=${a.list['glossary.json']}`)),a.files['glossary.json']);
  host.online=false;
  assert.equal(await text(await d.get(`questions-B1.json?v=${a.list['questions-B1.json']}`)),a.files['questions-B1.json'],'block questions stored on demand');
  assert.equal(await text(await d.get(`glossary.json?v=${a.list['glossary.json']}`)),a.files['glossary.json'],'glossary stored on demand');
});

test('a new worker waits: no skipWaiting on install, only when a starting page sends activate',async()=>{
  const host={live:build('A'),online:true},d=device(host);
  assert.equal(d.listens('install'),false);
  await d.message({type:'fill'});
  assert.equal(host.skipped,undefined);
  await d.message({type:'activate'});
  assert.equal(host.skipped,1);
  assert.match(await appSource(),/postMessage\(\{type:'activate'\}\)/,'the app sends activate at a page start');
});
/**
 * Run refresh.html's inline script in a sandbox with a fake browser environment and return observed side effects.
 * @param {function} fetchFn fake fetch implementation.
 * @returns {Promise<object>} observed status, retry visibility, unregistered scopes, deleted caches, replaced URL and event order.
 */
async function runRefreshSandbox(fetchFn){
  const html=await readFile(new URL('refresh.html',dist),'utf8'),script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const status={textContent:'Refreshing…'},retry={hidden:true},order=[],unregistered=[],deleted=[],replaced=[];
  const regs=[{scope:SCOPE,unregister:async()=>{order.push('unregister');unregistered.push(SCOPE);}},{scope:'https://study.test/other/',unregister:async()=>{unregistered.push('other');}}];
  const caches={keys:async()=>['icf-assets-1','icf-release-1','other-app'],delete:async n=>{order.push(`delete:${n}`);deleted.push(n);}};
  // Record probe order before delegating to the test fetch stub.
  const fetch=async(url,opts)=>{order.push('fetch');return fetchFn(url,opts);};
  const ctx={document:{getElementById:id=>id==='status'?status:retry},location:{href:`${SCOPE}refresh.html`,replace:u=>{order.push('replace');replaced.push(u);}},
    navigator:{serviceWorker:{getRegistrations:async()=>regs}},caches,fetch,URL,Date,Promise,Error};
  ctx.window=ctx;
  vm.runInNewContext(script,ctx);
  await new Promise(resolve=>setTimeout(resolve,20));
  return {status,retry,order,unregistered,deleted,replaced};
}
test('refresh.html probes online before touching SW or caches: offline and 503 keep the copy intact',async()=>{
  const offline=await runRefreshSandbox(async()=>{throw new TypeError('offline');});
  assert.deepEqual([offline.unregistered,offline.deleted,offline.replaced],[[],[],[]]);
  assert.equal(offline.retry.hidden,false);assert.match(offline.status.textContent,/offline copy is still saved/i);
  const err503=await runRefreshSandbox(async()=>({ok:false,status:503}));
  assert.deepEqual([err503.unregistered,err503.deleted,err503.replaced],[[],[],[]]);assert.equal(err503.retry.hidden,false);
  let seenUrl,seenOpts;
  const ok=await runRefreshSandbox(async(url,opts)=>{seenUrl=String(url);seenOpts={...opts};return {ok:true,status:200};});
  assert.match(seenUrl,/\/icf\/index\.html\?refresh=\d+$/);assert.deepEqual(seenOpts,{cache:'no-store'});
  assert.equal(ok.order[0],'fetch','probe runs before unregister or cache delete');
  assert.deepEqual(ok.unregistered,[SCOPE]);assert.deepEqual(ok.deleted,['icf-assets-1','icf-release-1']);
  assert.equal(ok.replaced.length,1);assert.match(ok.replaced[0],/\/icf\/\?refresh=\d+$/);
});
test('Core vs Optional precaching: Core completes offline start immediately; Optional caches on demand',async()=>{
  const a=fullBuild('A',1),host={live:a,online:true},d=device(host),opt=['questions-B1.json','scholar-B1.json','glossary.json','source-links.json'];
  assert.equal(await text(await d.open()),a.html);
  assert.ok(!d.requests.some(u=>/questions-B|scholar-B|glossary\.json|source-links\.json/.test(u)),'initial fill skips Optional files');
  host.online=false;assert.equal(await text(await d.open()),a.html,'offline navigation works once Core is stored');
  assert.equal(await text(await d.get(`questions.json?v=${a.list['questions.json']}`)),a.files['questions.json']);
  for(const n of opt)assert.match(await text(await d.get(`${n}?v=${a.list[n]}`)),/^error: /,`${n} not cached yet`);
  host.online=true;for(const n of opt)assert.equal(await text(await d.get(`${n}?v=${a.list[n]}`)),a.files[n]);
  host.online=false;for(const n of opt)assert.equal(await text(await d.get(`${n}?v=${a.list[n]}`)),a.files[n],`${n} cached on demand`);
});
test('fill() uses a bounded 6-worker concurrency pool',async()=>{
  const a=build('A');
  for(let i=1;i<=10;i++){const name=`mod-${i}.mjs`,body=`export const n=${i};`;a.files[name]=body;a.list[name]=tag(body);}
  a.html=`<!doctype html><title>A</title>\n<script type="application/json" id="release-files">${JSON.stringify(a.list)}</script>\n`;
  let inFlight=0,maxInFlight=0;
  const host={live:a,online:true,onFetch:async name=>{if(!name)return;inFlight++;maxInFlight=Math.max(maxInFlight,inFlight);await new Promise(r=>setTimeout(r,15));inFlight--;}};
  await device(host).open();
  assert.equal(maxInFlight,6,'concurrency pool runs up to 6 fetches in parallel');
});
test('STORAGE_MS is 3500 and a storage timeout enters a 60 s cooldown that recovers on the same worker',async()=>{
  assert.match(worker,/STORAGE_MS\s*=\s*3500/);assert.match(worker,/DEAD_COOLDOWN_MS\s*=\s*60_000/);
  const a=build('A'),host={live:a,online:true,clock:100_000},d=device(host);await visit(d);
  host.hangStorage=true;host.noWait=true;await d.getStart(`app.mjs?v=${a.list['app.mjs']}`).reply; // cooldown until 160_000
  host.hangStorage=false;host.noWait=false;host.clock=159_999;
  assert.equal(d.getStart(`app.mjs?v=${a.list['app.mjs']}`).reply,undefined,'still in cooldown before 60 s');
  host.clock=160_001;host.online=false;sameBuild(await visit(d),a); // same worker recovers after 60 s cooldown
});
test('offline-status queries (ports & source), broadcasts, fill-all, and safe reply when empty or in cooldown',async()=>{
  const a=fullBuild('A',1),host={live:a,online:true,clock:10_000},d=device(host),empty={type:'offline-status',coreReady:false,fullReady:false,stored:0,total:0};
  const viaPort=[],viaSource=[],emptyFill=[],fillReply=[],deadReply=[],deadFill=[];
  await d.message({type:'fill-all'},{ports:[{postMessage:m=>emptyFill.push({...m})}]});
  assert.deepEqual(emptyFill,[empty]);assert.deepEqual(d.broadcasts.at(-1),empty,'fill-all broadcasts when record is null');
  await d.open();
  const expectedCore={type:'offline-status',coreReady:true,fullReady:false,stored:4,total:10};
  assert.deepEqual(d.broadcasts.at(-1),expectedCore,'broadcasts Core ready status');
  await d.message({type:'offline-status'},{ports:[{postMessage:m=>viaPort.push({...m})}]});
  await d.message({type:'offline-status'},{source:{postMessage:m=>viaSource.push({...m})}});
  assert.deepEqual(viaPort,[expectedCore]);assert.deepEqual(viaSource,[expectedCore]);
  await d.message({type:'fill-all'},{ports:[{postMessage:m=>fillReply.push({...m})}]});
  const expectedFull={type:'offline-status',coreReady:true,fullReady:true,stored:10,total:10};
  assert.deepEqual(fillReply,[expectedFull]);assert.deepEqual(d.broadcasts.at(-1),expectedFull);
  host.online=false;for(const n of ['questions-B1.json','scholar-B1.json','glossary.json','source-links.json'])assert.equal(await text(await d.get(`${n}?v=${a.list[n]}`)),a.files[n]);
  host.hangStorage=true;host.noWait=true;await d.openStart().reply; // enter cooldown
  const beforeDead=d.broadcasts.length;
  await d.message({type:'offline-status'},{ports:[{postMessage:m=>deadReply.push({...m})}]});
  await d.message({type:'fill-all'},{ports:[{postMessage:m=>deadFill.push({...m})}]});
  assert.deepEqual([deadReply,deadFill,d.broadcasts.length,d.broadcasts.at(-1)],[[empty],[empty],beforeDead+1,empty]);
});
