// Served totals derived from content/** and content/disabled.json so tests compare the built site against
// the authored source of truth without hardcoded question counts.
// Inputs: content/questions/B1..B5.json, content/glossary.json, content/disabled.json.
// Run: imported by the tests; it is not a test itself.
// Network: none. Writes: none. Credentials: none.
import { readFileSync } from 'node:fs';
import { MERGED_CARDS } from '../flashcards.mjs';

const read = rel => JSON.parse(readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8'));
const disabled = read('content/disabled.json');
export const offQuestions = new Set(disabled.questions || []);
export const offCards = new Set([...(disabled.terms || []), ...[...offQuestions].filter(id => /^B\d+-U\d+-Q\d+$/.test(id))]);
export const offEntries = new Set([...(disabled.terms || []), ...(disabled.scholar || [])]);
export const entrylessQuestions = new Set();

const allQuestions = [1, 2, 3, 4, 5].flatMap(b => read(`content/questions/B${b}.json`).questions);
const active = allQuestions.filter(q => !offQuestions.has(q.id));

export const standardIds = active.filter(q => !q.studyMode).map(q => q.id);
export const hardIds = active.filter(q => q.studyMode === 'Hard').map(q => q.id);
export const examIds = active.filter(q => q.studyMode === 'Exam').map(q => q.id);
export const STANDARD = standardIds.length;
export const HARD = hardIds.length;
export const EXAM = examIds.length;
export const SERVED = STANDARD + HARD + EXAM;
export const CARDS = standardIds.filter(id => !offCards.has(id)).length - Object.keys(MERGED_CARDS).filter(id => standardIds.includes(id)).length;
