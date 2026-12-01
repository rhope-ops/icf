// Tests for the theme bootstrap script in index.html (PC light, touch-mobile dark, saved choices, forced colours) and
// for the header mark, icons and stylesheet rules. Runs the page's bootstrap script in a node:vm sandbox.
// Inputs: site/dist/index.html, styles.css and the app sources, read as text.
// Run: node --test site/tests/cosmic-theme.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { appSource } from './fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const bootstrap=html.match(/<script>([\s\S]*?)<\/script>/)[1];
// Run the page's theme bootstrap in a sandbox with a fake saved value, media queries and root element; return what it set.
function boot(saved,dark=false,blocked=false,mobile=false){
 const root={dataset:{},style:{}},meta={content:''};
 const media={matches:dark,addEventListener(type,fn){this.changed=fn;}};
 const device={matches:mobile,addEventListener(type,fn){this.changed=fn;}};
 const context={window:{},document:{documentElement:root,querySelector:()=>meta},matchMedia:query=>query.includes('prefers-color-scheme')?media:device,localStorage:{getItem(){if(blocked)throw Error('blocked');return saved;}}};
 vm.runInNewContext(bootstrap,context);return {root,meta,media,device,theme:context.window.icfTheme};
}
test('first visit defaults to PC light and touch-mobile dark independently of OS preference',()=>{
 for(const dark of [false,true])for(const mobile of [false,true]){
  for(const saved of [null,'invalid','"bad"']){
   const b=boot(saved,dark,false,mobile);assert.equal(b.theme.choice,mobile?'dark':'light');
   assert.equal(b.root.dataset.theme,mobile?'dark':'light');
   assert.equal(b.root.style.colorScheme,mobile?'dark':'light');
   // The exact theme-color value pins the look: scripts/test.sh (a change by hand; ICF_LOOK_WARN=1) prints a WARN line
   // and goes on; scripts/check_project.sh fails on it (option B, the owner, 2026-11-25).
   const color=mobile?'#121C2B':'#FFFFFF';
   if(b.meta.content!==color&&process.env.ICF_LOOK_WARN==='1')console.log(`WARN look test "theme-color": ${b.meta.content}, not ${color}`);
   else assert.equal(b.meta.content,color);
   b.media.matches=!dark;b.media.changed();assert.equal(b.root.dataset.theme,mobile?'dark':'light');
  }
  assert.equal(boot(null,dark,true,mobile).root.dataset.theme,mobile?'dark':'light');
 }
 assert.ok(html.indexOf('<script>')<html.indexOf('rel="stylesheet"'));
});
test('saved choices survive reload and only the selected automatic policy responds to changes',()=>{
 for(const mobile of [false,true])for(const choice of ['dark','light']){
  const b=boot(JSON.stringify(choice),choice==='light',false,mobile);
  assert.equal(b.root.dataset.theme,choice);b.media.changed();b.device.changed?.();assert.equal(b.root.dataset.theme,choice);
  b.theme.set('system');assert.equal(b.root.dataset.theme,choice==='light'?'dark':'light');
 }
 const system=boot('"system"',true);assert.equal(system.theme.choice,'system');assert.equal(system.root.dataset.theme,'dark');
 system.device.matches=true;system.device.changed?.();assert.equal(system.root.dataset.theme,'dark');
 system.media.matches=false;system.media.changed();assert.equal(system.root.dataset.theme,'light');
 for(const mobile of [false,true]){
  const legacy=boot('"device"',!mobile,false,mobile);
  assert.equal(legacy.theme.choice,mobile?'dark':'light');
  legacy.theme.set('bad');assert.equal(legacy.theme.choice,mobile?'dark':'light');
 }
 assert.doesNotMatch(appSource(),/option value="device"/);
});
test('header mark: the ICF/SEC app logo tile (letter-only Epsilon on a rounded square), inline, colours from the stylesheet (2.14.4, the Administrator 2026-11-29, Logo Studies v2.13)',()=>{
 const css=readFileSync(new URL('../styles.css',import.meta.url),'utf8'),html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 const svg=html.slice(html.indexOf('<svg class="mark" id="mark"'),html.indexOf('</svg>',html.indexOf('<svg class="mark" id="mark"'))+6);
 assert.ok(svg.startsWith('<svg class="mark" id="mark" viewBox="0 0 512 512" aria-hidden="true" focusable="false">'),'same slot; the home link carries the name');
 assert.match(html,/<a href="#" id="home" aria-label="ICF Companion home">/);
 for(const part of ['mark-tile','mark-halo','mark-halo-arc','mark-compass','mark-compass-arc','mark-letter-halo','mark-eps'])assert.ok(svg.includes(`class="${part}"`),part);
 assert.equal((svg.match(/<path\b/g)||[]).length,9,'the element tile of the kit: tile, halo (2), halo arc, compass (2), compass arc, letter halo, letter');
 assert.equal((svg.match(/<(circle|rect)\b/g)||[]).length,4,'the compass ball and cap, twice (halo and colour)');
 assert.ok(svg.includes('transform="translate(256 256) scale(1.13) translate(-256 -256)"')&&svg.includes('M 243.67 95.01 L 145.53 303.09')&&svg.includes('M 271.78 126.36 A 36 36 0 0 1 240.22 126.36'),'the geometry of epsilon-app-element-white.svg and epsilon-app-element-blue.svg');
 assert.doesNotMatch(svg,/fill="#|stroke="#|<title>/,'colours come from the stylesheet (forced colours can replace them)');
 assert.doesNotMatch(svg,/<text\b/,'no live text: the epsilon is an outline');
 assert.match(css,/\.mark\{--mark-tile:[^}]*display:block;width:44px;height:44px;flex:0 0 44px;/);
 assert.doesNotMatch(css+html,/mark-rho|mark-gold|mark-beam|mark-dash|mark-frame|mark-stripe|mark-letters|mark-temple|mark-cut|mark-disc|mark-ring|mark-dots|mark-keyline|mark-accent|mark-phrase|mark-eps-edge/,'no dead mark CSS, none of the full mark parts');
 assert.doesNotMatch(css,/@keyframes spin|mark-weave-gap/,'no endless CSS spin');
});

// PARTS: each part's paint rule of styles.css, exactly (the two header-mark tests below).
const PARTS=['.mark-tile{fill:var(--mark-tile);stroke:var(--mark-edge);stroke-width:12}',
 '.mark-halo,.mark-letter-halo{fill:var(--mark-tile);stroke:var(--mark-tile)}','.mark-halo-arc{fill:none;stroke:var(--mark-tile)}',
 '.mark-compass{fill:var(--mark-compass)}','.mark-compass-arc{fill:none;stroke:var(--mark-compass)}',
 '.mark-eps{fill:var(--mark-letter);stroke:var(--mark-letter);stroke-width:18.8;stroke-linejoin:round}'];
// The header mark is the ICF/SEC app logo (the Administrator, 2026-11-29, Logo Studies standard v2.13; ICF 2.14.4): the letter-only Epsilon
// element tile epsilon-app-element-white.svg (blue letter and compass on a white tile with a grey edge) in the light theme and
// epsilon-app-element-blue.svg (white letter, yellow compass, blue tile) in the dark theme (a plain tile in forced colours). The header draws their shapes in the same order, and each theme gives each part its file's colour.
test('header mark is the app logo tile: white tile in light, blue tile in dark',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8'),css=readFileSync(new URL('../styles.css',import.meta.url),'utf8');
 const at=html.indexOf('<svg class="mark" id="mark"'),svg=html.slice(at,html.indexOf('</svg>',at)+6);
 const SKIP=/^(fill|stroke|fill-opacity|class|aria-[a-z]+|data-key|role|id)$/i;
 const shapes=(src,name)=>{const body=src.replace(/<!--[\s\S]*?-->/g,'').slice(src.indexOf('>',src.indexOf('<svg'))+1,src.lastIndexOf('</svg>'));
  const tags=[...body.matchAll(/<([A-Za-z][\w:-]*)((?:\s+[\w:-]+="[^"]*")*)\s*\/?>/g)];
  assert.equal(tags.length,(body.match(/<(?!\/)/g)||[]).length,name+': every element has only k="v" attributes');
  assert.equal((body.match(/<\/[A-Za-z][\w:-]*>/g)||[]).length,(body.match(/<\//g)||[]).length,name+': every end tag is plain');
  return tags.map(([,tag,attrs])=>tag+' '+[...attrs.matchAll(/([\w:-]+)="([^"]*)"/g)]
   .filter(([,k])=>!SKIP.test(k)).map(([,k,v])=>`${k}=${v}`).sort().join(' '));};
 assert.ok(shapes(svg,'header mark').length>=2,'header mark contains tile and letter paths');
 const vars=block=>Object.fromEntries([...block.matchAll(/--mark-([a-z-]+):([^;}]+)/g)].map(([,k,v])=>[k,v.trim().toUpperCase()]));
 const light=vars(css.slice(css.indexOf('.mark{'),css.indexOf('}',css.indexOf('.mark{')))),dark=vars(css.slice(css.indexOf(':root[data-theme="dark"] .mark{')).split('}')[0]);
 assert.deepEqual(light,{tile:'#FFFFFF',letter:'#00308F',compass:'#00539F',edge:'#C9D2DD'},'light theme: white tile, blue letter and compass, grey edge (epsilon-app-element-white)');
 assert.deepEqual(dark,{tile:'#00308F',letter:'#FFFFFF',compass:'#FFCD00',edge:'NONE'},'dark theme: blue tile, white letter, yellow compass (epsilon-app-element-blue)');
 // Each part's paint, exactly: each .mark-* rule must equal its line here, so a changed width (stroke-width:80 for 8) or
 // an added declaration (a transform) fails. The line groups keep each line's own width on the line (20 and 12): their rule
 // sets the colour only.
 const lines=css.split('\n'),marked=lines.filter(line=>/[.#]mark\b/.test(line));
 for(const part of PARTS)assert.equal(lines.filter(line=>line===part).length,1,part);
 // The other lines that name the mark: the two colour rules (.mark and its dark theme) and the forced-colours line.
 // .mark: only --mark-* colours and its box; dark .mark: only colours; forced colours: only fill and stroke, in system colours.
 const others=marked.filter(line=>!PARTS.includes(line));
 assert.equal(others.length,4,'no other CSS line names the mark: '+others.map(line=>line.slice(0,40)).join(' | '));
 const [own,darkRule,forced,hide]=others,noVars=rule=>rule.replace(/--mark-[a-z-]+:[^;}]+;?/g,'');
 assert.equal(noVars(own),'.mark{display:block;width:44px;height:44px;flex:0 0 44px;@media (max-width:640px){width:38px;height:38px;flex-basis:38px}}','.mark box');
 assert.equal(noVars(darkRule),':root[data-theme="dark"] .mark{}','dark .mark: colours only');
 const forcedRules=[...forced.matchAll(/([^{}]+)\{([^{}]*)\}/g)];
 assert.equal(forcedRules.map(([all])=>all).join(''),forced,'forced colours: plain rules');
 assert.equal(hide,'.mark-halo,.mark-halo-arc,.mark-compass,.mark-compass-arc,.mark-letter-halo{display:none}','forced colours: the halo and compass parts are not drawn (a plain tile)');
 assert.equal(forced,'.mark-tile{fill:Canvas;stroke:CanvasText;stroke-width:20}.mark-eps{fill:CanvasText;stroke:CanvasText}','forced colours: the tile in Canvas, the edge and the letter in CanvasText (epsilon-app-hc-black.svg on a light contrast theme)');
 for(const [,sel,decls] of forcedRules){
  assert.match(sel,/^\.mark-[a-z-]+(,\.mark-[a-z-]+)*$/,'forced colours: mark parts only');
  for(const decl of decls.split(';'))assert.match(decl,/^(fill|stroke):(Canvas|CanvasText)$|^stroke-width:20$/,'forced colours: '+sel+' '+decl);
 }
});
// Nothing else may restyle the header mark (fresh review of PR 229, 2026-11-20: CSS that styles the mark without naming it,
// for example svg[id=mark] circle, [class^=mark-] or an escaped .m\61rk-disc, and an inline <style> block, passed the test
// above). This test finds every CSS rule that can select an element of the mark, from the mark's real place in index.html,
// and allows only the mark's own rules and declarations that cannot move, size or repaint a shape; the page elements
// around the mark may not set an inherited paint property. Limits: it reads the one style sheet and the app's source
// text, not the running page: an app selector that is computed, built with + or ${} or run from another element, a DOM
// walk, an inline style the app sets on an element around the mark, a class name the app computes, and effects on the
// page around it that are not inherited paint (for example filter, opacity, zoom, display, clip-path, mask or transform
// on html, body, header or the link) are not seen; the pixel snapshots of scripts/snapshot_walk.mjs see the drawn result.
/**
 * Every style rule with its selector list (nesting resolved), its own declarations and its enclosing at-rules; a nested
 * @media block counts as a rule of its parent's selector. Blocks that hold no style rules (@keyframes, @font-face and
 * the like) are left out.
 * @param {string} src a style sheet
 * @returns {object[]} {sel: selector strings, decls: declaration strings, media: enclosing at-rule preludes}
 */
function cssRules(src) {
 src=src.replace(/\/\*[\s\S]*?\*\//g,'');
 const out=[],stack=[{sel:null,skip:false,media:[],decls:[]}];let buf='',quote=null;
 for(let i=0;i<src.length;i++){
  const c=src[i],top=stack[stack.length-1];
  if(quote){buf+=c;if(c==='\\')buf+=src[++i];else if(c===quote)quote=null;continue;}
  if(c==='"'||c==="'"){quote=c;buf+=c;}
  else if(c==='{'){
   const prelude=buf.trim(),at=prelude.startsWith('@');buf='';
   const skip=top.skip||/^@(-webkit-)?(keyframes|font-face|property|counter-style|page|font-feature-values)\b/.test(prelude);
   const sel=at?top.sel:top.sel?nest(prelude,top.sel):selectorList(prelude);
   const rule={sel,skip,media:at?[...top.media,prelude]:top.media,decls:[]};stack.push(rule);if(sel&&!skip)out.push(rule);
  }else if(c===';'||c==='}'){if(buf.trim())top.decls.push(buf.trim());buf='';if(c==='}')stack.pop();}
  else buf+=c;
 }
 return out.filter(rule=>rule.decls.length);
}
// selectorList: a selector list split at its top-level commas.
function selectorList(list) {
 const out=[];let depth=0,cur='';
 for(const c of list){if(c==='('||c==='[')depth++;else if(c===')'||c===']')depth--;if(c===','&&!depth){out.push(cur.trim());cur='';}else cur+=c;}
 return [...out,cur.trim()];
}
// nest: a nested selector list resolved against its parents (& is the parent; without &, a descendant of it).
const nest=(prelude,parents)=>selectorList(prelude).flatMap(s=>parents.map(p=>s.includes('&')?s.replaceAll('&',`:is(${p})`):`:is(${p}) ${s}`));
// unescape: a CSS name without its escapes (\61 is "a").
const unescape=s=>s.replace(/\\([0-9a-fA-F]{1,6})\s?/g,(_,h)=>String.fromCodePoint(parseInt(h,16))).replace(/\\(.)/g,'$1');
/**
 * A complex selector as its compounds and combinators, left to right.
 * @param {string} sel the selector
 * @returns {string[]} [compound, combinator, compound, ...]; a combinator is ' ', '>', '+' or '~'
 */
function steps(sel) {
 const out=[];let depth=0,cur='',comb='';
 for(let i=0;i<sel.length;i++){
  const c=sel[i];
  if(c==='\\'){const esc=/^\\(?:[0-9a-fA-F]{1,6}\s?|[^]?)/.exec(sel.slice(i))[0];cur+=esc;i+=esc.length-1;continue;}
  if(c==='('||c==='[')depth++;else if(c===')'||c===']')depth--;
  if(!depth&&/[\s>+~]/.test(c)){if(cur){out.push(cur);cur='';comb=' ';}if(!/\s/.test(c))comb=c;continue;}
  if(comb&&out.length&&!cur)out.push(comb);
  comb='';cur+=c;
 }
 if(cur)out.push(cur);
 return out;
}
/**
 * Whether a selector can select an element. Unsure forms count as a match: :not(), :has(), state pseudo-classes, an
 * unknown sibling, attribute tests on <html> (the app sets data-* there) and any form this reader does not parse.
 * @param {string} sel a complex selector
 * @param {object} el {tag, attrs, up, root, any}: up holds the ancestors, nearest first; any is an unknown element
 * @returns {boolean} false only when the selector surely does not select the element
 */
function canSelect(sel,el) {
 const list=steps(sel.trim());
 // from: whether list[0..k] can select element e.
 const from=(k,e)=>{
  if(!compound(list[k],e))return false;
  if(k===0)return true;
  const comb=list[k-1],up=e.up||[];
  if(comb==='+'||comb==='~')return from(k-2,{any:true,up});
  if(comb==='>')return up.length>0&&from(k-2,{...up[0],up:up.slice(1)});
  return up.some((a,i)=>from(k-2,{...a,up:up.slice(i+1)}));
 };
 return from(list.length-1,el);
}
/**
 * Whether one compound selector can select element e (unsure parts count as a match).
 * @param {string} text the compound, for example circle.mark-disc[cx]
 * @param {object} e the element, as for canSelect
 * @returns {boolean} the compound can select it
 */
function compound(text,e) {
 const tokens=[...text.matchAll(/::?[\w-]+(?:\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\))?|\[[^\]]*\]|[.#]?(?:[\w-]|\\[0-9a-fA-F]{1,6}\s?|\\.)+|\*/g)].map(m=>m[0]);
 if(tokens.join('')!==text)return true;
 const classes=(e.attrs?.class||'').split(/\s+/);
 return tokens.every(t=>{
  if(t==='*')return true;
  if(t.startsWith('::'))return false;
  if(/^:(is|where|matches|-webkit-any)\(/i.test(t))return selectorList(t.slice(t.indexOf('(')+1,-1)).some(s=>canSelect(s,e));
  if(e.any||t.startsWith(':')&&!/^:root$/i.test(t))return true;
  if(/^:root$/i.test(t))return Boolean(e.root);
  if(t.startsWith('.'))return classes.includes(unescape(t.slice(1)))||Boolean(e.page&&RUNTIME_CLASSES.has(unescape(t.slice(1))));
  if(t.startsWith('#'))return e.attrs.id===unescape(t.slice(1));
  if(t.startsWith('['))return e.root||attribute(t,e.attrs);
  return unescape(t).toLowerCase()===e.tag.toLowerCase();
 });
}
/**
 * Whether an attribute selector holds for an element's attributes ([a], [a=v], [a~=v], [a|=v], [a^=v], [a$=v], [a*=v]).
 * @param {string} t the selector, for example [class^=mark-]
 * @param {object} attrs the element's attributes
 * @returns {boolean} it holds (a form this reader does not parse counts as true)
 */
function attribute(t,attrs) {
 const m=/^\[\s*((?:[\w-]|\\.)+)\s*(?:([~|^$*]?=)\s*(?:"([^"]*)"|'([^']*)'|([^\s\]]+))\s*([iIsS])?)?\s*\]$/.exec(t);
 if(!m)return true;
 const name=unescape(m[1]).toLowerCase();let have=Object.entries(attrs).find(([k])=>k.toLowerCase()===name)?.[1];
 if(have===undefined)return false;
 if(!m[2])return true;
 let want=unescape(m[3]??m[4]??m[5]);
 if(/i/i.test(m[6]||'')){want=want.toLowerCase();have=have.toLowerCase();}
 return {'=':have===want,'~=':have.split(/\s+/).includes(want),'|=':have===want||have.startsWith(want+'-'),
  '^=':want!==''&&have.startsWith(want),'$=':want!==''&&have.endsWith(want),'*=':want!==''&&have.includes(want)}[m[2]];
}
// APP: the source text of every module in site/dist and the page's inline scripts.
const DIST=new URL('../',import.meta.url);
const APP=readdirSync(DIST).filter(n=>n.endsWith('.mjs')).map(n=>readFileSync(new URL(n,DIST),'utf8')).join('\n')
 +[...readFileSync(new URL('index.html',DIST),'utf8').matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)].map(m=>m[1]).join('\n');
// RUNTIME_CLASSES: every class name the app adds by name (classList.add/toggle/replace, className=), for example
// nav-only on <header>. The page elements around the mark may carry any of them (a computed class name is not seen).
const RUNTIME_CLASSES=new Set([...APP.matchAll(/classList\.(?:add|toggle|replace)\(([^)]*)\)|className\s*=\s*(['"])([^'"]*)\2/g)]
 .flatMap(([,args,,name])=>name!==undefined?name.split(/\s+/):[...args.matchAll(/(['"])([^'"]+)\1/g)].map(m=>m[2])));
// attributesOf: the attributes of one start tag as the HTML parser reads them: names in lower case (CLASS= is class=),
// any quoting, and the first of two same names wins (class="a" class="" is class="a").
const attributesOf=text=>{const out={};
 for(const [,k,x,y,z] of text.matchAll(/([^\s=\/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g))if(!(k.toLowerCase() in out))out[k.toLowerCase()]=x??y??z??'';
 return out;};
/**
 * The elements of the header mark (the svg and everything in it), each with its real ancestors in index.html.
 * @param {string} html the page
 * @returns {object[]} {tag, attrs, up, root}; up holds the ancestors, nearest first; root marks <html>
 */
function markElements(html) {
 const page=html.replace(/<!--[\s\S]*?-->|<script\b[\s\S]*?<\/script>/g,''),stack=[],out=[];let inside=0;
 for(const [whole,end,tag,a] of page.matchAll(/<(\/?)([A-Za-z][\w:-]*)((?:\s+[^\s=\/>]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*\/?>/g)){
  if(end){if(stack.pop()?.mark)inside=0;else if(inside)inside--;continue;}
  const attrs=attributesOf(a);
  const el={tag,attrs,root:tag.toLowerCase()==='html',page:!inside&&!(attrs.id==='mark'&&tag==='svg'),up:[...stack].reverse()},open=!whole.endsWith('/>')&&!/^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i.test(tag);
  if(attrs.id==='mark'&&tag==='svg'){el.mark=true;inside=1;out.push(el);if(open)stack.push(el);continue;}
  if(inside){out.push(el);if(open){stack.push(el);inside++;}}
  else if(open)stack.push(el);
 }
 return out;
}
test('nothing else restyles the header mark: only its own CSS rules, no inline style, no app code (fresh review of PR 229)',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8'),css=readFileSync(new URL('../styles.css',import.meta.url),'utf8');
 const elements=markElements(html);
 assert.equal(elements.length,19,'the svg, the tile path, the group, and the element parts (halo, compass and letter) of the kit tile');
 assert.deepEqual(elements[0].up.map(e=>e.tag),['a','header','body','html'],'the mark sits in the home link of the header');
 assert.doesNotMatch(html,/<style\b|\sstyle\s*=/i,'no inline style block or style attribute in the page');
 // Inside the svg: no paint attribute (the style sheet paints), and each part class once, on its own element.
 const svgText=html.slice(html.indexOf('<svg class="mark" id="mark"'),html.indexOf('</svg>',html.indexOf('<svg class="mark" id="mark"')));
 assert.doesNotMatch(svgText,/\s(fill|stroke|fill-opacity|stroke-opacity|opacity|color|visibility|display|filter|mask|clip-path|marker[\w-]*|paint-order)\s*=/i,'no paint attribute in the mark');
 assert.deepEqual(elements.map(e=>e.attrs.class).filter(Boolean),['mark','mark-tile','mark-halo','mark-halo-arc','mark-compass','mark-compass-arc','mark-letter-halo','mark-eps'],'the part classes, once each, in drawing order');
 const links=[...html.matchAll(/<link\b([^>]*)>/gi)].map(([,a])=>attributesOf(a));
 assert.deepEqual(links.filter(l=>/(^|\s)stylesheet(\s|$)/i.test(l.rel||'')).map(l=>l.href.split('?')[0]),['./styles.css'],'one style sheet');
 assert.doesNotMatch(css,/@import\b/i,'no imported style sheet');
 const app=APP;
 assert.doesNotMatch(app,/#mark\b|getElementById\(\s*['"]mark['"]|\bmark-(tile|halo|halo-arc|compass|compass-arc|letter-halo|eps)\b|['"]\.mark\b/,'no app code names the mark');
 // App selectors on the whole page ($, $$ and document.*, also after a first argument such as the namespace of
 // getElementsByTagNameNS; written out, also in backticks without ${}: a computed
 // selector, one built with + or ${}, or one run on another element is not seen) must not select a part of the mark.
 const selectors=[...app.matchAll(/(?<![\w.])(?:\$\$?|document\.(?:querySelector(?:All)?|getElementsByTagName(?:NS)?|getElementsByClassName))\s*\(\s*(?:(?:(['"`])[^'"`]*\1|[\w$.]+)\s*,\s*)?(['"`])((?:\\.|(?!\2)[^\\])*)\2(?!\s*\+)/g)].filter(([,,,sel])=>!sel.includes('${'))
  .map(([call,,,sel])=>/TagName/.test(call)?sel:/ClassName/.test(call)?sel.trim().split(/\s+/).map(c=>'.'+c).join(''):sel);
 assert.ok(selectors.includes('header')&&selectors.includes('#home'),'the scan reads the app selectors');
 assert.deepEqual(selectors.filter(sel=>selectorList(sel).some(s=>elements.some(e=>canSelect(s,e)))),[],'app code that selects a part of the mark');
 // HARMLESS: declarations of the page-wide rules that reach the mark; none moves, sizes or repaints a shape.
 const HARMLESS=['box-sizing:border-box','outline:3px solid var(--focus)','outline-offset:2px','animation:none!important','transition:none!important',
  'font-variant-numeric:tabular-nums']; // the page-wide digit rule (utilities layer): the mark has no text
 // colours: the declarations set only --mark-* colour variables.
 const colours=decls=>decls.every(d=>/^--mark-[a-z-]+:/.test(d)),forced=['@media (forced-colors:active)'];
 // own: the rule is one of the mark's own rules, or sets only HARMLESS declarations. @layer changes the cascade order
 // only, so it is left out of the comparison; @media is compared exactly.
 const own=rule=>{const sel=rule.sel.join(','),text=`${sel}{${rule.decls.join(';')}}`,box=rule.decls.filter(d=>!/^--mark-/.test(d));
  const media=rule.media.filter(m=>!/^@layer\b/.test(m));
  if(!media.length&&PARTS.includes(text))return true;
  if(sel==='.mark'&&!media.length)return box.join(';')==='display:block;width:44px;height:44px;flex:0 0 44px';
  if(sel==='.mark'&&media.join()==='@media (max-width:640px)')return box.join(';')==='width:38px;height:38px;flex-basis:38px';
  if(sel===':root[data-theme="dark"] .mark'&&!media.length)return colours(rule.decls);
  if(media.join()===forced.join())return rule.sel.every(s=>/^\.mark-[a-z-]+$/.test(s))&&rule.decls.every(d=>/^(fill|stroke):(Canvas|CanvasText)$|^stroke-width:20$|^display:none$/.test(d));
  return rule.decls.every(d=>HARMLESS.includes(d));};
 const reach=cssRules(css).filter(rule=>rule.sel.some(s=>elements.some(e=>canSelect(s,e))));
 assert.ok(reach.length>=PARTS.length+4,'the reader finds the mark rules: '+reach.length);
 const bad=reach.filter(rule=>!own(rule)).map(rule=>`${rule.media.join(' ')} ${rule.sel.join(',')}{${rule.decls.join(';')}}`.trim());
 assert.deepEqual(bad,[],'CSS that can restyle the header mark');
 // The page elements around the mark must not set a paint property that SVG shapes inherit (the disc has no stroke of
 // its own, so header{stroke-width:80} would draw one).
 const around=elements[0].up.map((e,i,up)=>({...e,up:up.slice(i+1)}));
 const inherited=cssRules(css).filter(rule=>rule.sel.some(s=>around.some(e=>canSelect(s,e)))&&rule.decls.some(d=>/^(fill|stroke|paint-order|marker|visibility|clip-rule|shape-rendering|all)\b/i.test(d)));
 assert.deepEqual(inherited.map(rule=>`${rule.sel.join(',')}{${rule.decls.join(';')}}`),[],'an inherited paint property on the page around the mark');
});
test('the theme switch reads "Theme" (the owner, 2026-11-16); screen readers hear "Theme: dark"',()=>{
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/<label class="menu-toggle" for="settings-dark"><span>Theme<span class="sr-only">: dark<\/span><\/span><input type="checkbox" id="settings-dark" role="switch"/);
 assert.doesNotMatch(html,/Dark theme</);
});
