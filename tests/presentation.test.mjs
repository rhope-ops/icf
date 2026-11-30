// Tests for the answer tiles in site/dist/presentation.mjs: each why is held hidden before feedback, eliminated and
// history tiles, and escaping of authored text.
// Run: node --test site/tests/presentation.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import {answersHtml} from '../presentation.mjs';
import {start,transition} from '../engine.mjs';
import {pool,seeded,shown} from './fixtures.mjs';
const q=pool(1)[0];q.answers.forEach((a,i)=>a.rationale=`unique rationale ${i}`);
test('2.5.0 (the owner, 2026-11-17): each tile holds its why hidden before feedback, then shows it in the same slot; no visible label line',()=>{
 const initial=start([q],{version:'test'});
 // The answer tiles HTML for a state's current appearance; count() counts matches of a pattern in HTML.
 const html=state=>answersHtml(q,state.current,{assisted:true}),count=(h,re)=>(h.match(re)||[]).length;
 assert.equal(count(html(initial),/class="back pending"/g),4,'every why is in place, hidden');assert.equal(count(html(initial),/class="back"/g),0);
 const wrong=transition(initial,{type:'answer',id:q.id+'-A2'});
 assert.equal(count(html(wrong),/class="back"/g),1);assert.equal(count(html(wrong),/sr-only">Incorrect: /g),1);
 const correct=transition(initial,{type:'answer',id:q.correctAnswerId});
 assert.equal(count(html(correct),/class="back pending"/g),0);assert.equal(count(html(correct),/sr-only">Correct: /g),1);
 const revealed=transition(initial,{type:'reveal'});
 assert.equal(count(html(revealed),/sr-only">Answer revealed: /g),1);
 for(const st of [initial,wrong,correct,revealed])assert.doesNotMatch(html(st),/feedback-label/,'the marker and tile colour carry Correct / Incorrect');
 assert.doesNotMatch(html(revealed),/Correct answer revealed/);
});
test('automatic eliminations show only gray disabled fronts until correct selection or reveal',()=>{
 let s=transition(start([q],{version:'test',random:seeded()}),{type:'tick',ms:30000},seeded());
 let html=shown(answersHtml(q,s.current,{assisted:true}));
 assert.match(html,/eliminated/);assert.doesNotMatch(html,/unique rationale|Incorrect|Explanation|<em>/);
 s=transition(s,{type:'answer',id:q.correctAnswerId});html=answersHtml(q,s.current,{assisted:true});
 q.answers.forEach(a=>assert.ok(html.includes(a.rationale)));assert.match(html,/<em>unique rationale/);assert.doesNotMatch(html,/eliminated/);
 const revealed=transition(start([q],{version:'test'}),{type:'tick',ms:60000},seeded());
 html=answersHtml(q,revealed.current,{assisted:true});assert.match(html,/Answer revealed:/);assert.doesNotMatch(html,/try later|Touch again|Incorrect option/);
});
test('manual incorrect explanation is italic and history rendering disables all answer inputs',()=>{
 const s=transition(start([q],{version:'test'}),{type:'answer',id:q.id+'-A2'},seeded());
 const html=shown(answersHtml(q,s.current,{assisted:true}));assert.match(html,/Incorrect: /);assert.match(html,/<em>unique rationale 1<\/em>/);
 assert.doesNotMatch(html,/unique rationale 0|Touch again|Incorrect option/);
 const reviewed=answersHtml(q,s.current,{assisted:true,reviewing:true});assert.equal((reviewed.match(/disabled/g)||[]).length,4);
});
test('authored text is escaped on fronts and explanations',()=>{
 const unsafe=structuredClone(q);unsafe.answers[0].text='<script>bad</script>';unsafe.answers[0].rationale='<img src=x onerror=bad>';
 const s=transition(start([unsafe],{version:'test'}),{type:'answer',id:unsafe.correctAnswerId});
 const html=answersHtml(unsafe,s.current,{assisted:true});assert.doesNotMatch(html,/<script>|<img/);assert.match(html,/&lt;script&gt;/);assert.match(html,/&lt;img/);
});

test('answer review omits unanswered questions and uses bold numbers while retaining chronological retries',async()=>{
 const {answerReviewHtml}=await import('../presentation.mjs');
 const qs=pool(3);let s=start(qs,{version:'test',mode:'Unassisted',random:seeded()});
 s=transition(s,{type:'answer',id:qs[0].id+'-A2'},seeded());
 s=transition(s,{type:'next'},seeded());
 s=transition(s,{type:'end'});
 let html=answerReviewHtml(s,[qs[0].id]);
 assert.match(html,/>Correct answer</);assert.match(html,/>Your answer</);
 // 2.0.0: missed items carry the ✕ after the number (the compact ✓ rows' mark) in a three-column header.
 assert.match(html,/<h3 class="review-head"><strong class="review-number">#01<\/strong><span class="incorrect-label review-mark" aria-hidden="true">✕<\/span><span class="review-stem"><span class="sr-only">Missed on the first try\. <\/span>Synthetic choice 1\?<\/span><\/h3>/);
 // Each Quiz review item carries the SAVE button (from app.mjs) at the left of its tools row.
 const saved=answerReviewHtml(s,[qs[0].id],()=>'',()=>false,null,{save:q=>`<button class="flag-btn save-btn" data-save-card="${q.id}"></button>`});
 assert.match(saved,/<div class="source-row[^"]*"><button class="flag-btn save-btn" data-save-card="TEST-1"><\/button><button type="button" class="flag-btn" data-flag-question="TEST-1"/);
 // 2.0.0: review answers are the quiz answer cards (.item) in their correct or wrong state, ✓ / ✕ in the letter box.
 assert.match(html,/<div class="item correct"><span class="letter" aria-hidden="true">✓<\/span><span class="answer-body"><span class="feedback-label">Correct answer<\/span><span class="answer-text"><span>Synthetic 1<\/span><\/span><em class="review-explanation">Test rationale \d<\/em><\/span><\/div>/);
 assert.match(html,/<div class="item wrong"><span class="letter" aria-hidden="true">✕<\/span><span class="answer-body"><span class="feedback-label">Your answer<\/span><span class="answer-text"><span>Synthetic 2<\/span><\/span><em class="review-explanation">Test rationale \d<\/em><\/span><\/div>/);
 assert.doesNotMatch(html,/review-line/);
 assert.doesNotMatch(html,/<p class="(?:correct|incorrect)-label">/);
 assert.doesNotMatch(html,/Synthetic choice 2|Synthetic choice 3|<ol|<li|No manual attempt/);
 s.attempts.push({...s.attempts[0],answerId:qs[0].correctAnswerId,correct:true});
 s.attempts.push({...s.attempts[0],answerId:qs[0].id+'-A3'});
 html=answerReviewHtml(s);assert.equal((html.match(/>Your answer</g)||[]).length,0);
 // The correct answer appears once; the wrong attempts are numbered in order.
 assert.equal((html.match(/Synthetic 1</g)||[]).length,1);
 assert.match(html,/<span class="feedback-label">1st answer<\/span><span class="answer-text"><span>Synthetic 2<\/span><\/span><em/);
 assert.match(html,/<span class="feedback-label">2nd answer<\/span><span class="answer-text"><span>Synthetic 3<\/span><\/span><em/);
 s.attempts.push({...s.attempts[0],questionId:qs[2].id,answerId:qs[2].correctAnswerId,correct:true});
 html=answerReviewHtml(s);assert.match(html,/<details class="review-item review-compact" data-review-item="TEST-3"><summary><strong class="review-number">#03<\/strong><span class="correct-label" aria-hidden="true">✓<\/span><span class="review-compact-stem">Synthetic choice 3/);
 assert.doesNotMatch(html.slice(html.indexOf('<summary>'),html.indexOf('</summary>')),/flag-btn/);assert.doesNotMatch(html,/<h3 class="review-head"><strong class="review-number">#02/);
 assert.equal(answerReviewHtml(start(qs,{version:'test'})),'');
});

// 2.0.0: .answer-text is a flex box, which drops the space between a text run and a term-link span that starts mid-label
// ("secondaryzone transfer"). Every render wraps the label in one inner span so the text keeps its spaces.
test('answer labels keep the space before a mid-label term link (one inner span in .answer-text)',async()=>{
 const {reviewItem,answersHtml}=await import('../presentation.mjs');
 const linked='Secondary <button type="button" class="term-link" data-term="zone-transfer">zone transfer</button> copy';
 const html=reviewItem('correct','Correct answer',linked);
 const inner=html.match(/<span class="answer-text">([^]*?)<\/span><\/div>/)[1];
 assert.match(inner,/^<span>[^]*<\/span>$/,'one inner span');
 assert.equal(inner.replace(/<[^>]+>/g,''),'Secondary zone transfer copy');
 const qs=pool(1),s=start(qs,{version:'test',mode:'Unassisted',random:seeded()});
 const answers=answersHtml(s.questions.find(q=>q.id===s.current.id)||s.questions[0],s.current,{assisted:false});
 assert.equal((answers.match(/<span class="answer-text"><span>/g)||[]).length,4);
 assert.doesNotMatch(answers,/<span class="answer-text">(?!<span>)/);
});
