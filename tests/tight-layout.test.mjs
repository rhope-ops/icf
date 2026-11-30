// Tests for tight-layout labels in site/dist/presentation.mjs: when the availability note shows, the unit caption of a
// question, and the answer markers.
// Run: node --test site/tests/tight-layout.test.mjs (all tests: node --test site/tests/*.test.mjs).
// Network: none.
// Writes: none (the tests only read files and build objects in memory).
// Credentials: none.
import test from 'node:test';
import assert from 'node:assert/strict';
import {poolShortfall,questionUnitLabel,answersHtml} from '../presentation.mjs';
import {start,transition} from '../engine.mjs';
import {pool} from './fixtures.mjs';
test('availability appears only for shortfalls or an empty selection',()=>{
 assert.equal(poolShortfall(171,30),'');assert.equal(poolShortfall(30,30),'');assert.equal(poolShortfall(10,'all'),'');
 assert.equal(poolShortfall(12,30),'Your selection only has 12 questions.');assert.equal(poolShortfall(1,30),'Your selection only has 1 question.');assert.match(poolShortfall(0,30),/No questions/);
});
test('unit caption resolves names from the question block and all memberships',()=>{
 assert.equal(questionUnitLabel({block:4,units:[1,3]},[{id:4,units:[{id:1,title:'Servers'},{id:3,title:'Active Directory'}]}]),'Unit 1 · Servers / Unit 3 · Active Directory');
});
test('markers reveal no correctness early, then substitute symbols with accessible status and readable rationale',()=>{
 const q=pool(1)[0];let s=start([q],{version:'test'});
 let html=answersHtml(q,s.current,{assisted:true});assert.doesNotMatch(html,/data-marker=|Correct:|Incorrect:/);
 s=transition(s,{type:'answer',id:q.id+'-A2'});html=answersHtml(q,s.current,{assisted:true});assert.match(html,/data-marker="incorrect"/);assert.match(html,/sr-only">Incorrect:/);assert.doesNotMatch(html,/data-marker="correct"/);
 s=transition(s,{type:'answer',id:q.correctAnswerId});html=answersHtml(q,s.current,{assisted:true});assert.equal((html.match(/aria-disabled="true"/g)||[]).length,4);assert.equal((html.match(/data-marker="correct"/g)||[]).length,1);assert.equal((html.match(/data-marker="incorrect"/g)||[]).length,3);q.answers.forEach(a=>assert.ok(html.includes(a.rationale)));assert.doesNotMatch(html,/back pending|feedback-label/);
});
