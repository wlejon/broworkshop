// Pieces written with lib/compose, six short and three longer. Each function gives a new bro.score.Score.

import { whereItFalls } from './choir.js';
import { goatOnTheRoof } from './dance.js';
import { SUBJECT, stairwell } from './fugue.js';
import { windowLate } from './guitar.js';
import { FIRST, PLAN, SECOND, harbourBeforeRain } from './overture.js';
import { tideTable } from './piano.js';
import { assembly } from './quartet.js';
import { sameStreet } from './variations.js';
import { wrongUmbrella } from './winds.js';

export { assembly, goatOnTheRoof, harbourBeforeRain, sameStreet, stairwell, tideTable, whereItFalls, windowLate, wrongUmbrella };
export const PIECES = { tideTable, assembly, wrongUmbrella, whereItFalls, goatOnTheRoof, windowLate, stairwell, sameStreet, harbourBeforeRain };
/** What `review` is to know about them. */
export const MEANT = { stairwell: { fugue: { subject: SUBJECT, key: 'D minor' } }, harbourBeforeRain: { motif: FIRST, sonata: { plan: PLAN, second: SECOND.cut(0, 4) } } };
