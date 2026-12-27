// The page by its real buttons and keys: out, across, a call, back, pause, the end, and again.
const $ = (id) => document.getElementById(id), n = () => page.room.state.night, frames = (k) => { for (let i = 0; i < k; i++) advanceTime(17); flush(); }, key = (t, k) => dispatchEvent(new KeyboardEvent(t, { key: k }));
frames(3); [...$('mates').children][1].click(); frames(5); $('go').click(); frames(6); assert(page.room.state.on && $('start').hidden, 'out'); assert(n().players.filter((p) => p.here).length === 2, 'one mate');
const p = () => n().players[page.room.seat], y = p().y; key('keydown', 'ArrowUp'); frames(60); key('keyup', 'ArrowUp'); assert(p().y < y - 100, 'it walks'); key('keydown', ' '); frames(2); key('keyup', ' '); assert(p().call > 0, 'it calls'); screenshot('/tmp/ashore_1.png');
const x = p().x; key('keydown', 'd'); key('keydown', 'Shift'); frames(20); key('keyup', 'd'); key('keyup', 'Shift'); assert(p().x > x + 90 && p().rest > 0, 'it leaps');
key('keydown', 'Escape'); frames(5); const f = n().f; frames(30); assert(n().f === f && !$('start').hidden, 'alone the sea stops'); $('go').click(); frames(20); assert(n().f > f, 'and goes on');
let seen = false; for (let i = 0; i < 20000 && !n().over; i++) { page.step(0); if (!seen && n().it.does === 'stuck' && n().it.t > 150) { seen = true; frames(2); screenshot('/tmp/ashore_2.png'); } } frames(4); assert(!$('end').hidden && $('who').children.length === 2, 'the end'); screenshot('/tmp/ashore_3.png');
$('again').click(); frames(6); assert($('end').hidden && !n().over && n().f < 60, 'again'); console.log('page: ok');
