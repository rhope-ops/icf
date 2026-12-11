// Screen markup and save-box rules, tested through the pure modules (screens.mjs, flashcards.mjs).
// Click wiring (buttons that change the screen) is checked in a browser by scripts/screen_walk.mjs.
// Inputs: site/dist/questions.json and the screens, flashcards, engine and storage modules.
// Run: node --test site/tests/screens.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import { CATALOG, loadBank, pool, blocks, shown } from './fixtures.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import * as engine from '../engine.mjs';
import * as flashcards from '../flashcards.mjs';
import * as screens from '../screens.mjs';
import {restoreCardSets} from '../flashcards.mjs';
import {readFileSync} from 'node:fs';

// A synthetic bank of n questions.
const bank=(n=3)=>({schema:2,version:'synthetic',blocks,questions:pool(n)});
const emptyStats={schema:1,questions:{},sessions:{}};
// The study screen HTML for a session and bank.
const study=(b,session,extra={})=>screens.studyHtml({session,bank:b,box:null,library:restoreCardSets(),source:()=>'',isFlagged:()=>false,...extra});
// A served Standard question with a card and a Hard item linked to that card, picked from the built data so that disabling
// any one question leaves the tests intact (the owner, 2026-11-17).
const liveBank=loadBank();
const liveCards=new Set(flashcards.previewCards(liveBank.questions, CATALOG).map(c=>c.questionId));
// Block 4 new bank, 2026-11-15: B4-U1-Q038 (Multi-purpose Server card) and its Hard item B4-H-U1-Q024, while served; a live
// pair only when data/publication/disabled.json takes one off.
const [HARD_ID,CARD_ID]=flashcards.HARD_CARD_MAP['B4-H-U1-Q024']==='B4-U1-Q038'&&liveCards.has('B4-U1-Q038')&&liveBank.questions.some(q=>q.id==='B4-H-U1-Q024')?['B4-H-U1-Q024','B4-U1-Q038']:Object.entries(flashcards.HARD_CARD_MAP).find(([h,c])=>/^B4-/.test(c)&&liveCards.has(c)&&liveBank.questions.some(q=>q.id===h));
// Turn the first question of a bank into the test card question, with a review cue.
const cardQuestion=b=>{b.questions[0].id=CARD_ID;b.questions[0].reviewCue='Synthetic memory cue.';return b;};

test('welcome, blocks, setup and mode keep their forms, units, mode restrictions and primary actions',()=>{
 const b=bank();
 let html=screens.welcomeHtml({nickname:'<test>',open:false});
 assert.match(html,/welcome-form/);assert.match(html,/id="welcome"/);assert.match(html,/id="nickname"/);assert.match(html,/value="&lt;test&gt;"/);
 assert.doesNotMatch(html,/id="welcome-resume"/,'no Resume without an open session');
 assert.match(screens.welcomeHtml({nickname:'',open:true}),/id="welcome-resume"/);
 html=screens.blocksHtml({bank:b,nickname:'<test>',open:false,understanding:{},missedReview:null,stats:emptyStats});
 assert.match(html,/block-card/);assert.match(html,/Welcome, &lt;test&gt;/);assert.doesNotMatch(html,/<test>/);assert.match(html,/data-block="4"/);
 assert.match(html,/class="page-head hub-head">[^]*<h1>Choose a block<\/h1><span class="comm-badge" role="img"/,'COMM badge at the right of the Blocks head');
 assert.doesNotMatch(html,/id="resume"|hub-actions/);
 assert.match(html,/data-block="4" class="primary" ><span class="lbl">Mode<svg/,'a block opens the Mode screen');
 // 1.2.x: the old Units step (unitsHtml, study-type radios) became the Mode screen: three study tiles and a separate
 // Exam entry. the 1.2 Scholar tile was removed in 1.2.3, so no fourth tile may come back; the 2.2.0 Scholar is an entry under the tiles (scholar.test.mjs).
 html=screens.studyHubHtml({block:blocks[0]});
 assert.match(html,/<h1>Mode<\/h1>/);
 assert.deepEqual([...html.matchAll(/data-study="(\w+)"/g)].map(m=>m[1]),['questions','cards','drill','glossary']);
 assert.doesNotMatch(html,/[Ss]cholar|name="study-type"/);assert.match(html,/id="exam-open"[^>]*><span class="lbl">Take exam<svg/);
 // Questions setup: help level, units, pool and Dynamic Flash Cards on one screen (the old Mode step folded in).
 const counts={all:'3 questions',units:{1:3}};
 // The questions setup screen HTML for a mode.
 const setup=(mode,extra={})=>screens.questionsSetupHtml({block:blocks[0],mode,units:[1],counts,dynamic:true,pool:{kind:'random',size:30,n:30,empty:''},...extra});
 html=setup('Assisted');
 assert.equal((html.match(/name="unit"/g)||[]).length,8);assert.equal((html.match(/name="pool-size"/g)||[]).length,4);
 assert.deepEqual([...html.matchAll(/name="pool-kind" value="(\w+)"/g)].map(m=>m[1]),['random','smart'],'Smart is a pool choice, not a checkbox');
 for(const mode of ['Assisted','Unassisted','Hard'])assert.ok(html.includes(`name="mode" value="${mode}"`));
 assert.match(html,/name="mode" value="Assisted" checked/);
 assert.match(html,/Harder scenario questions\. No help\./);assert.doesNotMatch(html,/Gamers/);assert.doesNotMatch(html,/value="Flash Card"|card-set-pick|setup-steps/);
 assert.ok(html.indexOf('value="Unassisted"')<html.indexOf('value="Hard"'));assert.match(html,/<label class="card" data-tone="gold"><input type="radio" name="mode" value="Hard"/,'the Hard card wears the gold tone (2.0.0)');
 assert.match(html,/id="dynamic-cards" type="checkbox"[^>]*checked/);assert.match(html,/Automatically save missed questions as flash cards\./);
 assert.ok(html.indexOf('id="pool-kind"')<html.indexOf('id="dynamic-cards"'));
 assert.match(html,/id="back"><span class="lbl"><svg[^]*?<\/svg>Mode<\/span><\/button><button class="primary" id="mode-next"><span class="lbl">Study<svg/,'Back names the destination');
 assert.match(setup('Hard'),/name="mode" value="Hard" checked[^]*<button class="primary" data-tone="gold" id="mode-next">/,'Hard wears the gold Start');
 assert.doesNotMatch(setup('Hard',{dynamic:false}),/id="dynamic-cards" type="checkbox"[^>]*checked/);
 // No unit selected: the note sits at the pool chips.
 assert.match(setup('Assisted',{units:[],pool:{kind:'smart',size:30,n:0,empty:screens.NO_UNITS}}),/name="pool-kind" value="smart" checked[^]*<p class="pool-note">You must select at least 1 unit\.<\/p>/);
 // Exam setup: Back to Mode, then Start exam.
 html=screens.examSetupScreenHtml({blockId:4,examSetup:'<section class="exam-setup"></section>'});
 assert.match(html,/<section class="exam-setup"><\/section><p id="mode-availability"[^]*id="back"><span class="lbl"><svg[^]*?<\/svg>Mode<\/span><\/button><button class="primary" data-tone="violet" id="mode-next"><span class="lbl">Start exam<svg/,'Start exam wears the violet Exam tone (2.0.0)');
 assert.equal(screens.modeAvailability({mode:'Assisted',count:0,poolSize:30}),'');
 assert.equal(screens.modeAvailability({mode:'Hard',count:0,poolSize:30,hardPending:true}),'Hard questions are awaiting review.');
 assert.equal(screens.modeAvailability({mode:'Hard',count:0,poolSize:30}),'No Hard questions match these units.');
 assert.equal(screens.modeAvailability({mode:'Hard',count:12,poolSize:30}),'Your selection only has 12 questions.');
});

test('pool chips: a short selection shows its own count in gold; larger sizes are disabled',()=>{
 const html=screens.poolSeg('pool-size',30,12);
 assert.match(html,/<label class="pool-fit"><input type="radio" name="pool-size" value="30" checked >12<\/label>/);
 assert.match(html,/value="45"  disabled>45/);assert.match(html,/<p class="pool-note">Your selection only has 12 questions\.<\/p>/);
 assert.doesNotMatch(screens.poolSeg('pool-size',30,80),/pool-note|disabled/);
});

test('no unit selected: the note sits at the right of the pool chips, not under the units (Administrator, 2026-11-08)',()=>{
 assert.match(screens.poolSeg('pool-size',30,0,screens.NO_UNITS),/<\/div><p class="pool-note">You must select at least 1 unit\.<\/p><\/div>$/);
 assert.doesNotMatch(screens.poolSeg('pool-size',30,0),/pool-note/);
 assert.doesNotMatch(screens.poolSeg('pool-size',30,80,screens.NO_UNITS),/pool-note/);
});

test('Flash cards setup: saved sets sit above the units, a chosen set dims the units, and Hard-only units have no cards',()=>{
 // 1.2.x: the card setup is its own screen (cardsSetupHtml) reached from the Flash cards tile, not a study-type radio.
 const b=cardQuestion(bank());const catalog=flashcards.previewCards(b.questions, CATALOG);
 let library=restoreCardSets();
 // The cards setup screen HTML for a chosen saved set and units.
 const draw=(pickSetId,units)=>screens.cardsSetupHtml({block:blocks[0],library,pickSetId,catalog,units,counts:{all:'1 cards',units:{}}});
 let html=draw(null,[1]);
 assert.match(html,/<h1>Flash cards<\/h1>/);assert.match(html,/card-set-pick/);assert.doesNotMatch(html,/name="pool-size"|name="mode"/);
 // 2.9.0: no saved card in any block: one line, no set rows (2.0.0 listed both sets, disabled).
 assert.match(html,/card-set-none[^]*No saved cards yet\./);assert.doesNotMatch(html,/name="card-set"/,'2.9.0: with no saved card the sets panel is one line');assert.match(html,/name="unit" value="1" checked/);assert.doesNotMatch(html,/is-dimmed/);
 assert.match(html,/id="back"><span class="lbl"><svg[^]*?<\/svg>Mode<\/span><\/button><button class="primary" id="units-next"><span class="lbl">Study<svg/,'Back names the destination');
 assert.ok(html.indexOf('card-set-pick')<html.indexOf('data-all-units'),'saved sets sit above the units (proposal B)');
 assert.equal(screens.cardCountText({n:catalog.length}),'1 card in this selection.');
 assert.equal(screens.cardCountText({n:0}),'No cards match these units.');
 library=flashcards.addCardToSet(library,flashcards.MANUAL_ID,{questionId:CARD_ID});
 html=draw('manual',[1]);
 assert.match(html,/name="card-set" value="manual" checked/);assert.match(html,/is-dimmed/);assert.match(html,/1 card<\/span>/);
 assert.doesNotMatch(html,/name="unit" value="\d" checked/,'a chosen set clears the units');
 assert.match(screens.cardCountText({pickName:'Manual',n:1}),/Using saved set “Manual”/);
 assert.deepEqual(flashcards.previewCards(b.questions.map(q=>({...q,studyMode:'Hard',difficulty:'Hard'})), CATALOG),[],'Hard-only units supply no cards');
});

test('flash card screen: card count tag, locked mode, SAVE toggle (Manual), cue only after the Hint',()=>{
 const b=cardQuestion(bank());let preview=flashcards.startCards(flashcards.previewCards(b.questions, CATALOG));
 // The flash card screen HTML, saved or not, with an optional message.
 const draw=(saved=false,message='')=>screens.flashScreenHtml({preview,set:null,bank:b,saved,message,source:b.questions[0]});
 let html=draw();
 assert.match(html,/<span class="tag study-status">Card 1 of 1<\/span>/);assert.doesNotMatch(html,/id="countdown"|>Review cue</);assert.match(html,/id="study-mode" disabled/);
 // 2.0.0: no set dropdown; the SAVE button (floppy icon, the Flag button's style) toggles the card in Manual.
 assert.match(html,new RegExp(`<button type="button" class="flag-btn save-btn" id="flash-save" data-save-card="${CARD_ID}" aria-label="Save as a flash card"[^>]*aria-pressed="false">`));
 assert.doesNotMatch(html,/<select|<option|Save to set|card-set/);
 assert.match(draw(true,'Saved as a Flash Card'),/aria-label="Saved as a flash card"[^>]*aria-pressed="true">[^]*role="status">Saved as a Flash Card<\/p>/);
 assert.ok(html.indexOf('id="flash-exit"')<html.indexOf('id="study-mode"'));
 preview=flashcards.moveCards(preview,'hint');html=draw();assert.match(html,/<span class="label">Review cue<\/span>/);
});

test('question screen keeps four answers, progress, history, flags and mode-specific controls',()=>{
 const b=bank();
 for(const mode of ['Assisted','Unassisted','Hard']){
  const qs=b.questions.map(q=>mode==='Hard'?{...q,studyMode:'Hard',difficulty:'Hard'}:q);
  let s=engine.start(qs,{version:b.version,mode});
  let html=study(b,s);
  assert.equal((html.match(/data-answer=/g)||[]).length,4);assert.match(html,/aria-label="Pool questions completed"/);
  for(const id of ['previous','next','end'])assert.ok(html.includes(`id="${id}"`));
  assert.doesNotMatch(html,/source-row|id="flag-question"|>Flag<\/button>/,'before the answer neither Source nor Flag shows');
  if(mode==='Hard'){
   assert.doesNotMatch(html,/id="hint"|id="show-answer"|id="countdown"|<mark>/);
   assert.match(html,/class="small study-mode" data-tone="gold" id="study-mode" disabled>Hard</,'Hard wears the gold badge tone');
  } else {assert.match(html,/id="show-answer"/);assert.doesNotMatch(html,/data-tone="gold" id="study-mode"/);}
  if(mode==='Assisted')assert.match(html,/<span id="countdown" class="countdown sr-only" role="timer" aria-live="off">Next assistance in 20 seconds<\/span>/);
  const q=s.questions[0];s=engine.transition(s,{type:'answer',id:q.answers[1].id});
  // 2.0.0: once the answer is known app.mjs passes the SAVE state ({key, saved}).
  html=study(b,s,{box:{key:q.id,saved:false}});assert.match(html,/class="sr-only">Incorrect:/);assert.doesNotMatch(html,/class="feedback-label"/);
  if(mode!=='Assisted'){assert.ok(html.includes(q.answers[1].rationale));assert.ok(!shown(html).includes(q.answers[0].rationale));assert.match(html,/<div class="source-row no-terms"><button type="button" class="flag-btn save-btn" id="save-question"[^]*?<\/button><p class="excerpt-held"><span class="label">Source · held<span class="held-more"> until review<\/span><\/span><\/p><button type="button" class="flag-btn" id="flag-question"/,'SAVE, then the held Source, then Flag (2.0.0)');assert.doesNotMatch(html,/drop-source|drop-terms/,'a miss holds the Source drop-down and Key terms');}
 }
});

test('answer announcements report only accepted grading and clear on Next',()=>{
 const b=bank();let s=engine.start(b.questions,{version:b.version,mode:'Unassisted'});
 assert.equal(screens.answerAnnouncement({type:'answer'},0,s),null,'a refused tap changes nothing');
 s=engine.transition(s,{type:'answer',id:s.current.id+'-A2'});
 assert.equal(screens.answerAnnouncement({type:'answer'},0,s),'Incorrect. Review the selected answer feedback.');
 s=engine.transition(s,{type:'next'});s=engine.transition(s,{type:'answer',id:s.current.id+'-A1'});
 assert.equal(screens.answerAnnouncement({type:'answer'},1,s),'Correct. Continue with Next.');
 assert.equal(screens.answerAnnouncement({type:'next'},2,s),'');assert.equal(screens.answerAnnouncement({type:'tick'},2,s),null);
});

test('results, local scores, marked review and marked practice keep their actions and answer explanations',()=>{
 const b=bank();let s=engine.start(b.questions,{version:b.version,mode:'Unassisted'});s=engine.transition(s,{type:'answer',id:s.current.id+'-A2'});s=engine.transition(s,{type:'end'});
 let html=screens.resultsHtml({session:s,bank:b,blockId:4,stats:emptyStats,understanding:{},source:()=>'',isFlagged:()=>false});
 assert.match(html,/<h1>Results/);assert.match(html,/<h2>Quiz review/);assert.doesNotMatch(html,/Session complete|Session ended/);assert.match(html,/<p class="label">Latest session results<span class="tag" data-tone="blue">Unassisted<\/span><\/p>/);
 assert.match(html,/class="source-row[^"]*">[^]*?class="flag-btn"[^>]*data-flag-question=/);assert.match(html,/id="again"><span class="lbl"><svg[^]*?<\/svg>Blocks</);assert.match(html,/id="retry-session"/);
 assert.equal((html.match(/class="stat"/g)||[]).length,4);assert.match(html,/id="review-missed">Review missed questions \(1\)/);assert.match(html,/id="retry-missed"><span class="lbl"><svg[^]*?<\/svg>Retry missed only \(1\)<\/span><\/button>/);assert.doesNotMatch(html,/review-empty/);
 const unanswered=engine.transition(engine.start(b.questions,{version:b.version,mode:'Unassisted'}),{type:'end'});
 const emptyResults=screens.resultsHtml({session:unanswered,bank:b,blockId:4,stats:emptyStats,understanding:{},source:()=>'',isFlagged:()=>false});
 assert.match(emptyResults,/<h2>Quiz review<\/h2><p class="muted review-empty">There's nothing here yet\. Answer a question in a session and it shows up here\.<\/p>/);
 assert.doesNotMatch(emptyResults,/id="retry-missed"/,'no Retry missed only button when nothing was missed');
 html=screens.previousAttemptsHtml({bank:b,stats:emptyStats,hasResults:true});
 assert.match(html,/Previous Attempts/);assert.match(html,/id="attempts-back"><span class="lbl"><svg[^]*?<\/svg>Blocks/);// 1.2.x moved Back into the bottom nav row (with Latest session results), after the attempt panels.
 assert.ok(html.lastIndexOf('class="panel attempts-panel"')<html.indexOf('id="attempts-back"'));assert.match(html,/<div class="navrow actions review-toolbar"><button id="attempts-back">[^]*<button id="last-results">Latest session results<\/button><\/div>$/);assert.match(html,/class="panel attempts-panel"/);
 assert.doesNotMatch(html,/All Units/);
 html=screens.missedReviewHtml({bank:b,review:{version:b.version,ids:[b.questions[0].id],index:0},understanding:{},hasResults:true,source:()=>'',isFlagged:()=>false});
 assert.match(html,/Mastered this material/);assert.match(html,/name="understood"/);assert.match(html,/class="source-row[^"]*">[^]*?<button type="button" class="flag-btn" id="review-flag"/);
 // 1.2.x: the exits (Blocks, Latest session results) sit in one row under Back/Next instead of above the sheet.
 assert.doesNotMatch(html,/saves immediately/);
 // 2.1.22 (the owner, 2026-11-10): "Latest session results" no longer makes sense while reviewing questions; only Blocks remains.
 assert.doesNotMatch(html,/last-results|Latest session results/);
 assert.match(html,/<div class="navrow actions review-actions">[^]*<\/div><div class="tool-row review-exit"><button id="leave-review"><span class="lbl"><svg[^]*?<\/svg>Blocks<\/span><\/button><\/div>$/);
 assert.match(html,/class="panel q-sheet review-sheet"><section class="question-focus">/);assert.match(html,/id="review-next" class="primary" disabled>/);
 html=screens.practiceSetupHtml({block:blocks[0],quizScope:'units',units:[],mode:'Unassisted',smart:false,poolSize:'all',available:2,replacing:true});
 assert.match(html,/id="practice-mode"/);assert.match(html,/id="practice-pool-size"/);assert.match(html,/id="practice-confirm"/);assert.match(html,/name="review-unit"/);assert.match(html,/replaces your paused study session/);
 assert.match(screens.practiceSetupHtml({block:blocks[0],quizScope:'all',units:[],mode:'Unassisted',smart:false,poolSize:'all',available:2,replacing:false}),/Marked for review · All 8 units/);
});

test('the question repositions on entry and on Back/Next, never on feedback or timer redraws',()=>{
 // A screen target on the study step for a question and appearance.
 const next=(question,appearance)=>({step:'study',question,appearance});
 assert.equal(screens.repositionStudy({screen:'mode'},next('Q1','1')),true,'entry');
 assert.equal(screens.repositionStudy({screen:'study',question:'Q1',appearance:'1'},next('Q1','1')),false,'feedback or a tick');
 assert.equal(screens.repositionStudy({screen:'study',question:'Q1',appearance:'1'},next('Q2','2')),true,'Next');
 assert.equal(screens.repositionStudy({screen:'study',question:'Q2',appearance:'2'},next('Q2','3')),true,'retry appearance');
 assert.equal(screens.repositionStudy({screen:'study'},{step:'results',question:null}),false);
});

test('mobile positioning discards the old scroll offset and resets every answer scroller',()=>{
 let small=true;const scrolls=[];const tiles=[{scrollTop:70},{scrollTop:20}];
 const win={scrollY:900,matchMedia:()=>({matches:small}),scrollTo:value=>{scrolls.push(value);win.scrollY=value.top;}};
 const question={getBoundingClientRect:()=>({top:420-win.scrollY})},answers={querySelectorAll:()=>tiles};
 const main={querySelector:s=>s==='.question-focus'?question:answers};
 assert.equal(screens.positionQuestion({main,win,headerHeight:80}),true);
 assert.deepEqual(scrolls.map(s=>s.top),[0,328]);assert.ok(scrolls.every(s=>s.behavior==='instant'));assert.deepEqual(tiles.map(t=>t.scrollTop),[0,0]);
 win.scrollY=1200;scrolls.length=0;screens.positionQuestion({main,win,headerHeight:80});assert.equal(scrolls.at(-1).top,328);
 small=false;scrolls.length=0;assert.equal(screens.positionQuestion({main,win,headerHeight:80}),false);assert.equal(scrolls.length,0);
});

// 2.0.0: Dynamic Flash Cards still save a missed question's card to Missed Questions when it resolves; the SAVE button
// writes to Manual on its own (press saves "Saved as a Flash Card", press again removes).
test('Dynamic Flash Cards save a miss to Missed Questions; the SAVE toggle adds and removes the card in Manual',()=>{
 const b=bank();b.questions[0].id=CARD_ID;b.questions[0].reviewCue='Memory cue.';
 const catalog=flashcards.previewCards(b.questions, CATALOG),card=flashcards.cardForQuestion(catalog,CARD_ID);
 let library=restoreCardSets(),box=null;
 const store={library:()=>library,commit:next=>{library=next;return true;},fail:message=>{throw Error(message);}};
 // Open a question screen: save its card the way the app does, and remember the save box.
 const open=(key,missed,dynamic=true)=>box=flashcards.questionSaveBox(store,box,{key,card,missed,dynamic});
 // The set ids with their question ids, for comparing.
 const ids=()=>library.sets.map(s=>[s.id,s.questionIds]);
 open('s:Q1:1',true);
 assert.deepEqual(ids(),[['missed',[CARD_ID]],['manual',[]]],'a missed question saves to Missed Questions, not Manual');
 open('s:Q1:1',true);assert.equal(library.sets[0].questionIds.length,1,'saved once per appearance');
 library=restoreCardSets();open('s:Q1:2',false);assert.deepEqual(ids(),[['missed',[]],['manual',[]]],'a correct answer writes nothing');
 open('s:Q1:3',true,false);assert.deepEqual(ids(),[['missed',[]],['manual',[]]],'option off writes nothing');
 // SAVE toggle: on adds to Manual, off removes; Missed Questions is untouched.
 assert.equal(flashcards.writeSetCard(store,flashcards.MANUAL_ID,card,true),true);assert.ok(flashcards.manualHas(library,card));
 assert.equal(flashcards.writeSetCard(store,flashcards.MANUAL_ID,card,false),true);assert.ok(!flashcards.manualHas(library,card));
 assert.deepEqual(library.sets[0].questionIds,[]);
 // The button shows the Manual state; it appears only once the answer is known.
 const s=engine.start([b.questions[0]],{version:b.version,mode:'Unassisted'}),miss=engine.transition(s,{type:'answer',id:b.questions[0].answers[1].id});
 assert.match(study(b,miss,{box:{key:CARD_ID,saved:true}}),new RegExp(`id="save-question" data-save-card="${CARD_ID}" aria-label="Saved as a flash card"[^>]*aria-pressed="true"`));
 assert.match(study(b,miss,{box:{key:CARD_ID,saved:false}}),/id="save-question"[^>]*aria-pressed="false"/);
 assert.doesNotMatch(study(b,s,{box:null}),/id="save-question"/,'no SAVE before the answer');
 // SAVE sits at the left of the tools row, before Key terms, Source and Flag, with the Flag button's class.
 const html=study(b,miss,{box:{key:CARD_ID,saved:false}}),row=html.slice(html.indexOf('class="source-row'));
 assert.ok(row.indexOf('id="save-question"')<row.indexOf('id="flag-question"'));assert.match(row,/class="flag-btn save-btn" id="save-question"/);
 // A missed Hard question saves its linked normal card.
 assert.equal(flashcards.cardForQuestion(catalog,HARD_ID).questionId,CARD_ID);
 // A failed save reports and changes nothing.
 let failed='';const failing={library:()=>library,commit:()=>{throw Error('Storage full');},fail:m=>{failed=m;}};
 assert.equal(flashcards.writeSetCard(failing,flashcards.MANUAL_ID,card,true),false);assert.equal(failed,'Storage full');assert.ok(!flashcards.manualHas(library,card));
});

test('2.1.8: block figures show Hard in gold and Exams (number of forms) in violet; no Exams cell without forms',()=>{
 const b=bank();
 let html=screens.blocksHtml({bank:b,nickname:'',open:false,understanding:{},missedReview:null,stats:emptyStats});
 assert.match(html,/<div data-tone="gold"><dt>Hard<\/dt>/);
 assert.doesNotMatch(html,/<dt>Exams<\/dt>/,'a block without exam forms has no Exams figure');
 b.examForms={4:{order:['A','B'],forms:{A:[],B:[]}}};
 html=screens.blocksHtml({bank:b,nickname:'',open:false,understanding:{},missedReview:null,stats:emptyStats});
 assert.match(html,/<div data-tone="violet"><dt>Exams<\/dt><dd>2<\/dd><\/div><\/dl>/);
});

test('2.1.8: wide-screen Next centres the sheet and its navigation row under the sticky bars',()=>{
 const c=screens.centredScroll;
 // 1280 x 800, header 64: a 583 px block at 195 (scrollY 84) centres to equal gaps of 76.5 px.
 const y=c({top:195,bottom:778,scrollY:84,coverTop:64,viewHeight:800,maxScroll:238});
 assert.equal(y,Math.round(84+195-(64+(736-583)/2)));
 // Taller than the space: top just under the bars (gap 8).
 assert.equal(c({top:500,bottom:1500,scrollY:0,coverTop:64,viewHeight:800,maxScroll:2000}),428);
 // Clamped to the scroll range at both ends.
 assert.equal(c({top:195,bottom:778,scrollY:84,coverTop:64,viewHeight:800,maxScroll:100}),100);
 assert.equal(c({top:100,bottom:300,scrollY:0,coverTop:64,viewHeight:1440,maxScroll:0}),0);
});

// 2.1.24 (the owner, 2026-11-10, option C): the Blocks screen has one "For Review" box with two labelled groups.
// 2.1.28 (the owner, 2026-11-10): the box shows the open block only; no open block leaves it with its title and one line.
test('Blocks: For Review box holds Marked questions and Past results; Previous Attempts reads History (Administrator, 2026-11-10)',()=>{
 const bank=loadBank();
 const q=bank.questions.find(x=>!x.studyMode);
 const stats={questions:{[q.id]:{asked:1}}};
 const understanding={};
 let html=screens.blocksHtml({bank,nickname:'',open:false,understanding,missedReview:null,stats,examBlock:q.block});
 assert.match(html,/class="panel practice-section for-review" data-review-for="\d+"[^]*<h2>For Review<\/h2>/);
 assert.match(html,/<p class="label">Past results<\/p><button id="exam-results-link">Exam results<\/button><button id="saved-results">History<\/button>/);
 assert.doesNotMatch(html,/hub-actions|Marked for review|Previous Attempts/);
 html=screens.blocksHtml({bank,nickname:'',open:false,understanding,missedReview:null,stats:{questions:{}},examBlock:null});
 assert.match(html,/for-review" data-review-for="\d+"[^]*Nothing marked[^]*No marked questions or results for this block yet\./);
 html=screens.forReviewHtml({bank,block:null,understanding,stats,examBlock:q.block});
 assert.match(html,/for-review is-empty"><div class="step-head"><h2>For Review<\/h2><\/div><p class="muted">Open a block/);
 assert.doesNotMatch(html,/<button/);
});

test('How to use lists every feature in plain lines, and Settings opens it', () => {
  const html=screens.helpHtml();
  for(const t of ['Start','Modes','Random or Smart','After you answer','Flash cards','Marked for review','Exam','Scholar','Flag','Your data'])assert.ok(html.includes(`<strong>${t}</strong>`),t);
  assert.match(html,/30 questions in 60 minutes, no pause\. 21 correct \(70%\) passes\./,'the Exam line matches exam.mjs EXAM');
  const index=readFileSync(new URL('../app.mjs',import.meta.url),'utf8');
  assert.ok(index.indexOf('id="dlg-help"')>0&&index.indexOf('id="dlg-help"')<index.indexOf('id="dlg-reviews"'),'How to use sits above Diagnostics in the Settings menu');
  assert.ok(index.indexOf('id="dlg-reviews"')<index.indexOf('id="offline-status"')&&index.indexOf('id="offline-status"')<index.indexOf('id="offline-fill"')&&index.indexOf('id="refresh-app"')<index.indexOf('id="offline-status"')&&index.indexOf('id="offline-fill"')<index.indexOf('id="dlg-reset"'),'offline controls sit between Diagnostics and Delete Local Data');
});
