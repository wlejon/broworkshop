// The next keeper is woken only when all who climb want it, is tougher, and leaves two charms and
// room for a third; and what somebody chose to climb on stays chosen.
import { game, send, daring, placesFor, DARE, PICK, SEATS } from '/app/rules.js';
import { view } from '/app/main.js';

const none = Array(SEATS).fill(null), held = [2, 2, 0, 0], id = (c, n, k = 0) => k * 36 + c * 9 + n - 1;
const spoils = (people = 2) => {
    const s = game.begin(5); for (let i = 0; i < people; i++) game.sit(s, i, 'p' + i, null);
    s.floor = 4; s.phase = 'spoils'; s.offer = ['dawn', 'choir', 'flint']; s.us.light = 20;
    s.table = [[0, 1, 2].map((c) => id(c, 3)), [0, 1, 2].map((c) => id(c, 5)), [0, 1, 2].map((c) => id(c, 7)), [0, 1, 2].map((c) => id(c, 9))]; s.carry = [0, 1]; s.whose = [-1, -1];
    for (const p of s.seats) { p.took = ''; p.dares = false; p.late = false; }
    return s;
};
const both = (s, a, b) => game.step(s, held, [a, b, null, null]);

let s = spoils();
both(s, [DARE, 1], null); assert(!daring(s), 'one alone wakes nobody');
both(s, [PICK, 0, 0], [PICK, 0, 0]); assert(s.floor === 5 && !s.keeper.woken, 'and climbs on as ever');
const plain = s.keeper;
s = spoils(); both(s, [DARE, 1], [DARE, 1]); both(s, [PICK, 0, 0], [PICK, 0, 0]);
assert(s.keeper.woken && s.keeper.full > plain.full && s.keeper.might > plain.might, `all of them do: ${plain.full}/${plain.might} -> ${s.keeper.full}/${s.keeper.might}`);
const room = placesFor(s);
s.keeper.life = 1; s.us.light = 30; s.keeper.might = 0; s.keeper.habits = [];
s.table = [[id(0, 1), id(0, 2), id(0, 3)]]; s.started = [];
for (const p of s.seats) p.ready = true;
for (let i = 0; i < 1500 && s.phase !== 'spoils'; i++) game.step(s, held, none);
assert(s.phase === 'spoils' && s.twice === 1 && s.us.light <= 30 && placesFor(s) === room + 1 && s.offer.length === 4, 'beaten it leaves two charms, room and more to choose from');
assert(!s.seats[0].dares, 'and one is asked anew');
const floor = s.floor, had = s.charms.length;
both(s, [PICK, 0, 0], [PICK, 0, 0]); assert(s.phase === 'spoils' && s.floor === floor && s.charms.length === had + 1 && !s.seats[0].took, 'the first charm, and one is asked for the second');
both(s, [PICK, 0, 0], [PICK, 0, 0]); assert(s.phase === 'plan' && s.floor === floor + 1 && s.charms.length === had + 2, 'then up it goes');

s = spoils();
send(s, 0, id(0, 7), 1); send(s, 0, id(0, 9), 1);
assert(s.carry.join() === '2,3', 'what nobody chose gives way');
assert(!send(s, 1, id(0, 9), 2) && s.carry.join() === '2,3', 'the other cannot send it home');
assert(send(s, 1, id(0, 3), 1) && s.carry.join() === '2,0', 'but has a place of their own');
assert(!send(s, 0, id(0, 5), 1) === false && s.carry.includes(0), 'nor does the first take that one: ' + s.carry);
s.seats[1].in = false;
assert(send(s, 0, id(0, 3), 2), 'who has gone holds nothing');

const page = (ms) => { for (let t = 0; t < ms; t += 50) { advanceTime(50); flush(); } };
view.alone(12, 0); page(800);
Object.assign(view.s, { floor: 3, phase: 'spoils', offer: ['dawn'] }); page(3500);
document.querySelector('#over .dare').click(); page(300);
assert(view.s.seats[0].dares && document.querySelector('#over .dare.on'), 'a click says that one wants it');
// The second of two charms may be the one that stands where the first stood.
{
    const { view } = await import('/app/main.js'), go = (ms) => { for (let k = 0; k < ms; k += 16) advanceTime(16); };
    view.party(false); view.alone(31, 0); go(600);
    const v = view.s; Object.assign(v.keeper, { woken: true, life: 1, full: 30, might: 1 }); go(100);
    document.querySelector('#ready').click(); assert(waitUntil(() => view.s.phase === 'spoils' && view.s.twice === 1), 'two charms to come'); go(3000);
    const third = () => document.querySelectorAll('#over .offer button')[2], climb = () => document.querySelector('#over .go');
    third().click(); go(100); assert(!climb().disabled, 'the first is chosen'); climb().click(); go(300);
    assert(view.s.phase === 'spoils' && view.s.charms.length === 1 && climb().disabled, 'then one is asked for the second');
    third().click(); go(100); assert(!climb().disabled && third().className.includes('on'), 'and may click the same place');
}
console.log('PASS dare');