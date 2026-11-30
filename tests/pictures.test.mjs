// Scholar pictures (2.2.0, the owner 2026-11-16: "an interactive picture for each term"): pictures.mjs through its exports.
// Inputs: site/dist/scholar.json and the Scholar block files, read as text.
// Run: node --test site/tests/pictures.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as pic from '../pictures.mjs';
import * as svgKit from '../pictures-svg.mjs';
import * as sc from '../scholar.mjs';

// Read and parse a JSON file of site/dist.
const readDist=n=>JSON.parse(readFileSync(new URL(`../${n}`,import.meta.url),'utf8')),ix=sc.restoreScholar(readDist('scholar.json'));
const s=Object.values(ix.index).reduce((acc,b)=>sc.addScholarBlock(acc,readDist(b.file)),ix);
const items=[...s.byId.values()];
const drawn=items.filter(it=>it.picture);  // a text-only entry (scripts/new_item.py scholar) has no picture to draw
// The renderer tests below draw the served Frame Tagging picture, or the authored one (data/scholar/B3.json) when
// data/publication/disabled.json turns that item off.
const TAGGING=drawn.find(it=>it.entry==='frame-tagging')?.picture??JSON.parse(readFileSync(new URL('../content/scholar/B3.json',import.meta.url),'utf8')).items.find(x=>x.entry==='frame-tagging').picture;

test('every shipped Scholar item has a valid picture; both kinds are used',()=>{
 // A person cannot draw a picture without AI: scripts/test.sh (a change by hand; ICF_LOOK_WARN=1) prints a WARN line for
 // a text-only entry; scripts/check_project.sh still fails on it (the owner's picture rule of 2026-11-16; option B, 2026-11-25).
 for(const it of items){
  if(!it.picture&&process.env.ICF_LOOK_WARN==='1'){console.log(`WARN look test "Scholar picture": ${it.id} has no picture`);continue;}
  assert.ok(it.picture,`${it.id}: picture`);assert.equal(pic.pictureProblem(it.picture),null,it.id);
 }
 assert.deepEqual([...new Set(items.filter(it=>it.picture).map(it=>it.picture.kind))].sort(),['explore','steps']);
});

test('damaged pictures are rejected: unknown kind, id, link end, view, step and part counts',()=>{
 const base=drawn.find(it=>it.picture.kind==='steps').picture,clone=()=>structuredClone(base);
 const bad=[];
 let p=clone();p.kind='movie';bad.push(p);
 p=clone();p.steps[0].light=['nope'];bad.push(p);
 p=clone();p.scene.nodes[0].x=999;bad.push(p);
 p=clone();p.steps=p.steps.slice(0,1);bad.push(p);
 p=clone();p.scene.links=[{id:'x',from:'nope',to:p.scene.nodes[0].id,kind:'trunk'}];bad.push(p);
 p=clone();p.steps[0].packets=[{on:'nope',at:.5}];bad.push(p);
 const ex=structuredClone(drawn.find(it=>it.picture.kind==='explore').picture);ex.parts=[];bad.push(ex);
 for(const b of bad)assert.notEqual(pic.pictureProblem(b),null);
});

test('steps: each step lights, hides and moves parts; Back is off on the first step; on the last, Next becomes Replay',()=>{
 const p=TAGGING;
 const first=pic.pictureHtml(p,0),last=pic.pictureHtml(p,p.steps.length-1);
 assert.match(first,/id="pic-back" class="flag-btn pic-nav" aria-label="Previous step" title="Previous step" disabled/);assert.doesNotMatch(first,/id="pic-next"[^>]*disabled/);
 assert.doesNotMatch(last,/id="pic-next"[^>]*disabled/);assert.match(last,/id="pic-next"[^>]*data-replay="true" aria-label="Replay from step 1"/);
 assert.doesNotMatch(pic.pictureHtml(p,p.steps.length-2),/data-replay/,'only the last step offers Replay');
 const tag=p.steps[1].packets.find(k=>k.tag).tag;assert.ok(pic.pictureSvg(p,1).includes(`Tag ${tag}`),'step 2 shows the tag on the trunk');
 assert.ok(first.includes(`Step 1 of ${p.steps.length}`));
 assert.equal((first.match(/class="pic-caption[ "]/g)||[]).length,p.steps.length,'every caption is in the page, so the caption box keeps one height');
 assert.equal((first.match(/pic-caption is-now/g)||[]).length,1);
});

test('explore: parts are real buttons with aria-pressed; the chosen part is lit; none chosen at first',()=>{
 const p=drawn.find(it=>it.picture.kind==='explore').picture;
 const none=pic.pictureHtml(p,-1),one=pic.pictureHtml(p,0);
 assert.equal((none.match(/<button type="button" class="small pic-part"/g)||[]).length,p.parts.length);
 assert.ok(!none.includes('aria-pressed="true"'));assert.match(one,/data-pic-part="0" aria-pressed="true"/);
 const lit=pic.pictureSvg(p,0);for(const id of p.parts[0].light)assert.match(lit,new RegExp(`class="[^"]*is-on[^"]*" data-pic-id="${id}"`),`part 1 lights ${id}`);
 assert.match(none,/Choose a part of the picture/);
});

test('picture controls: Back and Next step share one class, a Flag-sized play button at the right; playing mutes the caption box',()=>{
 const p=TAGGING,ex=drawn.find(it=>it.picture.kind==='explore').picture;
 const still=pic.pictureHtml(p,1),loop=pic.pictureHtml(p,1,{playing:true});
 assert.match(still,/id="pic-back" class="flag-btn pic-nav" aria-label="Previous step"/);assert.match(still,/id="pic-next" class="flag-btn pic-nav" aria-label="Next step"/);
 assert.match(still,/id="pic-play" class="flag-btn pic-play" data-playing="false" aria-label="Play the picture"/);
 assert.match(loop,/data-playing="true" aria-label="Pause the picture"/);
 assert.match(still,/class="pic-captions" role="status"/);assert.match(loop,/class="pic-captions" aria-live="off"/);
 assert.match(pic.pictureHtml(ex,-1),/id="pic-play"/,'explore pictures loop too');
 for(const it of drawn)for(let i=-1;i<4;i++)assert.doesNotMatch(pic.pictureHtml(it.picture,i),/\b(the|this) course\b/i,`${it.id}: no "the course" in a picture (review 2026-11-16)`);
});

test('animation: packets glide from their previous place, newly lit parts fade, reduced motion and first draw stay still',()=>{
 const p=TAGGING;
 assert.doesNotMatch(pic.pictureSvg(p,1),/animateTransform|is-new/,'first draw: no animation');
 const moved=pic.pictureSvg(p,2,{prev:1});
 assert.match(moved,/<animateTransform attributeName="transform" type="translate" from="-?\d/,'the tag glides along the trunk');
 assert.match(moved,/is-new/,'Switch 2, lit by step 3, fades in');
 assert.doesNotMatch(pic.pictureSvg(p,2,{prev:1,still:true}),/animateTransform|is-new/,'reduced motion: still');
 assert.doesNotMatch(pic.pictureSvg(p,2,{prev:2}),/animateTransform/,'the same state again: no replay');
});

test('animation: a packet on a line that had no packet in the step before fades in at its place, never glides from the line start (the owner, 2026-11-17); with a direction it glides in at most 12 units (3.15.0)',()=>{
 const all=Object.values(readDist('scholar-B5.json').units).flat();
 let seen=0;
 for(const it of all){const p=it.picture;if(p?.kind!=='steps')continue;
  for(let i=1;i<p.steps.length;i++){const prev=p.steps[i-1].packets||[],now=p.steps[i].packets||[];
   // The position of packet k among the packets on its line.
   const nth=(l,k)=>l.filter(b=>b.on===k.on).indexOf(k),was=k=>prev.filter(b=>b.on===k.on)[nth(now,k)];
   const fresh=now.filter(k=>!was(k)).length,glides=now.filter(k=>was(k)&&was(k).at!==k.at).length,ends=k=>{const l=p.scene.links.find(x=>x.id===k.on);return [l.from,l.to].includes(k.toward);};
   const svg=pic.pictureSvg(p,i,{prev:i-1});
   assert.equal((svg.match(/<g class="pic-packet[^"]*is-new" data-on="[^"]+">(?!<animateTransform)/g)||[]).length,fresh,`${it.id} step ${i+1}: new packets fade in`);
   assert.equal((svg.match(/data-on="[^"]+"><animateTransform/g)||[]).length,glides,`${it.id} step ${i+1}: only packets that were on the same line glide from their place`);
   const short=[...svg.matchAll(/<g><animateTransform[^>]*from="([-\d.]+) ([-\d.]+)"/g)];
   assert.equal(short.length,now.filter(k=>!was(k)&&ends(k)).length,`${it.id} step ${i+1}: only a new packet with a direction glides in`);
   for(const m of short)assert.ok(Math.hypot(+m[1],+m[2])<=12.1,`${it.id} step ${i+1}: a short glide is at most 12 units`);
   for(const opts of [{},{prev:i-1,still:true},{prev:i}])assert.doesNotMatch(pic.pictureSvg(p,i,opts),/animateTransform|pic-packet[^"]*is-new/,`${it.id} step ${i+1}: no packet motion on first draw, reduced motion or a replay`);
   seen+=fresh;}}
 assert.ok(seen>100,`many new packets checked (${seen})`);
});

// Spec F-19 3.15.0: a packet direction (toward) gives a mark that points to that end and, for a new packet, a short glide.
const lineOf=(toward,ks=[{on:'ab',at:0.5,label:'Reply',toward}])=>({kind:'steps',alt:'a',scene:{nodes:[{id:'a',type:'pc',x:60,y:120,label:'A'},{id:'b',type:'server',x:340,y:120,label:'B'}],links:[{id:'ab',from:'a',to:'b',kind:'access'}]},
 steps:[{caption:'x',light:['a']},{caption:'y',light:['ab'],packets:ks}]});
// The x of the mark's tip and the rect's left and right edges, from a drawing.
const markX=svg=>{const r=svg.match(/<rect x="([\d.]+)" y="[\d.]+" width="([\d.]+)"/),t=svg.match(/class="pic-dir" d="M[\d.]+ [\d.]+L([\d.]+)/);return {tip:t&&+t[1],l:+r[1],r:+r[1]+ +r[2]};};
test('direction: the mark points to the toward end; no field or a bad value gives no mark',()=>{
 const to=markX(pic.pictureSvg(lineOf('b'),1,{still:true})),back=markX(pic.pictureSvg(lineOf('a'),1,{still:true}));
 assert.ok(to.tip>to.r&&to.tip-to.r<=7,'toward b: the tip is just right of the box');
 assert.ok(back.tip<back.l&&back.l-back.tip<=7,'toward a: the tip is just left of the box');
 for(const k of [{on:'ab',at:0.5,label:'Data'},{on:'ab',at:0.5,label:'Data',toward:'zz'}])assert.doesNotMatch(pic.pictureSvg(lineOf(null,[k]),1,{prev:0}),/pic-dir|<g><animateTransform/,'no direction: no mark, no short glide');
});
test('direction: a new packet glides 12 units toward its end; reduced motion and first draw show the mark only',()=>{
 const m=pic.pictureSvg(lineOf('a'),1,{prev:0}).match(/<g class="pic-packet is-new" data-on="ab"><g><animateTransform[^>]*from="([-\d.]+) ([-\d.]+)"/);
 assert.ok(m,'the glide is in an inner group (the fade scales the outer one)');
 assert.deepEqual([+m[1],+m[2]],[12,0],'toward a (left): it starts 12 units right and moves left');
 for(const opts of [{prev:0,still:true},{}]){const svg=pic.pictureSvg(lineOf('a'),1,opts);assert.match(svg,/pic-dir/);assert.doesNotMatch(svg,/animateTransform/);}
 const b=pic.packetBounds(lineOf('a')),x=markX(pic.pictureSvg(lineOf('a'),1,{still:true}));
 assert.ok(b.x<=x.tip&&b.r>=x.r+12,'packetBounds holds the mark and the glide start');
});

test('direction: on a Back move a packet with a direction shows its mark and does not glide; one with none still glides',()=>{
 const p={kind:'steps',alt:'a',scene:{nodes:[{id:'a',type:'pc',x:60,y:120,label:'A'},{id:'b',type:'server',x:340,y:120,label:'B'}],links:[{id:'ab',from:'a',to:'b',kind:'access'}]},
  steps:[{caption:'x',light:['ab'],packets:[{on:'ab',at:0.3,label:'Data',toward:'b'}]},{caption:'y',light:['ab'],packets:[{on:'ab',at:0.7,label:'Data',toward:'b'}]},{caption:'z',light:['ab'],packets:[{on:'ab',at:0.4,label:'Ack'}]}]};
 assert.match(pic.pictureSvg(p,1,{prev:0}),/animateTransform/,'forward: it glides toward its end');
 const back=pic.pictureSvg(p,1,{prev:2});
 assert.match(back,/pic-dir/);assert.doesNotMatch(back,/animateTransform|is-new/,'Back: mark only');
 assert.match(pic.pictureSvg(p,2,{prev:1}),/animateTransform/,'no direction: the glide is as before');
 // Back from a step with no packet on the line: the packet is new to its line, but gets the mark and no short glide.
 const q={...p,steps:[p.steps[0],p.steps[1],{caption:'z',light:['a']}]},newBack=pic.pictureSvg(q,1,{prev:2});
 assert.match(newBack,/pic-dir/);assert.doesNotMatch(newBack,/animateTransform/,'Back: no short glide');
});
test('pictures use no inline colours: every colour comes from a styles.css token',()=>{
 for(const it of drawn)for(let i=0;i<4;i++){const svg=pic.pictureSvg(it.picture,i);assert.doesNotMatch(svg,/fill="#|stroke="#|style="/,it.id);assert.match(svg,/role="img" aria-label="/);}
 const css=readFileSync(new URL('../styles.css',import.meta.url),'utf8');
 const forced=css.slice(css.indexOf('@media (forced-colors:active)'));assert.ok(forced.includes('.pic-group rect{fill:Canvas'),'pictures have rules in the one forced-colours block');
});

// Picture kit additions (Scholar spec review 2026-11-17, section C): building, disk and chip shapes, a cable link, a layer
// stack and a timeline. Each one draws, validates, refuses a bad case and lights its own target ids.
const kit=()=>({kind:'explore',alt:'Kit test',scene:{nodes:[
 {id:'b',type:'building',x:40,y:40,label:'Base'},{id:'d',type:'disk',x:140,y:40,label:'Drive'},{id:'c',type:'chip',x:240,y:40,label:'TPM'},
 {id:'st',type:'stack',x:40,y:100,w:140,layers:[{id:'ts',label:'Top Secret'},{id:'s',label:'Secret'},{id:'c',label:'Confidential'}]},
 {id:'tl',type:'timeline',x:200,y:150,w:180,marks:[{id:'f',label:'Full'},{id:'i1',label:'Inc 1'},{id:'i2',label:'Inc 2'}]}],
 links:[{id:'cb',from:'b',to:'d',kind:'cable'}]},
 parts:[{label:'Cable',caption:'c',light:['cb']},{label:'Top',caption:'c',light:['st.ts']},{label:'Mark',caption:'c',light:['tl.i1']},{label:'Chip',caption:'c',light:['c']}]});

test('kit: building, disk and chip draw as shapes and count as the drawn shape a picture needs',()=>{
 const p=kit();assert.equal(pic.pictureProblem(p),null);
 const svg=pic.pictureSvg(p,3);
 for(const id of['b','d','c'])assert.match(svg,new RegExp(`<g class="pic-node[^"]*" data-pic-id="${id}"><(path|rect) class="pic-shape"`),id);
 assert.match(svg,/data-pic-id="c"><rect class="pic-shape"[^>]*\/><path class="pic-line" d="(M[-\d. ]+v-?4)/,'chip pins');
 assert.match(svg,/pic-node is-on" data-pic-id="c"/);
 for(const t of['building','disk','chip']){const one={kind:'explore',alt:'a',scene:{nodes:[{id:'x',type:t,x:50,y:50},{id:'y',type:'text',x:200,y:50,label:'L'}]},parts:[{label:'a',caption:'a',light:['x']},{label:'b',caption:'b',light:['y']}]};assert.equal(pic.pictureProblem(one),null,t);}
 const off=kit();off.scene.nodes[0].x=420;assert.match(pic.pictureProblem(off),/node b/);
});

test('kit: a cable is a thick line with a plug at each end; packets travel on it; a bad link kind is refused',()=>{
 const p=kit(),svg=pic.pictureSvg(p,0);
 assert.match(svg,/<g class="pic-link pic-cable is-on" data-pic-id="cb" data-from="b" data-to="d">/);
 assert.equal((svg.match(/class="pic-plug"/g)||[]).length,2);
 const s={kind:'steps',alt:'a',scene:p.scene,steps:[{caption:'a',light:['cb'],packets:[{on:'cb',at:.2,label:'Data'}]},{caption:'b',light:['cb'],packets:[{on:'cb',at:.8,label:'Data'}]}]};
 assert.equal(pic.pictureProblem(s),null);assert.match(pic.pictureSvg(s,1,{prev:0}),/pic-packet[\s\S]*animateTransform/);
 const bad=kit();bad.scene.links[0].kind='rope';assert.match(pic.pictureProblem(bad),/link cb/);
});

test('kit: a stack draws one band per layer, top to bottom; each band is a target; bad stacks are refused',()=>{
 const p=kit();
 for(const id of['st.ts','st.s','st.c'])assert.ok(pic.targetIds(p).has(id),id);
 const svg=pic.pictureSvg(p,1);
 assert.match(svg,/<g class="pic-band is-on" data-pic-id="st.ts"><rect class="pic-shape" x="40" y="100" width="140" height="22"\/>/);
 assert.match(svg,/data-pic-id="st.c"><rect class="pic-shape" x="40" y="144"/,'third band 2 x 22 lower');
 assert.doesNotMatch(svg,/pic-band is-on" data-pic-id="st.s"/,'only the named band is lit');
 const bad=[];let q=kit();q.scene.nodes[3].layers=[{id:'a',label:'A'}];bad.push(q);
 q=kit();q.scene.nodes[3].layers[1].id='ts';bad.push(q);
 q=kit();q.scene.nodes[3].layers[0].label='';bad.push(q);
 q=kit();q.scene.nodes[3].y=200;bad.push(q);
 q=kit();delete q.scene.nodes[3].w;bad.push(q);
 for(const b of bad)assert.match(pic.pictureProblem(b),/stack st/);
 q=kit();q.parts[1].light=['st.nope'];assert.equal(pic.pictureProblem(q),'part');
 const alone={kind:'explore',alt:'a',scene:{nodes:[p.scene.nodes[3]]},parts:[{label:'a',caption:'a',light:['st.ts']},{label:'b',caption:'b',light:['st.s']}]};
 assert.match(pic.pictureProblem(alone),/no drawn shape/,'a stack alone is not a drawn shape');
});

test('kit: a timeline spaces its marks evenly with a label under each; each mark is a target; bad timelines are refused',()=>{
 const p=kit(),svg=pic.pictureSvg(p,2);
 for(const id of['tl.f','tl.i1','tl.i2'])assert.ok(pic.targetIds(p).has(id),id);
 assert.match(svg,/<g class="pic-mark" data-pic-id="tl.f"><circle class="pic-shape" cx="230" cy="150"/);
 assert.match(svg,/<g class="pic-mark is-on" data-pic-id="tl.i1"><circle class="pic-shape" cx="290" cy="150"[^>]*\/><text[^>]*y="169"[^>]*>Inc 1</);
 assert.match(svg,/data-pic-id="tl.i2"><circle class="pic-shape" cx="350"/);
 const bad=[];let q=kit();q.scene.nodes[4].marks=[];bad.push(q);
 q=kit();q.scene.nodes[4].w=300;bad.push(q);
 q=kit();q.scene.nodes[4].marks[2]={id:'x'};bad.push(q);
 for(const b of bad)assert.match(pic.pictureProblem(b),/timeline tl/);
 const alone={kind:'explore',alt:'a',scene:{nodes:[p.scene.nodes[4]]},parts:[{label:'a',caption:'a',light:['tl.f']},{label:'b',caption:'b',light:['tl.i1']}]};
 assert.match(pic.pictureProblem(alone),/no drawn shape/,'a timeline alone is not a drawn shape');
});

test('kit: the tap board marks a stack band and a timeline mark; Block 5 uses every addition',()=>{
 const p=kit(),board=pic.tapBoardHtml(p,[{at:'st.s'},{at:'tl.f'},{at:'c'},{at:'cb'}],{wrong:[0]});
 assert.match(board,/data-pic-id="st.s" data-tap="0" data-tap-state="wrong"/);assert.match(board,/data-pic-id="tl.f" data-tap="1"/);
 // The authored Block 5 file uses every kit addition (the served set may lack one while its item is disabled).
 const b5=JSON.parse(readFileSync(new URL('../content/scholar/B5.json',import.meta.url),'utf8')).items.map(x=>x.picture).filter(p=>p.scene);
 const used=new Set(b5.flatMap(p=>[...p.scene.nodes.map(n=>n.type),...(p.scene.links||[]).map(l=>l.kind)]));
 for(const t of['building','disk','chip','cable','stack','timeline'])assert.ok(used.has(t),t);
});

test('line labels: a steep trunk label clears its line; a flipped label takes the side that leaves the frame less (review 2026-11-17)',()=>{
 // The x and y of the first text position found in an SVG string.
 const xy=s=>{const m=s.match(/x="(-?[\d.]+)" y="(-?[\d.]+)"/);return [+m[1],+m[2]];};
 const [x]=xy(pic.linkLabel({kind:'trunk',label:'Trunk'},200,40,200,200));
 assert.ok(Math.abs(x-200)>=20,`steep trunk label beside the line (x ${x})`);
 const [fx,fy]=xy(pic.linkLabel({kind:'plain',label:'Undocumented'},390,40,390,200));
 assert.ok(fx<390,`a label at the right edge goes left of its line (x ${fx}, y ${fy})`);
 const [ux,uy]=xy(pic.linkLabel({kind:'plain',label:'Flat'},20,8,380,8));
 assert.ok(uy>8,`a flat line at the top edge gets its label below (y ${uy})`);
});

// Spec F-19 3.7.0 (the owner, 2026-11-18): whole visible lines. scripts/picture_layout.mjs measures the drawn pictures;
// these tests pin the renderer and style rules behind it.
test('a step that hides a node also hides its lines and the packets on them',()=>{
 const p={kind:'steps',alt:'Hide test',scene:{nodes:[{id:'a',type:'pc',x:60,y:120,label:'A'},{id:'b',type:'server',x:200,y:120,label:'B'},{id:'c',type:'pc',x:340,y:120,label:'C'}],
  links:[{id:'ab',from:'a',to:'b',kind:'plain'},{id:'bc',from:'b',to:'c',kind:'plain'}]},
  steps:[{caption:'All',light:['ab']},{caption:'B gone',light:['a'],hide:['b'],packets:[{on:'bc',at:0.5,label:'Data'}]}]};
 assert.equal(pic.pictureProblem(p),'a step lights a part or line it hides','the build refuses a packet on a line it hides');
 p.steps[1].packets=[];assert.equal(pic.pictureProblem(p),null);p.steps[1].packets=[{on:'bc',at:0.5,label:'Data'}];
 const svg=pic.pictureSvg(p,1);
 for(const id of['ab','bc'])assert.match(svg,new RegExp(`class="pic-link pic-plain[^"]*is-off" data-pic-id="${id}"`),`${id} hides with its node`);
 assert.doesNotMatch(svg,/pic-packet/,'no packet on a hidden line');
 assert.doesNotMatch(pic.pictureSvg(p,0),/is-off/,'nothing hidden in step 1');
});

const CSS=readFileSync(new URL('../styles.css',import.meta.url),'utf8');
// The value of a token in a theme block of styles.css (':root{' or ':root[data-theme="dark"]{').
const token=(block,name)=>{const b=CSS.slice(CSS.indexOf(block));return b.slice(0,b.indexOf('}')).match(new RegExp(`${name}:(#[0-9A-Fa-f]{6})`))[1];};
// WCAG 2 contrast of colour fg shown at opacity o over bg.
const contrast=(fg,bg,o)=>{const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));const lum=c=>{const v=c.map(x=>{x/=255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;});return .2126*v[0]+.7152*v[1]+.0722*v[2];};
 const b=rgb(bg),seen=rgb(fg).map((v,i)=>v*o+b[i]*(1-o)),[hi,lo]=[lum(seen),lum(b)].sort((x,y)=>y-x);return (hi+.05)/(lo+.05);};

test('a dimmed line keeps 3:1 contrast with the frame and with a group fill, in both themes',()=>{
 const dim=+CSS.match(/has-light :is\([^)]*\):not\(\.is-on\):not\(\.is-off\):not\(:has\(\.is-on\)\)\{opacity:([\d.]+)\}/)[1];
 assert.ok(CSS.includes('.pic-link line{stroke:var(--muted)'),'a line is drawn in --muted');
 for(const block of[':root{',':root[data-theme="dark"]{'])for(const bg of['--paper','--scholar-soft']){
  const r=contrast(token(block,'--muted'),token(block,bg),dim);
  assert.ok(r>=3,`${block} --muted at ${dim} over ${bg}: ${r.toFixed(2)}:1`);}
});

test('a lit or tap-marked line keeps at least its own kind\'s width',()=>{
 // The stroke width a CSS rule sets (its first capture), or null when styles.css has no such rule.
 const width=re=>{const m=CSS.match(re);return m?+m[1]:null;};
 const base={plain:width(/\.pic-link line\{stroke:var\(--muted\);stroke-width:([\d.]+)/),trunk:width(/\.pic-trunk line\{stroke:var\(--ink\);stroke-width:([\d.]+)/),cable:width(/\.pic-cable line\{stroke:var\(--ink\);stroke-width:([\d.]+)/)};
 const lit=width(/\.is-on :is\(\.pic-shape,line,rect\)\{stroke:var\(--scholar\);stroke-width:([\d.]+)/);
 for(const kind of['plain','trunk','cable']){
  const own=width(new RegExp(`\\.is-on\\.pic-${kind} line\\{stroke-width:([\\d.]+)`))??lit;
  assert.ok(own>=base[kind],`lit ${kind}: ${own} px >= ${base[kind]} px`);}
 assert.ok(width(/\.pic-trunk\[data-tap\] line:not\(\.pic-hit\):not\(\.pic-trunk-core\)\{stroke-width:([\d.]+)/)>=base.trunk,'tap board trunk');
 assert.ok(width(/\.pic-cable\[data-tap\] line:not\(\.pic-hit\):not\(\.pic-plug\)\{stroke-width:([\d.]+)/)>=base.cable,'tap board cable');
});

test('a line label clears the packets that ride its line (no packet crosses a label mid-glide)',()=>{
 // The y of a label's markup.
 const y=s=>+s.match(/y="(-?[\d.]+)"/)[1];
 const plain=y(pic.linkLabel({kind:'plain',label:'Network'},40,100,320,100)),carried=y(pic.linkLabel({kind:'plain',label:'Network'},40,100,320,100,true));
 assert.ok(100-carried>=17-4&&carried<plain,`label 17 px off a carrying line (y ${carried}, plain ${plain})`);
});

test('arrow keys, Replay and a lit hidden part: stepKey, moveFrom and the build rule',()=>{
 const ex={kind:'explore',parts:[{},{},{},{}]},st={kind:'steps',steps:[{},{},{}]};
 assert.equal(pic.stepKey(ex,-1,'ArrowLeft'),3,'Left with no part chosen gives the last part');
 assert.equal(pic.stepKey(ex,-1,'ArrowRight'),0);assert.equal(pic.stepKey(ex,3,'ArrowRight'),0,'parts wrap');assert.equal(pic.stepKey(ex,0,'ArrowLeft'),3);
 assert.equal(pic.stepKey(st,0,'ArrowLeft'),null,'steps stop at the ends');assert.equal(pic.stepKey(st,2,'ArrowRight'),null);assert.equal(pic.stepKey(st,1,'ArrowRight'),2);
 assert.equal(pic.stepKey(st,1,'Enter'),null);
 assert.equal(pic.moveFrom(3,0),null,'a jump back to the start draws fresh');assert.equal(pic.moveFrom(1,2),1);assert.equal(pic.moveFrom(0,0),0);
 const p={kind:'steps',alt:'a',scene:{nodes:[{id:'a',type:'pc',x:60,y:120,label:'A'},{id:'b',type:'pc',x:300,y:120,label:'B'}],links:[{id:'ab',from:'a',to:'b',kind:'plain'}]},
  steps:[{caption:'one',light:['a']},{caption:'two',light:['b'],hide:['b']}]};
 assert.equal(pic.pictureProblem(p),'a step lights a part or line it hides','a lit part the step hides');
 p.steps[1]={caption:'two',light:['a'],hide:['ab'],packets:[{on:'ab',at:0.5,label:'X'}]};
 assert.equal(pic.pictureProblem(p),'a step lights a part or line it hides','a packet on a line the step hides');
 const fr={kind:'steps',alt:'a',scene:{nodes:[{id:'pc',type:'pc',x:60,y:120,label:'PC'},{id:'f',type:'frame',x:150,y:120,segments:[{id:'h',label:'Head',w:40},{id:'d',label:'Data',w:60}]}]},
  steps:[{caption:'one',light:['pc']},{caption:'two',light:['f.h'],hide:['f']}]};
 assert.equal(pic.pictureProblem(fr),'a step lights a part or line it hides','a lit segment of a hidden frame');
});

test('a dashed line starts and ends on a dash, and a dashed group box has no broken seam (fitDash)',()=>{
 for(const len of[7,20,57.3,143,312.9]){const [d,g]=svgKit.fitDash(len,[4,3]).split(' ').map(Number),n=Math.round((len+g)/(d+g));
  assert.ok(Math.abs(n*d+(n-1)*g-len)<0.05,`line ${len}: ${n} dashes of ${d} and ${n-1} gaps of ${g}`);assert.ok(Math.abs(d/g-4/3)<0.01,'keeps the 4:3 shape');}
 for(const len of[180,409.7]){const [d,g]=svgKit.fitDash(len,[6,3],true).split(' ').map(Number),n=Math.round(len/(d+g));assert.ok(Math.abs(n*(d+g)-len)<0.05,`box ${len}`);}
 // Every plain line of every picture carries its own fitted pattern (no fixed CSS pattern is left to end on a gap).
 for(const it of Object.values(readDist('scholar-B3.json').units).flat().filter(it=>it.picture)){const svg=pic.pictureSvg(it.picture,0,{still:true});
  const lines=(svg.match(/<g class="pic-link pic-plain[\s\S]*?<\/g>/g)||[]);for(const g of lines)assert.match(g,/<line x1="[^"]+" y1="[^"]+" x2="[^"]+" y2="[^"]+" stroke-dasharray="[\d.]+ [\d.]+"\/>/,`${it.id}: plain line has a fitted dash`);}
});

test('packetBounds holds every packet of every step',()=>{
 for(const it of Object.values(readDist('scholar-B3.json').units).flat().filter(it=>it.picture)){const p=it.picture,b=pic.packetBounds(p),any=(p.steps||[]).some(x=>(x.packets||[]).length);
  assert.equal(b===null,!any,`${it.id}: a box only when there are packets`);
  if(b)for(let i=0;i<p.steps.length;i++)for(const m of pic.pictureSvg(p,i,{still:true}).matchAll(/<g class="pic-packet[^>]*><rect x="([\d.-]+)" y="([\d.-]+)" width="([\d.]+)"/g)){
   const [x,y,w]=[+m[1],+m[2],+m[3]];assert.ok(x>=b.x-1e-6&&y>=b.y-1e-6&&x+w<=b.r+1e-6&&y+18<=b.b+1e-6,`${it.id} step ${i+1}: packet inside the box`);}}
});
