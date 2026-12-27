// Every set there can be has a place of its own, and the place says which it was.
import { placeOf, setOf, PLACES } from '/app/album.js';
import { PIECES, numberOf, colourOf } from '/lib/together/table.js';
const id = (n, k) => { for (let i = 0; i < PIECES; i++) if (numberOf(i) === n && colourOf(i) === k) return i; }, seen = new Set();
for (let p = 0; p < PLACES; p++) { const { kinds, numbers } = setOf(p), ids = numbers.flatMap((n) => kinds.map((k) => id(n, k))); assert(ids.length >= 3 && placeOf(ids) === p, 'place ' + p); seen.add(ids.sort((a, b) => a - b).join()); }
assert(seen.size === PLACES, 'no two alike');
console.log('PASS album: ' + PLACES + ' places');
