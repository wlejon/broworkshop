// trains.js — what stops at Thistle Halt, which is nowhere: two platforms, a bridge, the city one way and the sea the other.
import { createService } from '/lib/timetable/service.js';
const every = (from, to, minute) => Array.from({ length: to - from + 1 }, (_, i) => `${from + i}:${minute}`).join(' ');
/** What the sheet says besides. */
export const SAYS = { how: ['find the hour. go right', 'in your colour, row by row,', 'to the first figure: the minutes', 'past the hour your train goes.'], foot: { week: 'but on the 25th and 26th of December and the 1st of January as on a sunday', sunday: 'and on the 25th and 26th of December and the 1st of January' } };
export const service =createService({
    station: 'thistle halt',
    ways: [{ key: 'city', name: 'the city', platform: 1, note: 'from this side', run: 0.5 }, { key: 'sea', name: 'the sea', platform: 2, note: 'over the bridge', run: 1.5 }],
    days: [
        { key: 'week', name: 'monday to saturday', on: [1, 2, 3, 4, 5, 6], city: `5:52 6:22 6:42 7:02 7:22 7:42 8:12 8:42 ${every(9, 15, 42)} 16:12 16:42 17:12 17:42 18:42 19:42 20:42 21:42`, sea: `6:27 7:27 8:27 ${every(9, 14, 27)} 15:27 15:57 16:27 16:47 17:07 17:27 17:47 18:07 18:37 19:27 20:27 21:27 22:34`, through: { city: '10:20 13:20', sea: '9:10 19:12' } },
        { key: 'sunday', name: 'sunday', on: [0], city: '9:42 11:42 13:42 15:42 17:12 18:42 20:12', sea: '9:12 10:12 11:12 13:12 15:12 17:27 19:32', through: { city: '14:20' } },
    ],
    holidays: { '2026-12-25': 'sunday', '2026-12-26': 'sunday', '2027-01-01': 'sunday' },
});
