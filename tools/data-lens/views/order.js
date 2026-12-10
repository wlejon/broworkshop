// views/order.js — the order a set of categories has of its own: hours and
// years count up, weekdays and months go round the calendar. Bars of those are
// drawn in that order, where a rush at midnight or a quiet weekend is a shape;
// sorted by height it is scattered. Everything else is ranked by its value.

const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const FULL_DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const FULL_MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const DATE = /^\d{4}-\d{2}(-\d{2})?/;

/** A rank for each key (key -> sortable), or null when these have no order of their own. */
export function ownOrder(keys, kind) {
    if (keys.length < 3 || kind === 'id') return null;
    const words = keys.map((k) => String(k).trim().toLowerCase());
    for (const list of [DAYS, FULL_DAYS, MONTHS, FULL_MONTHS]) {
        if (words.every((w) => list.includes(w))) return (k) => list.indexOf(String(k).trim().toLowerCase());
    }
    if (words.every((w) => w !== '' && Number.isFinite(Number(w)))) return (k) => Number(k);
    if (words.every((w) => DATE.test(w))) return (k) => String(k);
    return null;
}
