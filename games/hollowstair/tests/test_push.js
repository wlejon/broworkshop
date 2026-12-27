// The last points of a keeper are pushed over for light, where there is light enough.
import { turn, PUSH, PUSH_COST } from '/app/beats.js';

const id = (colour, number) => colour * 9 + number - 1, fire = [1, 2, 3].map((n) => id(0, n));
const strike = (life, light = 30) => turn([fire], { floor: 5, habits: [], life, full: 60, might: 10, roll: [0, 0, 0], turn: 0, sore: 0 }, { light, full: 50 }, []);
const dealt = strike(60).dealt;
let t = strike(dealt + PUSH);
assert(t.won && t.pushed === PUSH && t.light === 30 - PUSH * PUSH_COST && t.life === 0, 'the last few are pushed over, for light');
assert(t.beats.at(-1).life === 0 && t.beats.at(-1).light === t.light, 'the last beat shows it');
t = strike(dealt + PUSH + 1);
assert(!t.won && !t.pushed && t.life === PUSH + 1 && t.light === 30, 'one more, and it stands');
t = strike(dealt + PUSH, PUSH * PUSH_COST);
assert(!t.won && !t.pushed && t.light === PUSH * PUSH_COST, 'never for the last of the light');
t = strike(dealt);
assert(t.won && !t.pushed && t.light === 30, 'who falls by itself costs nothing');
console.log('PASS push');
