// A fault in a game's rules ends that game for everybody at the table, who are told so,
// and not the table: whoever sits down again begins a new one.
// @realtime
const PORT = 29600 + Date.now() % 190;
const until = (what, f) => { const end = Date.now() + 15000; let v; while (!(v = f()) && Date.now() < end) { wallSleep(15); advanceTime(15); } assert(v, what); return v; };
const ask = (w, m = {}) => { let got = null; w.onmessage = (e) => { got = e.data; }; w.postMessage(m); until('an answer to ' + JSON.stringify(m), () => got); return got; };
const table = new Worker('/lib/together/tests/table_worker.js'), player = () => new Worker('/lib/together/tests/player_worker.js');
ask(table, { port: PORT });
const a = player(), b = player();
ask(a, { join: PORT, name: 'Ada' }); ask(b, { join: PORT, name: 'Bo' });
until('two sit there', () => ask(a).seated && ask(b).seated);
ask(a, { say: [40] });
until('and play', () => ask(b).state.sums[0] === 40);
ask(a, { say: [255] });
for (const w of [a, b]) until('each is told', () => /went wrong/.test(ask(w).why));
assert(!ask(a).where && !ask(b).where, 'and nobody is left with a game that cannot go on');
until('the table rests', () => ask(table).state === null);
const { lines, kept } = ask(table);
assert(lines.filter((l) => /^broken: .*a fault in the rules/.test(l)).length === 1, 'it says once why: ' + lines.join('; '));
assert(kept.length === 2, 'what they had is kept');
ask(b, { join: PORT, name: 'Bo' });
until('and a new game begins for whoever comes', () => { const s = ask(b); return s.seated && s.state.who[s.seat] === 'Bo' && s.state.at !== undefined; });
const f = ask(b).state.frame; until('which goes on', () => ask(b).state.frame > f + 20);
console.log('PASS broke');
for (const w of [a, b, table]) w.terminate();
