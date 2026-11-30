// Synthetic test data only. Never served or included by the asset builder.
// Inputs: none (and the app source files for appSource and screensSource). Outputs: synthetic questions, pools, blocks and a seeded random source.
// Run: imported by the tests; it is not a test itself.
// Network: none.
// Writes: none.
// Credentials: none.
import { readFileSync, existsSync } from 'node:fs';
import { catalogFromGlossary } from '../flashcards.mjs';
import { mergeBlockQuestions, validateBank } from '../storage.mjs';
// What a tile shows: its markup without the pending whys, which hold the tile height but stay hidden (2.5.0).
export const shown = html => html.replace(/<span class="back pending"><em>[^<]*<\/em><\/span>/g, '');
// A synthetic question with four answers, for the given number, units and source group.
export const makeQuestion = (i, units = [1], sourceGroup = 'slides') => ({
  id: `TEST-${i}`,block:4,units,stem:`Synthetic choice ${i}?`,keywords:[{text:'choice',start:10,end:16}],
  difficulty:'Medium',sourceGroup,requiresDiagram:false,
  answers:[1,2,3,4].map(n=>({id:`TEST-${i}-A${n}`,text:`Synthetic ${n}`,rationale:`Test rationale ${n}`})),
  correctAnswerId:`TEST-${i}-A1`,testing:{status:'pending_player_testing',notice:'Testing pending · no concern identified',
    distinctness_assessment:{overlap_confidence:'low',retention_decision:'development_candidate'},
    quality_assessment:{status:'no_concern_identified',confidence:'medium',reason:'Synthetic assessment',concerns:[]}}
});
// A list of n synthetic questions.
export const pool = n => Array.from({length:n},(_,i)=>makeQuestion(i+1));
// A seeded random source: the same seed always gives the same numbers from 0 up to but not including 1.
export function seeded(seed=123) {return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};}

export const blocks = [{id:4,title:"Synthetic block",units:Array.from({length:8},(_,i)=>({id:i+1,title:`Unit ${i+1}`}))}];

// The app's UI code is app.mjs plus the modules it was split into (app-code split, 2026-11-20). Tests that read the
// app's source text read all of it: app.mjs first, then each module in this order.
export const APP_MODULES = ['app.mjs', 'app-state.mjs', 'settings.mjs', 'features.mjs', 'session.mjs', 'cards-ui.mjs', 'nav.mjs', 'flags.mjs', 'setup-ui.mjs', 'study-ui.mjs', 'scholar-ui.mjs', 'glossary-ui.mjs', 'exam-ui.mjs', 'data-load.mjs'];
/** The source text of the app's UI code, every module of APP_MODULES joined with a newline.
 * @returns {string} the text */
export function appSource() {
  return APP_MODULES.map(name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')).join('\n');
}
// The screen markup is screens.mjs plus the screen groups it re-exports (screens split, 2026-11-20). Tests that read
// the screen source text read all of it, in this order.
export const SCREEN_MODULES = ['screens.mjs', 'screens-scholar.mjs', 'screens-exam.mjs', 'screens-setup.mjs', 'screens-glossary.mjs'];
/** The source text of the screen markup, every module of SCREEN_MODULES joined with a newline.
 * @returns {string} the text */
export function screensSource() {
  return SCREEN_MODULES.map(name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8')).join('\n');
}
// The flash card catalog derived in memory from site/dist/glossary.json: the second input of previewCards.
export const CATALOG = catalogFromGlossary(JSON.parse(readFileSync(new URL('../glossary.json', import.meta.url), 'utf8')));
/** Load and validate the full served bank (compact questions.json + all per-block questions-B<n>.json files).
 * @returns {object} the merged bank */
export function loadBank() {
  const bank = validateBank(JSON.parse(readFileSync(new URL('../questions.json', import.meta.url), 'utf8')));
  for (const b of bank.blocks) {
    const url = new URL(`../questions-B${b.id}.json`, import.meta.url);
    if (existsSync(url)) mergeBlockQuestions(bank, JSON.parse(readFileSync(url, 'utf8')));
  }
  return bank;
}
