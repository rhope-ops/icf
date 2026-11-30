// The offline worker test harness (sw.js run in a node:vm sandbox with a fake cache storage, fetch and host), shared by
// site/tests/offline.test.mjs and site/tests/offline-build.test.mjs.
// Inputs: site/dist/sw.js. Outputs: the helpers below (builds, devices, visits). Run: imported by the offline tests.
// Network: none.
// Writes: none (the helpers only build objects in memory).
// Credentials: none.
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
export const dist=new URL('../',import.meta.url);
export const worker=await readFile(new URL('sw.js',dist),'utf8');
export const SCOPE='https://study.test/icf/';
// The first 12 hex characters of the SHA-256 of a body, as the build tags files.
export const tag=body=>createHash('sha256').update(body).digest('hex').slice(0,12);

// One build: the page text lists every stored file with its content hash, as build_site_assets.py writes it.
export function build(label){
  const files={'app.mjs':`export const build='${label}';`,'questions.json':`{"build":"${label}"}`,'styles.css':`/* ${label} */`,'font.woff2':'font bytes, same in every build'};
  const list=Object.fromEntries(Object.entries(files).map(([name,body])=>[name,tag(body)]));
  return {label,files,list,html:`<!doctype html><title>${label}</title>\n<script type="application/json" id="release-files">${JSON.stringify(list)}</script>\n`};
}
/**
 * A device: its cache storage and one worker instance (sw.js run in a sandbox). host.live is the build the server has;
 * host.stale maps a file name to an older body (a host that still serves an old file after an update); host.staleHeaders
 * and host.staleStatus change how it is sent (see fetch below); host.online=false
 * cuts the network; host.pageStatus makes the page request fail with that status; host.hold keeps the page request open
 * until host.letGo(); host.brokenStorage makes cache storage fail and host.hangStorage makes it never answer;
 * host.failRecord makes the record write fail; host.stall names a file whose first request never answers;
 * host.holdHash names a build whose page hash the worker gets only after host.letHash() (hashes that finish in
 * another order than the pages arrived); host.onFetch is an optional async hook invoked per fetch; host.clock overrides
 * Date.now() inside the sandbox.
 * @param {object} host the fake server and its switches.
 * @param {Map} [stores] the cache storage to start from, to keep it across devices.
 * @returns {object} the stores, the request log, the caches, the broadcasts array, and calls to open a page, get a file, send a message and activate.
 */
export function device(host,stores=new Map()){
  // A fake cache: a map of requests to responses; a write to the release record can be made to fail.
  const store=name=>{if(!stores.has(name))stores.set(name,new Map());const m=stores.get(name);const key=r=>typeof r==='string'?r:r.url;
    return {match:async r=>m.get(key(r))?.clone(),put:async(r,response)=>{if(host.failRecord&&name==='icf-release-1')throw new Error('quota');m.set(key(r),response);},keys:async()=>[...m.keys()].map(url=>({url})),delete:async r=>m.delete(key(r))};};
  const never=new Promise(()=>{});
  const caches={open:async name=>{if(host.brokenStorage)throw new Error('storage blocked');if(host.hangStorage)await never;return store(name);},keys:async()=>[...stores.keys()],delete:async name=>{if(host.hangStorage)await never;return stores.delete(name);}};
  const requests=[];
  /**
   * A fake fetch that answers from the host's live build (or its stale files) and records each request.
   * A stale file gets host.staleHeaders on top of content-type text/plain; with host.staleStatus it is an empty
   * answer with that status and host.staleHeaders only.
   * @param {string|{url: string}} input the request address, or a request with one.
   * @returns {Promise<Response>} the host's answer; it rejects when host.online is false.
   */
  const fetch=async input=>{
    const url=new URL(typeof input==='string'?input:input.url);requests.push(url.href);
    if(!host.online)throw new TypeError('network down');
    const name=url.pathname.slice('/icf/'.length),live=host.live; // the build deployed when the request starts
    if(host.onFetch)await host.onFetch(name,url);
    if(host.hold&&name==='')await new Promise(resolve=>{host.letGo=resolve;});
    if(host.stall===name){host.stall=null;await never;} // the first request for this file never answers
    if(name===''||name==='index.html')return host.pageStatus?new Response('server error',{status:host.pageStatus}):new Response(live.html,{headers:{'content-type':'text/html'}});
    if(host.stale?.[name]!==undefined&&host.staleStatus)return new Response(null,{status:host.staleStatus,headers:host.staleHeaders??{}});
    const body=host.stale?.[name]??live.files[name];
    return body===undefined?new Response('missing',{status:404}):new Response(body,{headers:{'content-type':'text/plain',...(host.stale?.[name]!==undefined?host.staleHeaders:{})}});
  };
  const events={},broadcasts=[];
  const clients=[{postMessage:msg=>broadcasts.push({...msg})}];
  // host.skipped counts the worker's skipWaiting calls.
  const self={registration:{scope:SCOPE},skipWaiting:async()=>{host.skipped=(host.skipped??0)+1;},clients:{claim:async()=>{},matchAll:async()=>clients},addEventListener:(name,fn)=>{events[name]=fn;}};
  // host.noWait: the worker's time limits end at once.
  const subtle={digest:async(algorithm,data)=>{
    if(host.holdHash&&new TextDecoder().decode(data).includes(`<title>${host.holdHash}</title>`)){host.holdHash=null;await new Promise(resolve=>{host.letHash=resolve;});}
    return globalThis.crypto.subtle.digest(algorithm,data);}};
  const FakeDate=new Proxy(Date,{get:(target,prop)=>prop==='now'?()=>host.clock??Date.now():Reflect.get(target,prop)});
  vm.runInNewContext(worker,{self,caches,fetch,crypto:{subtle},Date:FakeDate,Response,URL,TextEncoder,setTimeout:(fn,ms)=>setTimeout(fn,host.noWait?0:ms),clearTimeout});
  // Fire a worker event and return its reply and a function that waits for the work it kept the event open for.
  const start=(name,event)=>{const waits=[];let reply;events[name]({...event,waitUntil:p=>waits.push(p),respondWith:p=>{reply=p;}});
    return {reply:reply===undefined?undefined:Promise.resolve(reply).catch(error=>error),done:()=>Promise.all(waits)};};
  // Fire a worker event and wait until everything it started has finished; return its reply.
  const run=async(name,event)=>{const s=start(name,event),settled=await s.reply;await s.done();return settled;};
  return {stores,requests,caches,broadcasts,listens:name=>name in events,
    openStart:()=>start('fetch',{request:{url:SCOPE,method:'GET',mode:'navigate'}}),
    getStart:path=>start('fetch',{request:{url:SCOPE+path,method:'GET',mode:'cors'}}),
    messageStart:(data,extra={})=>start('message',{data,...extra}),
    activate:()=>run('activate',{}),
    open:()=>run('fetch',{request:{url:SCOPE,method:'GET',mode:'navigate'}}),
    get:(path,mode='cors')=>run('fetch',{request:{url:SCOPE+path,method:'GET',mode}}),
    message:(data,extra={})=>run('message',{data,...extra})};
}
// The text of a response, or a message for an error that was thrown instead.
export const text=async response=>response instanceof Response?response.text():`error: ${response?.message}`;
// What a browser does with a page: load it, then every file it names, each by its tagged URL.
export async function visit(d){
  const page=await d.open();if(!(page instanceof Response))return {page:null};
  const html=await page.text(),list=JSON.parse(html.match(/id="release-files">(.*?)<\/script>/s)[1]),bodies={};
  for(const [name,hash] of Object.entries(list))bodies[name]=await text(await d.get(`${name}?v=${hash}`));
  return {page:html,bodies};
}
// A build with a build number in its page (sw.js rule 3).
export function numbered(label,number){
  const b=build(label);
  b.html=`<!doctype html><title>${label}</title>\n<meta name="icf-build" content="${number}">\n<script type="application/json" id="release-files">${JSON.stringify(b.list)}</script>\n`;
  return b;
}
// What a browser does at a normal start: the page, then every listed Core file.
export async function start(d){
  const page=await d.open();if(!(page instanceof Response))return null;
  const html=await page.text(),list=JSON.parse(html.match(/id="release-files">(.*?)<\/script>/s)[1]);
  for(const [name,hash] of Object.entries(list))if(!/^(?:questions|scholar)-B\d+\.json$|^glossary\.json$|^source-links\.json$/.test(name))await d.get(`${name}?v=${hash}`);
  return html;
}
// Check that what a visit saw is exactly the page and the files of a build.
export const sameBuild=(seen,b)=>{assert.equal(seen.page,b.html);assert.deepEqual(seen.bodies,b.files);};

// A build with Core files and Optional lazy data files (questions-B1/B2, scholar-B1/B2, glossary, source-links).
export function fullBuild(label,number){
  const b=numbered(label,number);
  for(const [name,body] of [
    ['questions-B1.json',`{"qb1":"${label}"}`],['questions-B2.json',`{"qb2":"${label}"}`],
    ['scholar-B1.json',`{"b1":"${label}"}`],['scholar-B2.json',`{"b2":"${label}"}`],
    ['glossary.json',`{"glossary":"${label}"}`],['source-links.json',`{"links":"${label}"}`],
  ]){
    b.files[name]=body;b.list[name]=tag(body);
  }
  b.html=`<!doctype html><title>${label}</title>\n<meta name="icf-build" content="${number}">\n<script type="application/json" id="release-files">${JSON.stringify(b.list)}</script>\n`;
  return b;
}
// Leave the stores as main's older worker leaves them: a record with no build field and no stored floor.
export async function asOlderWorkerLeft(d){
  const meta=d.stores.get('icf-release-1'),key=`${SCOPE}release`,record=await (await meta.get(key)).clone().json();
  delete record.seen.build;meta.set(key,new Response(JSON.stringify(record),{headers:{'content-type':'application/json'}}));
  meta.delete(`${SCOPE}floor`);
}
