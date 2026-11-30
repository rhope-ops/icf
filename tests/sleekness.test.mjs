// Tests for the look and feel rules of the app: flat fills, dialog action rows, back button labels and the SAVE button.
// They read styles.css and the app sources as text; rendered markup is tested in screens.test.mjs.
// Run: node --test site/tests/sleekness.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { appSource, screensSource } from './fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
// Read a file of site/dist as text.
const read=name=>readFileSync(new URL(`../${name}`,import.meta.url),'utf8');
// ui: the app shell plus its screen markup (screensSource: screens.mjs and its screen groups); rendered markup is tested in screens.test.mjs.
const css=read('styles.css'),app=appSource(),ui=app+screensSource();
// The text of a CSS rule with its nested braces; fails the test when the rule is missing.
const block=selector=>{const i=css.indexOf(`\n${selector}{`);assert.ok(i>=0,`missing rule ${selector}`);let d=0;for(let k=css.indexOf('{',i);k<css.length;k++){if(css[k]==='{')d++;else if(css[k]==='}'&&!--d)return css.slice(i,k+1);}};
// The text of a CSS rule up to its first closing brace; fails the test when the rule is missing.
const rule=selector=>{const i=css.indexOf(`\n${selector}{`);assert.ok(i>=0,`missing rule ${selector}`);return css.slice(i,css.indexOf('}',i));};

// 2.0.0 (Proposal C): every fill is flat. The sheet wash and gleam gradients are gone; surfaces use --sheet and
// answer states their own soft fills, from one token set in both themes.
test('flat fills: no gradients; reading surfaces use the sheet; answer states use their soft fills',()=>{
 // Flat fills; the one exception is the prismatic 100% text (the owner, 2026-11-24), inside the .perfect rule only.
 assert.doesNotMatch(css.replace(/\.perfect\{[^\n]*\n/,''),/gradient\(|--wash|--gleam/);
 assert.equal((css.match(/gradient\(/g)||[]).length,1,'one gradient: the 100% shine');
 for(const s of ['.panel','.card','.item','.tag','dialog'])assert.match(block(s),/background:var\(--sheet\)/,s);
 assert.match(block('.item'),/&\.correct\{border-color:var\(--good-quiet-line\);background:var\(--good-quiet\)/,'2.5.3: the quiet look in every mode (the owner, 2026-11-17)');
 assert.match(block('.item'),/&\.wrong\{border-color:var\(--bad-quiet-line\);background:var\(--bad-quiet\)/);
 // The token notes are comments of the source partial (the shipped copy has no comments).
 assert.match(readFileSync(new URL('../styles/00-head.css',import.meta.url),'utf8'),/--shadow: floating menu, dialog, term popover and SAVE toast only/);
 assert.match(css,/& \.back\.pending\{visibility:hidden;animation:none\}/,'2.5.0: a pending why keeps its space but is hidden');assert.match(css,/\.answers:has\(\.back\)\{grid-auto-rows:1fr\}/,'2.5.0: equal tiles on every width');assert.match(css,/\.answers:has\(\.back\)>\.item\{--why-lines:2;min-height:calc\([^}]*@media \(max-width:640px\)\{--why-lines:3;/,'2.9.0: one tile height from question to question (2 why lines wide, 3 on phones)');
});

test('no browser confirm boxes; dialogs keep one action row with Close last, except the exam submit check (Close first)',()=>{
 assert.doesNotMatch(app,/\bconfirm\(/);
 assert.match(app,/function confirmDialog\(/);
 assert.match(app,/row\.insertAdjacentHTML\(closeFirst \? 'afterbegin' : 'beforeend', '<button id="close-dialog" class="dialog-close">Close<\/button>'\)/);
 assert.equal((app.match(/closeFirst:true/g)||[]).length,1,'only the exam submit check puts Close first');
 assert.match(app,/showDialog\('Submit exam'[^]*?closeFirst:true,tone:'violet'/);
});

test('screen back buttons name the destination screen',()=>{
 assert.doesNotMatch(ui,/Back to blocks/);
});

// 2.0.0 (the owner, 2026-11-08): the save box and its set dropdown are replaced by a SAVE button (floppy icon), the same
// size and style as Flag, at the left of the answer tools row.
test('SAVE button: Flag-sized icon button at the left of the tools row; no save box, set dropdown or save-on-leave note',()=>{
 const pres=read('presentation.mjs');
 assert.doesNotMatch(ui,/Saves when/);assert.doesNotMatch(ui,/commitPendingCard/);
 assert.doesNotMatch(ui+css,/save-title|Save card to:|class="save-card|\.save-card|save-long|save-short|q-card-save/);
 assert.match(pres,/class="flag-btn save-btn"/,'SAVE wears the Flag button class');
 assert.match(pres,/DOM order is SAVE, KEY TERMS, SOURCE, FLAG/);assert.match(pres,/\$\{save\}\$\{terms\}\$\{source\}\$\{flag\}/);
 assert.match(block('.flag-btn'),/width:48px;min-height:48px;height:48px/);
 assert.match(app,/Saved as a Flash Card/);
});

test('uniformity pass: one label style, shared mode and pool controls, no hyphen separators',()=>{
 const pres=read('presentation.mjs'),cards=read('flashcards.mjs'),html=read('index.html');
 assert.doesNotMatch(ui+pres,/Correct Answer:|Your Answer:|Explanation:<|No--keep|Learn - Practice/);
 assert.match(ui,/Learn · Practice · Master/);// The footer: the version from diagnostics.mjs and the release date that app.mjs writes, the same in the static page.
 const version=read('diagnostics.mjs').match(/APP_VERSION = '([\d.]+)'/)[1],date=app.match(/v\$\{APP_VERSION\} · (\d{1,2} [A-Z][a-z]{2} \d{4})`/)?.[1];
 assert.ok(date,'app.mjs writes the version and the release date');assert.ok(html.includes(`ICF Companion v${version} · ${date}`),'index.html shows the same version and date');
 // Mode and pool controls are one function each (modeCards, poolSeg, poolKindControl) used by both setup screens
 // (1.2.x: Questions setup passes pool.size; Marked practice passes poolSize).
 assert.equal((ui.match(/modeCards\('(?:mode|practice-mode)',mode\)/g)||[]).length,2);assert.equal((ui.match(/poolSeg\('(?:pool-size|practice-pool)',(?:pool\.size|poolSize),/g)||[]).length,2);
 assert.equal((ui.match(/poolKindControl\(\{kind:/g)||[]).length,2,'one Random/Smart control on both setups');
 assert.doesNotMatch(ui,/flag-action|review-count/);
 assert.match(cards,/<span class="flash-head">/);assert.doesNotMatch(cards+ui,/set-auto">Automatic/);
 // Display face Barlow Condensed (2.0.0), body face Fira Sans Condensed with the system stack as fallback (the owner, 2026-11-24); the step label is nested in .step-head and uses the label style.
 assert.match(block('.step-head'),/& \.num\{[^}]*letter-spacing:\.12em[^}]*text-transform:uppercase/);assert.equal((css.match(/@font-face/g)||[]).length,9);assert.match(css,/--f-display:"Barlow Condensed"/);assert.match(css,/--f-body:"Fira Sans Condensed",system-ui,/);
});

// 2.0.0: one selected-state look everywhere, from the tone tokens: tone border and tone-soft fill (blue by default,
// gold on the Hard card, violet on Exam).
test('selected state: a checked card takes its tone border and soft fill; tones come from data-tone',()=>{
 assert.match(block('.card'),/&:has\(input:checked\)\{border-color:var\(--tone\);background:var\(--tone-soft\)/);
 for(const t of ['blue','violet','gold'])assert.match(css,new RegExp(`\\[data-tone="${t}"\\]\\{--tone:var\\(--${t}\\);--tone-soft:var\\(--${t}-soft\\)\\}`),t);
 assert.match(screensSource(),/data-tone="\$\{m==='Hard'\?'gold':'blue'\}"/,'the Hard mode card is gold');
 assert.doesNotMatch(ui,/title:'All Units'|row\.asked\*100\)\.toFixed/);
});

// 2.0.0: the try/status pill is a neutral tag (no tone), so it is never gold beside the gold Hard badge.
test('status tag is neutral, never gold beside the gold Hard badge',()=>{
 const pres=read('presentation.mjs');
 assert.match(pres,/<span class="tag study-status">\$\{escape\(status\)\}<\/span>/);
 assert.doesNotMatch(css,/\.study-status\{[^}]*gold/);assert.doesNotMatch(pres,/study-status[^"]*" data-tone/);
});
