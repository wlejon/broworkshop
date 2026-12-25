// lib/survey/index.js: asking people well and reading the answers.
//
//   const s = survey(text);                       // a questionnaire, of a text or in code
//   for (const f of judge(s).findings) print(f.sentence, f.remedy);

import { count, listed } from './common.js';
import { readSurvey } from './ask/text.js';
import { checkBranches, makeSurvey } from './ask/survey.js';
import { judgeWording } from './ask/wording.js';
import { checkLength, lengthOf } from './ask/length.js';

export { SurveyError, NONE, OTHER } from './common.js';
export { KINDS, SCALES, makeSurvey, pathOf, settleAnswers, checkAnswer, sayAnswer, questionOf } from './ask/survey.js';
export { readSurvey, writeSurvey } from './ask/text.js';
export { lengthOf, madeUp } from './ask/length.js';
export { Answers, HOW } from './give/answers.js';
export { give, homeAddresses } from './give/server.js';
export { paper, savePaper, typed } from './give/paper.js';
export { draw, forChoices, forDifference, howMany, marginOf } from './sample/sample.js';
export { effective, nonresponse, rake } from './sample/weights.js';
export { table, flat } from './read/tables.js';
export { reliability } from './read/scales.js';
export { offers, ranking } from './read/choices.js';
export { themes } from './read/open.js';
export { read, figureOf, report, saveReport } from './read/report.js';
export { hiddenGroups, promise, scrub } from './give/anonymity.js';

/** A questionnaire of a text (ask/text.js) or of a spec in code (ask/survey.js). */
export const survey = (from) => (typeof from === 'string' ? makeSurvey(readSurvey(from)) : makeSurvey(from));

/**
 * What to mend before anyone is asked: `{ survey, findings, length, ready, sentence }`.
 * A finding is `{ question, kind, severity, words, sentence, remedy }`, worst
 * first; `ready` is true when none is a fault.
 */
export function judge(from) {
    const s = survey(from), length = lengthOf(s), rank = { fault: 0, warning: 1, note: 2 };
    const findings = [...checkLength(s, length), ...judgeWording(s), ...checkBranches(s)].sort((a, b) => rank[a.severity] - rank[b.severity]);
    const n = (severity) => findings.filter((f) => f.severity === severity).length, some = [n('fault') && count(n('fault'), 'fault'), n('warning') && count(n('warning'), 'warning'), n('note') && count(n('note'), 'note')].filter(Boolean);
    return { survey: s, findings, length, ready: !n('fault'), sentence: `${length.sentence} ${some.length ? `There ${findings.length === 1 ? 'is' : 'are'} ${listed(some)} about its words, answers and order.` : 'Nothing was found wrong with its words, answers or order.'}` };
}
