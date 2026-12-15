// ui.js — the control panel, pressed as a player would: each button and the
// wind's direction, and what each did; then a frame of the panel over the fire.
//   bro-headless demos/bonfire demos/bonfire/tests/ui.js -- ui=1 preset=brush
assert(waitUntil(() => globalThis.bonfire && document.querySelectorAll('#winds button').length > 0));
const app = globalThis.bonfire;
const $ = (id) => document.getElementById(id);
const press = (el) => el.dispatchEvent(new MouseEvent('click', { bubbles: true }));
const byText = (sel, text) => [...document.querySelectorAll(sel)].find((b) => b.textContent === text);

assert($('panel').style.display === 'flex', 'the panel shows');
assert(document.querySelectorAll('#presets button').length === 5, 'a button for each fire');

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
press(byText('#presets button', 'Brush Pile'));
assert(waitUntil(() => app.preset === 'brush'), 'the brush pile back');
press($('light'));
// (Its heat climbs as it takes, and the panel reads it: past 100 kW.)
assert(waitUntil(() => {
    const m = /([\d.]+) (kW|MW)/.exec($('stats').textContent);
    return m && Number(m[1]) * (m[2] === 'MW' ? 1000 : 1) > 100;
}, { timeoutMs: 240000, stepMs: 50 }), `the heat read out climbs, got "${$('stats').textContent}"`);
console.log(`stats: ${$('stats').textContent}`);
screenshot('demos/bonfire/tests/out/ui.png');
console.log('ui: every control did what it says');
