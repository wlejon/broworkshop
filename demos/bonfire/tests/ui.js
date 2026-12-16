// ui.js — the control panel, pressed as a player would: each button and the
// wind's direction, and what each did; then a frame of the panel over the fire.
//   bro-headless demos/bonfire demos/bonfire/tests/ui.js -- ui=1 preset=farm
assert(waitUntil(() => globalThis.bonfire && document.querySelectorAll('#winds button').length > 0));
const app = globalThis.bonfire;
const $ = (id) => document.getElementById(id);
const press = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const byText = (sel, text) => [...document.querySelectorAll(sel)].find((b) => b.textContent === text);

assert($('panel').style.display === 'flex', 'the panel shows');
assert(document.querySelectorAll('#presets button').length === 6, 'a button for each fire');

press(byText('#speeds button', '4× faster'));
assert(app.speed === 4, 'time 4× faster');
const t0 = app.t;
advanceTime(1000);
assert(app.t - t0 > 2.5, `4× runs its clock ahead, ${(app.t - t0).toFixed(2)} s in 1`);
press(byText('#speeds button', 'Real time'));
assert(app.speed === 1, 'real time again');

press(byText('#winds button', 'Gusty'));
assert(app.windIndex === 2 && app.windName === 'Gusty', 'Gusty wind');
const dir = $('winddir');
dir.value = '200';
dir.dispatchEvent(new Event('input', { bubbles: true }));
assert(app.windDir === 200, `wind toward 200°, got ${app.windDir}`);
assert(waitUntil(() => Math.hypot(app.wind[0], app.wind[1]) > 0.5), 'the wind blows');
const w = app.wind, toward = (Math.atan2(w[1], w[0]) * 180 / Math.PI + 360) % 360;
assert(Math.abs(toward - 200) < 1, `it blows toward 200°, got ${toward.toFixed(1)}`);

press($('tool-match'));
assert(app.tool === 'match' && $('tool-match').classList.contains('on'), 'the match in hand');
press($('tool-carry'));
assert(app.tool === 'carry', 'back to carrying');

const v0 = { ...app.view, at: [...app.view.at] };
app.view.yaw += 1; app.look();
press($('reset'));
assert(Math.abs(app.view.yaw - v0.yaw) < 1e-6, 'the view back');

press(byText('#presets button', 'Campfire'));
assert(waitUntil(() => app.preset === 'teepee'), 'Campfire loaded');
assert(waitUntil(() => app.fires.power > 2e3), 'and lit');
press(byText('#presets button', 'Farm Bonfire'));
assert(waitUntil(() => app.preset === 'farm'), 'the farm bonfire back');
press($('again'));
assert(waitUntil(() => app.wood.length > 800), 'laid again');
// (The fire's steps run in a worker, on the wall clock: wait for the old
// fire's heat to go, not for a span of frames.)
assert(waitUntil(() => app.fires.power < 5e3, 30000),
       `start over leaves it unlit, ${(app.fires.power / 1e3).toFixed(1)} kW`);
press($('ablaze'));
// (Set ablaze, its heat climbs past 5 MW within half a minute, and the panel reads it.)
assert(waitUntil(() => {
    const m = /([\d.]+) (kW|MW)/.exec($('stats').textContent);
    return m && Number(m[1]) * (m[2] === 'MW' ? 1000 : 1) > 5000;
}, { timeoutMs: 240000, stepMs: 50 }), `the heat read out climbs, got "${$('stats').textContent}"`);
console.log(`stats: ${$('stats').textContent}`);
screenshot('demos/bonfire/tests/out/ui.png');
console.log('ui: every control did what it says');
