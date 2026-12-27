// Merrowan: the sheet opens, a place is found, a way is told and drawn, and what lies under the pointer stays there.
//
// Run: bro-headless --grant files,declared demos/merrowan demos/merrowan/tests/test_merrowan.js
import { check, eq, test, done } from '/lib/kit/test.js';
import { shipped, version } from '../keep.js';
const $ = id => document.getElementById(id), m = await (async () => { assert(waitUntil(() => globalThis.merrowan, 60000), 'the sheet opens'); return globalThis.merrowan; })();
const land = () => assert(waitUntil(() => !m.busy(), 20000), 'the flight lands');
const put = (id, value) => { $(id).value = value; $(id).dispatchEvent(new Event('change', { bubbles: true })); };

const of = await version(), own = await Promise.all(['land', 'ways'].map(n => shipped(n, of)));
test('the land and its roads come with the app, as its sources make them', () => { check(own.every(Boolean), 'made/ is of older sources: run tests/remake.js'); });

test('the map is there, and can be moved, while it is made', () => {
  const was = performance.now; performance.now = () => perf.now();   // (the page's clock stands still within a frame here, and the work would never stop for one)
  let frames = 0; const said = new Set(), centre = m.M.WIDE / 2; m.want.per *= 2; m.want.x = centre + 20;
  assert(waitUntil(() => { if (!m.whole) { frames++; said.add($('doing').textContent); } return m.whole; }, 120000), 'the map is made'); performance.now = was;
  check(frames > 25 && said.size > 3, `it is seen as it is made: ${frames} frames, ${said.size} stages`);
  check(Math.abs(m.now.x - centre - 20) < 0.01, 'and went where it was moved to'); advanceTime(1000); m.fly(m.M.WIDE / 2, m.M.HIGH / 2, 6); land();
});

test('the whole country, then one place', () => {
  check(!$('ask').hidden && !$('foot').hidden, 'the panels are there');
  const p = m.M.P[3]; put('from', p.name); land();
  check(Math.hypot(m.now.x - p.x, m.now.y - p.y) < 0.01, 'it flies to the place asked for');
  put('from', 'Nowhere at all'); check($('answer').textContent.includes('There is no'), 'a place that is not there is said not to be');
});

test('the way between two towns', () => {
  put('from', 'Farringate'); put('to', 'Roskelbridge'); land();
  check(/^\d+ km, .*min/.test($('answer').textContent), $('answer').textContent);
});

test('the wheel zooms about the pointer', () => {
  const at = () => [m.now.x + (500 - innerWidth / 2) / m.now.per, m.now.y + (300 - innerHeight / 2) / m.now.per], was = at(), per = m.now.per;
  $('ink').dispatchEvent(new WheelEvent('wheel', { clientX: 500, clientY: 300, deltaY: -400, bubbles: true, cancelable: true }));
  assert(waitUntil(() => Math.abs(m.now.per - m.want.per) < 1e-6 * m.want.per, 10000), 'the zoom settles');
  const is = at(); check(m.now.per > per * 1.5, 'nearer'); check(Math.hypot(is[0] - was[0], is[1] - was[1]) * m.now.per < 1, 'and the same spot under the pointer');
});

test('names that are in stay in', () => {
  let gone = 0; for (const n of m.V.names.all) { if (n.until) continue; let was = 0; for (let s = 6; s < 700; s *= 1.05) { const k = m.V.names.shown(n, s); if (k < was - 1e-9) gone++; was = k; } }
  eq(gone, 0, 'none goes out again');
});
done();
