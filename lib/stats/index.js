// lib/stats — questions of a table, answered in a sentence, with the size of the
// effect, what the method takes for granted, and a figure.
//
//   import { compare, regress, mixed, related, power } from '/lib/stats/index.js';
//
//   const a = compare(plants, 'weight ~ treatment');
//   print(a.sentence);                  // what is found, or that it is not settled
//   print(a.text);                      // with effect, cautions, method, assumptions
//   document.body.append(a.figure().element);
//
// README.md has the whole of it. The tests and models themselves are lib/frame's.

export { Answer, Refusal } from './answer.js';
export { compare, levene } from './groups.js';
export { regress } from './models.js';
export { mixed } from './mixed.js';
export { resample } from './resample.js';
export { power } from './power.js';
export { related, strengthIn } from './related.js';
export { noncentralChi2, noncentralF, noncentralT, studentizedRange } from './distributions.js';
