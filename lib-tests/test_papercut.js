// lib/papercut: sheets cut as they are drawn, light that goes through and between them, puppets that keep together, a hand that is late.
import { cut, strip } from '/lib/papercut/cut.js';
import { theatre } from '/lib/papercut/theatre.js';
import { led, puppet } from '/lib/papercut/puppet.js';
import { check, done, eq, near, test, throws } from '/lib/kit/test.js';

const card = (more = {}) => cut({ box: [-5, -5, 5, 5], through: 0, curl: 0, draw(g) { g.fillStyle = '#ffffff'; g.fillRect(-5, -5, 10, 10); }, ...more });
const holed = (more = {}) => card({ draw(g) { g.fillStyle = '#ffffff'; g.fillRect(-5, -5, 10, 10); g.out(() => g.disc(0, 0, 2)); }, ...more });
const at = (p, x, y) => { const i = Math.round((p.y1 - y) * p.per) * p.W + Math.round((x - p.x0) * p.per); return p.edge[i]; };

await test('what is filled is paper, what is not is a hole', () => {
    const p = holed(); near(p.area, 100 - Math.PI * 4, 0.6); near(at(p, 0, 0), -2, 0.06, 'the middle of the hole is as far from paper as it is wide'); near(at(p, 3.5, 0), 1.5, 0.08); check(!p.tissue, 'no tissue');
    const up = cut({ box: [0, 0, 4, 8], draw(g) { g.fillStyle = '#fff'; g.fillRect(0, 6, 4, 2); } }); check(at(up, 2, 7) > 0 && at(up, 2, 2) < 0, 'y goes up');
    near(strip(0.4, 6).area, 2.4, 0.5); throws(() => cut({ box: [0, 0, 4, 4], draw() {} }), /nothing is left/); throws(() => cut({ box: [4, 0, 0, 4], draw() {} }), /lower left/);
});

// One looks straight at the middle, from so far that the view is 10 cm high; what is asked is how bright a place is.
const LOOK = { eye: [0, 0, 100], look: [0, 0, 0], fov: 2 * Math.atan(0.05) * 180 / Math.PI, lens: 0, room: [0, 0, 0], glow: 0, corner: 0 }, SIZE = { width: 100, height: 100, samples: 16 };
const seen = (t, scene) => { const { pixels } = t.see({ ...LOOK, ...scene }, SIZE); return (x, y, c = 1) => { let s = 0; for (let b = -2; b <= 2; b++) for (let a = -2; a <= 2; a++) s += pixels[((50 - y * 10 + b | 0) * 100 + (50 + x * 10 + a | 0)) * 4 + c]; return s / 25; }; };

await test('a lamp before a sheet lights it; card behind stays dark, paper lets some through', () => {
    const t = theatre({ card: card(), paper: card({ through: 0.4 }) }, { boards: null }), lamp = (z) => [{ at: [0, 0, z], light: [1, 1, 1] }], one = (of, z) => seen(t, { sheets: [{ of, z: 0 }], lamps: lamp(z) })(0, 0);
    const front = one('card', 10), behind = one('card', -10), through = one('paper', -10); check(front > 100, `lit ${front}`); check(behind < 12, `card from behind ${behind}`); check(through > behind + 30 && through < front, `paper from behind ${through}`); t.destroy();
});

await test('a sheet between throws its shade, and its hole lets the light by', () => {
    const t = theatre({ card: card(), holed: holed() }, { boards: null }), lamp = (x) => [{ at: [x, 0, 20], light: [4, 4, 4], size: 0.1 }], back = { of: 'card', z: -10, size: 2 }, front = { of: 'holed', z: 5 };
    // The card behind, looked at through the hole. From straight before it the lamp shines in by the hole; from 6 cm aside its light falls 6 cm to the other side.
    const middle = (sheets, x) => seen(t, { sheets, lamps: lamp(x) })(0, 0), by = middle([back, front], 0), aside = middle([back, front], 6), open = middle([back], 6);
    check(by > 60, `by the hole ${by}`); check(open > 60, `nothing between ${open}`); check(aside < open / 3, `in the shade ${aside}, without the sheet ${open}`); t.destroy();
});

await test('light goes on from one sheet to the next, and colours it', () => {
    const paint = (c) => card({ draw(g) { g.fillStyle = c; g.fillRect(-5, -5, 10, 10); } }), t = theatre({ paper: card({ through: 0.5 }), wall: card(), red: paint('#ff2010'), blue: paint('#1020ff') }, { boards: null });
    // Thin paper in front, a lamp's light only on the sheet behind it (the wall keeps it from the paper): the paper shows the colour that comes back.
    const back = (of) => { const s = seen(t, { sheets: [{ of, z: -4, size: 3 }, { of: 'wall', z: -1.5, size: 0.5 }, { of: 'paper', z: 0 }], lamps: [{ at: [0, 0, -2], light: [3, 3, 3], size: 0.1 }], open: 3 }); return s(3.5, 0, 0) / (s(3.5, 0, 2) + 1); }; const red = back('red'), blue = back('blue'); check(red > blue * 1.15, `red over blue before red paper ${red.toFixed(2)}, before blue ${blue.toFixed(2)}`); throws(() => t.see({ sheets: [{ of: 'green' }] }), /no piece 'green': paper, wall/);
    throws(() => t.see({ sheets: [], lamps: Array(33).fill({ at: [0, 0, 0], light: [1, 1, 1] }) }), /32 lamps/); t.destroy();
});

const doll = () => puppet({ body: { of: 'b' }, arm: { of: 'a', on: 'body', at: [1, 3] }, lamp: { of: 'l', on: 'arm', at: [2, 0], hangs: 1.5 } });

await test('parts stay on their joints, however it is turned', () => {
    const d = doll(), by = (pose) => Object.fromEntries(d.sheets(pose).map((s) => [s.of, s])); let s = by({ x: 5, y: 1 }); near(s.a.x, 6, 1e-9); near(s.a.y, 4, 1e-9); near(s.l.x, 8, 1e-9);
    s = by({ arm: 90 }); near(s.l.x, 1, 1e-9); near(s.l.y, 5, 1e-9, 'the arm up, the lamp over it'); s = by({ flip: true }); near(s.a.x, -1, 1e-9); near(s.l.x, -3, 1e-9); check(s.a.flip, 'all of it turned over');
    s = by({ turn: 90 }); near(s.a.x, -3, 1e-9); near(s.a.y, 1, 1e-9); const [x, y] = d.spot({ arm: 90 }, 'arm', [2, 0]); near(x, 1, 1e-9); near(y, 5, 1e-9);
    throws(() => puppet({ a: { of: 'a', on: 'b', at: [0, 0] } }), /not `on` another/); throws(() => puppet({ a: { of: 'a' }, b: { of: 'b', on: 'c', at: [0, 0] } }), /which is no part/);
});

await test('a hand is late, arrives, and what hangs swings and comes to rest', () => {
    const way = led([[0, { x: 0 }], [1, { x: 0 }], [3, { x: 10, flip: true }], [9, { x: 10 }]], { shake: 0, puppet: doll(), seed: 2 }); near(way(0.5).x, 0, 0.01); near(way(2).x, 5, 1.6); check(way(2).x < 5, 'behind what is wanted'); near(way(5).x, 10, 0.02);
    eq(way(2.5).flip, false); eq(way(3.5).flip, true); let most = 0; for (let t = 1; t < 4; t += 0.02) most = Math.max(most, Math.abs(way(t).lamp)); check(most > 2, `swings ${most.toFixed(1)}`); near(way(9).lamp, 0, 0.5, 'and is still again');
    const steps = led([[0, { x: 0 }], [4, { x: 12 }]], { hop: 0.4, shake: 0 }); let high = 0; for (let t = 0.5; t < 3.5; t += 0.02) high = Math.max(high, steps(t).y); near(high, 0.4, 0.05); throws(() => led([[2, { x: 0 }], [1, { x: 1 }]]), /second 1 comes after 2/);
});

await test('nobody is turned over before it is said', () => { const way = led([[0, { x: 0 }], [2, { flip: true }]], { seconds: 4 }); eq(way(0).flip, false); eq(way(1.9).flip, false); eq(way(2.1).flip, true); });
done();
