// What flat shapes of gouache promise (paper.js's flat, painting.js, flat.js), and a wet street (wet.js).
//
// Run: bro-headless --grant files,declared lib-tests lib-tests/test_flat.js
import { createPainting, openPainting } from '/lib/paint/painting.js';
import { flats, light, shown } from '/lib/paint/flat.js';
import { standing, wetPlace } from '/lib/paint/wet.js';
import { box, camera, ellipse } from '/lib/paint/plan.js';
import { labOf } from '/lib/paint/palette.js';

let failed = 0;
const check = (ok, what, seen) => { if (!ok) failed++; console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${what}${ok ? '' : ': ' + JSON.stringify(seen)}`); };
const hexAt = (im, x, y) => { const s = [0, 0, 0]; for (let j = -3; j < 4; j++) for (let i = -3; i < 4; i++) for (let e = 0; e < 3; e++) s[e] += im.data[((y + j) * im.width + x + i) * 4 + e]; return '#' + s.map((v) => Math.round(v / 49).toString(16).padStart(2, '0')).join(''); };
const off = (a, b) => { const p = labOf(a), q = labOf(b); return Math.hypot(...p.map((v, i) => v - q[i])); };
const sheet = { width: 300, height: 200, palette: ['ochre', 'vermilion', 'ultramarine', 'phthalo', 'black', 'white'], keeps: 0 };

// One shape, laid once, hides what is under it.
{
    const p = await createPainting(sheet);
    p.flat(box(-5, -5, 160, 210), '#23262c'); p.flat(box(155, -5, 160, 210), '#ece4d0'); p.flat(box(60, 50, 180, 100), '#b86a42');
    const im = p.image(), [a, b] = [hexAt(im, 100, 100), hexAt(im, 200, 100)], far = p.mix('#b86a42').color;
    check(off(a, b) < 0.035 && off(a, far) < 0.07, 'light or dark under it, it is the same colour', [a, b, far]);
    check(off(hexAt(im, 30, 100), '#23262c') < 0.09 && off(hexAt(im, 270, 100), '#ece4d0') < 0.06, 'and it stays inside its outline', [hexAt(im, 30, 100), hexAt(im, 270, 100)]);
    p.flat(ellipse(150, 100, 40, 40), '#e8e0d0', { tone: (x) => (x < 150 ? 0.9 : 0.1), crisp: true });
    const cut = p.image(); check(off(hexAt(cut, 135, 100), '#e8e0d0') < 0.08 && off(hexAt(cut, 165, 100), a) < 0.02, 'with a tone and `crisp` it is a shape within the outline', [hexAt(cut, 135, 100), hexAt(cut, 165, 100)]);
    const again = await openPainting(p.save()), im2 = again.image(); let most = 0; for (let i = 0; i < cut.data.length; i++) most = Math.max(most, Math.abs(cut.data[i] - im2.data[i]));
    check(most <= 1, 'kept and opened, it is the same picture', most); p.destroy(); again.destroy();
}

// A picture as a few flat shapes: no thread of a third colour where two meet, nothing where nothing is seen, no edge where the light hardly changes.
{
    const p = await createPainting(sheet), [r, g, b] = ['#3a4a60', '#c9a070', '#7a8a6a'].map((c) => light(c));
    const got = flats(p, (x, y) => (y < 20 ? null : x < 100 ? r : x < 200 ? g : b), [0, 0, 300, 200], { n: 5, smooth: 4, ragged: 0 }), im = p.image();
    check(got.colors.length === 3, 'as many mixtures as there are colours', got.colors);
    let thread = 0; for (const [x, c, d] of [[100, got.colors.find((c) => off(c, '#3a4a60') < 0.03), '#c9a070'], [200, '#c9a070', '#7a8a6a']]) for (let y = 40; y < 180; y += 4) for (let i = -4; i < 5; i++) { const k = (y * im.width + x + i) * 4, L = labOf([im.data[k], im.data[k + 1], im.data[k + 2]])[0], [lo, hi] = [labOf(c)[0], labOf(d)[0]].sort((m, n) => m - n); thread = Math.max(thread, lo - L, L - hi); }
    check(thread < 0.09, 'where two meet there is no thread of another', thread);
    check(off(hexAt(im, 150, 8), hexAt(im, 60, 8)) < 0.02 && labOf(hexAt(im, 150, 8))[0] > 0.9, 'nothing is laid where nothing is seen', hexAt(im, 150, 8)); p.destroy();
    const q = await createPainting(sheet), soft = flats(q, (x) => light('#707880', 1 + x / 300 * 0.12), [0, 0, 300, 200], { n: 9 }); check(soft.colors.length <= 2, 'and where the light hardly changes there is no edge', soft.colors); q.destroy();
    check(shown([0.5, 0.5, 0.5]) === '#bcbcbc' && labOf(shown([9, 6, 2]))[0] > 0.93 && labOf(shown([9, 6, 2]))[2] > 0.005, 'what is brighter than paper goes to white by way of its colour', [shown([0.5, 0.5, 0.5]), shown([9, 6, 2])]);
}

// A lamp over a wet road.
{
    const cam = camera({ horizon: 100, center: 200, height: 1.6, focal: 400 }), at = [0, 3, 12], [u, v] = cam.at(at), sum = (c) => c[0] + c[1] + c[2];
    const things = (more = []) => [standing({ name: 'lamp', z: 12, outline: ellipse(u, v, 5, 5), color: '#ffd9a0', bright: 4 }), ...more];
    const wet = (rough, more, o = {}) => wetPlace(cam, things(more), { sky: '#303840', lamps: [{ at, color: '#ffd9a0', bright: 0.5, shines: 20 }], own: () => light('#20242a'), rough: () => rough, ...o });
    const reach = (w) => { const dark = sum(w.shone(330, 200)), ys = [], xs = []; for (let y = 104; y < 500; y += 4) if (sum(w.shone(u, y)) > dark + 0.12) ys.push(y); for (let x = u - 100; x < u + 100; x += 2) if (sum(w.shone(x, 230)) > sum(w.shone(330, 230)) + 0.12) xs.push(x); return [ys.length * 4, xs.length * 2]; };
    const [still, rain] = [wet(0.004), wet(0.1)].map(reach);
    check(rain[0] > still[0] * 2 && rain[0] > rain[1] * 4, 'a light stands long in a wet road, and narrow; in still water it is a spot', { still, rain });
    // The mirror: as far under its foot as it is above.
    const foot = cam.at([0, 0, 12])[1], w = wet(0.004); let best = 0, where = 0; for (let y = foot + 5; y < 420; y += 1) { const l = sum(w.mirrored(u, y)); if (l > best) { best = l; where = y; } }
    check(Math.abs(where - (2 * foot - v)) < 9, 'in still water it is as far down as the lamp is up', [where, 2 * foot - v]);
    const wall = standing({ name: 'wall', z: 8, outline: box(150, -200, 100, 340), color: '#101214' }), hid = wet(0.1, [wall]);
    check(sum(hid.shone(u, 260)) < sum(wet(0.1).shone(u, 260)) * 0.6 && hid.stands(u, 0) === 'wall', 'what stands before the lamp hides it from the ground too', [sum(hid.shone(u, 260)), sum(wet(0.1).shone(u, 260))]);
    const far = (z) => wetPlace(cam, [standing({ z, outline: box(0, 0, 50, 90), color: '#000000' })], { sky: '#8090a0', clear: 20 }).seen(20, 50);
    check(sum(far(60)) > sum(far(8)) * 2 && sum(far(60)) < sum(light('#8090a0')), 'far things go off into the air', [far(8), far(60)]);
    // A wall that runs away: before the tram at one end, behind it at the other.
    const side = standing({ name: 'side', z: (x) => (x > 200 ? 400 * 3 / (x - 200) : 1e4), box: [200, 0, 200, 200], at: () => light('#ff0000') }), tram = standing({ name: 'tram', z: 12, outline: box(210, 40, 160, 80), color: '#00ff00' }), s = wetPlace(cam, [side, tram], { sky: '#000000' });
    check(s.stands(230, 80) === 'tram' && s.stands(340, 80) === 'side', 'a wall that runs away is before a thing and behind it', [s.stands(230, 80), s.stands(340, 80)]);
}

console.log(failed ? `RESULT FAIL ${failed}` : 'RESULT PASS');
if (failed) throw new Error(`${failed} failed`);
