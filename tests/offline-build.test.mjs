// Offline worker build numbers (sw.js rule 3) and damaged records: logic tests with the shared offline harness.
// Inputs: site/dist/sw.js (through site/tests/offline-harness.mjs). Outputs: test results.
// Run: node --test site/tests/offline-build.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { appSource } from './fixtures.mjs';
import { SCOPE, build, device, dist, numbered, sameBuild, start, tag, text, visit, worker, asOlderWorkerLeft } from './offline-harness.mjs';
test('rollback recovery: a lower icf-build with a valid new manifest id replaces the record and works offline',async()=>{
  const newer=numbered('B',2015001),rollback=numbered('A',2015000),host={live:newer,online:true},d=device(host);
  assert.equal(await start(d),newer.html);
  host.live=rollback; // server rolls back to a lower icf-build with a valid different manifest hash
  assert.equal(await start(d),rollback.html,'the rollback page is served and recorded');
  host.online=false;
  assert.equal(await start(d),rollback.html,'offline start runs the rolled-back release in the same worker');
  assert.equal(await text(await device(host,d.stores).open()),rollback.html,'offline start survives worker restart');
});

test('rollback recovery: after a record removal, a valid lower icf-build recovers offline caching',async()=>{
  const newer=numbered('B',2015001),rollback=numbered('A',2015000),host={live:newer,online:true},d=device(host);
  assert.equal(await start(d),newer.html);
  host.live=rollback;
  // A tab that started without the worker on an unknown manifest: the worker removes the record.
  await d.message({type:'stage',files:{...newer.list,'app.mjs':'000000000000'}});
  assert.equal(await start(d),rollback.html,'the network rollback page is served and recorded');
  host.online=false;
  assert.equal(await start(d),rollback.html,'offline start works on the rolled-back build instead of permanent lockout');
});

test('rollback recovery: an invalid or corrupt manifest on rollback is rejected and never cached',async()=>{
  const newer=numbered('B',2015001),bad=numbered('A',2015000),host={live:newer,online:true},d=device(host);
  assert.equal(await start(d),newer.html);
  host.live={...bad,html:bad.html.replace('"app.mjs"','"bad/app.mjs"')};
  assert.ok(await d.open() instanceof Response,'network response still reaches the tab');
  host.online=false;
  assert.ok(!(await d.open() instanceof Response),'corrupt rollback manifest removes record and never starts offline');
});

test('rollback recovery: a failed record write drops the old record, then a valid rollback recovers offline',async()=>{
  const newer=numbered('B',2015001),rollback=numbered('A',2015000),host={live:newer,online:true,failRecord:true},d=device(host);
  assert.equal(await start(d),newer.html,'the tab gets the newer page although nothing could be recorded');
  host.failRecord=false;host.live=rollback;
  assert.equal(await start(d),rollback.html);
  host.online=false;
  assert.equal(await start(d),rollback.html,'valid rollback recovers offline caching once storage succeeds');
});

test('build numbers: a staging tab mismatches host until navigation confirms the live rollback build',async()=>{
  const newer=numbered('B',2015001),rollback=numbered('A',2015000),host={live:rollback,online:true},d=device(host);
  // A tab that started without the worker runs the newer build while the host serves the rollback build.
  await d.message({type:'stage',files:newer.list,build:2015001});
  host.online=false;
  assert.ok(!(await d.open() instanceof Response),'stage mismatch leaves no unverified offline record');
  host.online=true;
  assert.equal(await start(d),rollback.html,'navigation confirms and records the live rollback build');
  host.online=false;
  assert.equal(await start(d),rollback.html,'offline start now works for the confirmed rollback build');
  assert.match(await appSource(),/type:'stage',files:releaseFiles,build:/,'the app sends its build number');
});

test('build numbers: a newer page that loses the arrival race still raises the floor; offline never starts the older record',async()=>{
  const a=numbered('A',1),b=numbered('B',2),host={live:a,online:true},d=device(host);
  assert.equal(await start(d),a.html);
  host.live=b;host.holdHash='B';
  const first=d.openStart();await new Promise(resolve=>setTimeout(resolve,0)); // tab 1 gets page B; its hash is held
  host.live=a;
  assert.equal(await text(await d.open()),a.html,'tab 2 gets page A, which is already recorded');
  host.letHash();await text(await first.reply);await first.done(); // tab 1 runs B
  host.online=false;
  assert.ok(!(await d.open() instanceof Response),'no offline start of A in the same worker');
  assert.ok(!(await device(host,d.stores).open() instanceof Response),'nor after a worker restart');
});

test('build numbers: storage that fails while a newer page is given, then recovers: the older record is not started',async()=>{
  const a=numbered('A',1),b=numbered('B',2),host={live:a,online:true},d=device(host);
  assert.equal(await start(d),a.html);
  host.live=b;host.brokenStorage=true;
  assert.equal(await text(await d.open()),b.html);
  host.brokenStorage=false;host.online=false;
  assert.ok(!(await d.open() instanceof Response),'the floor in memory stops the older build');
});

test('build numbers: a whole record that an older worker wrote (no build field) still starts offline after the upgrade',async()=>{
  const b=numbered('B',2011000),host={live:b,online:true},d=device(host);
  assert.equal(await start(d),b.html);
  // Rewrite the record as the older worker kept it: no build field.
  const meta=d.stores.get('icf-release-1'),key=`${SCOPE}release`,old=await (await meta.get(key)).clone().json();
  delete old.seen.build;meta.set(key,new Response(JSON.stringify(old),{headers:{'content-type':'application/json'}}));
  assert.equal(await start(d),b.html,'online: the same page, the record is not rewritten');
  await d.message({type:'stage',files:b.list,build:2011000});
  host.online=false;
  assert.equal(await text(await d.open()),b.html,'offline start works in the same worker');
  assert.equal(await text(await device(host,d.stores).open()),b.html,'and after a worker restart');
});

test('rollback recovery: after upgrade from an older worker, a valid rollback replaces the record cleanly',async()=>{
  const b=numbered('B',2012001),rollback=build('ROLLBACK'),host={live:b,online:true},d=device(host);
  assert.equal(await start(d),b.html);
  await asOlderWorkerLeft(d);
  const upgraded=device(host,d.stores); // the new worker takes over the record
  assert.equal(await start(upgraded),b.html);
  const restarted=device(host,d.stores);host.live=rollback;
  assert.equal(await text(await restarted.open()),rollback.html,'the rollback page is served and recorded');
  host.online=false;
  assert.equal(await text(await device(host,d.stores).open()),rollback.html,'offline start runs the rolled-back build');
});

test('rollback recovery: a cold new worker accepts a valid rollback release over a prior record',async()=>{
  const b=numbered('B',2012001),rollback=build('ROLLBACK'),host={live:b,online:true},d=device(host);
  assert.equal(await start(d),b.html);
  await asOlderWorkerLeft(d);
  host.live=rollback;
  const cold=device(host,d.stores);
  assert.equal(await text(await cold.open()),rollback.html);
  host.online=false;
  assert.equal(await text(await cold.open()),rollback.html,'same worker runs rolled-back build');
  assert.equal(await text(await device(host,d.stores).open()),rollback.html,'after a restart runs rolled-back build');
});

test('rollback recovery: after upgrade, a staging tab on a valid rollback build records and caches it',async()=>{
  const b=numbered('B',2012001),a=numbered('A',2012000),host={live:b,online:true},d=device(host);
  assert.equal(await start(d),b.html);
  await asOlderWorkerLeft(d);
  host.live=a;
  const cold=device(host,d.stores);
  await cold.message({type:'stage',files:a.list,build:2012000}); // host matches rollback build A: records A
  host.online=false;
  assert.equal(await text(await cold.open()),a.html,'offline start of A in the same worker');
  assert.equal(await text(await device(host,d.stores).open()),a.html,'and after a restart');
});

test('build numbers: after the upgrade, a held older page released after a removal is not started offline',async()=>{
  const b=numbered('B',2012001),a=build('A'),host={live:b,online:true},d=device(host);
  assert.equal(await start(d),b.html);
  await asOlderWorkerLeft(d);
  const cold=device(host,d.stores);
  host.live=a;host.hold=true;
  const held=cold.openStart();await new Promise(resolve=>setTimeout(resolve,0));
  const release=host.letGo;host.hold=false; // only the first page request is held
  await cold.message({type:'stage',files:{...b.list,'app.mjs':'000000000000'},build:0}); // removes the record
  release();await text(await held.reply);await held.done();
  for(const [name,hash] of Object.entries(a.list))await cold.get(`${name}?v=${hash}`);
  host.online=false;
  assert.ok(!(await cold.open() instanceof Response),'no offline start of the older page');
});

test('build numbers: a floor that cannot be stored never removes a valid record of the same page',async()=>{
  const b=numbered('B',2012001),host={live:b,online:true},d=device(host);
  assert.equal(await start(d),b.html);
  await asOlderWorkerLeft(d);
  host.failRecord=true; // writes to the release cache fail (a quota error)
  assert.equal(await start(device(host,d.stores)),b.html);
  host.online=false;
  assert.equal(await text(await device(host,d.stores).open()),b.html,'B still starts offline');
});

test('a damaged record (page text that is not text) is still removed, and the next visit starts offline again',async()=>{
  const b=numbered('B',2012001),c=numbered('C',2012002),host={live:b,online:true},d=device(host);
  assert.equal(await start(d),b.html);
  const meta=d.stores.get('icf-release-1'),key=`${SCOPE}release`,record=await (await meta.get(key)).clone().json();
  record.seen.html=5;meta.set(key,new Response(JSON.stringify(record),{headers:{'content-type':'application/json'}}));
  host.online=false;
  assert.ok(!(await device(host,d.stores).open() instanceof Response),'a damaged record is never served as the page');
  host.online=true;
  await d.message({type:'stage',files:{...b.list,'app.mjs':'000000000000'},build:0}); // a mismatch: the record goes
  assert.equal(meta.has(key),false,'the damaged record is removed');
  host.live=c;assert.equal(await start(d),c.html);
  host.online=false;
  assert.equal(await text(await d.open()),c.html);
});

test('a damaged record is never served as the page, also with no stored floor (a page without a build number)',async()=>{
  const b=build('B'),host={live:b,online:true},d=device(host);
  sameBuild(await visit(d),b);
  const meta=d.stores.get('icf-release-1'),key=`${SCOPE}release`,record=await (await meta.get(key)).clone().json();
  record.seen.html=5;meta.set(key,new Response(JSON.stringify(record),{headers:{'content-type':'application/json'}}));
  meta.delete(`${SCOPE}floor`);
  host.online=false;
  assert.ok(!(await device(host,d.stores).open() instanceof Response),'no page from a damaged record');
});

test('a damaged record of the live build is repaired by the next page answer or staging tab, so offline start comes back',async()=>{
  for(const how of ['page','stage']){
    const b=numbered('B',2012001),host={live:b,online:true},d=device(host);
    assert.equal(await start(d),b.html);
    const meta=d.stores.get('icf-release-1'),key=`${SCOPE}release`,record=await (await meta.get(key)).clone().json();
    record.seen.html=5;meta.set(key,new Response(JSON.stringify(record),{headers:{'content-type':'application/json'}}));
    if(how==='page')assert.equal(await start(d),b.html);else await d.message({type:'stage',files:b.list,build:2012001});
    host.online=false;
    assert.equal(await text(await d.open()),b.html,`repaired by a ${how}`);
  }
});
