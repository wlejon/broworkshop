// Flora Lab: Grow (the worker grows the meadow and the page draws it;
// controls, layers, overlays, time of day), Specimen (a species at full size,
// measured) and Forest (a stand drawn at levels by distance).
// Run: scripts/validate.sh demos/flora-lab
import { check, eq, near, test, done, frames, waitFor, text, clickOn, setValue, shot } from "/lib/kit/test.js";
import { view, layers, diagnostics, triangles } from "/app/grow.js";
import { sky, person } from "/app/stage.js";
import { specimen, measures } from "/app/specimen.js";
import { stand, standStats } from "/app/stand.js";

const packets = (n) => { const want = view.packets + n; waitFor(() => view.packets >= want, n + ' packets', 30000); };

packets(3);

test('the worker grows four plants and the page draws them', () => {
    const t0 = view.stats.simTime;
    packets(4);
    eq(view.stats.plantCount, 4, 'plants');
    check(view.stats.simTime > t0, 'sim time advances');
    check(view.stats.moduleCount > 0, 'modules');
    check(layers.nodes.branches && layers.nodes.foliage, 'tube + scatter nodes');
    check(triangles() > 0, 'triangles counted');
    check(/plants\s*4/.test(text('#growStats')), 'stats: ' + text('#growStats'));
});

test('pause stops the sim, Step advances it once', () => {
    clickOn('#play');
    eq(view.playing, false);
    frames(10);
    const t = view.stats.simTime;
    frames(10);
    eq(view.stats.simTime, t, 'paused');
    clickOn('#step');
    packets(1);
    check(view.stats.simTime > t, 'stepped');
    clickOn('#play');
    eq(view.playing, true);
});

test('+ Seedling adds a plant, Reset returns to four', () => {
    // (A packet the worker sent before it saw the click can arrive after
    // it: wait for the count, not for a number of packets.)
    clickOn('#seed');
    waitFor(() => view.stats.plantCount === 5, 'five plants', 30000);
    clickOn('#reset');
    waitFor(() => view.stats.plantCount === 4, 'four plants', 30000);
    eq(view.stats.plantCount, 4);
});

test('overlays: plant origins and the shadow grid draw wireframes', () => {
    clickOn('#layers input[data-layer="plantOrigins"]');
    clickOn('#layers input[data-layer="shadowGrid"]');
    waitFor(() => view.shadow && view.shadow.length === 16 * 16 * 16, 'shadow snapshot', 30000);
    check(diagnostics.wires.plantOrigins && diagnostics.wires.plantOrigins.visible, 'origins drawn');
    check(view.shadow && view.shadow.length === 16 * 16 * 16, 'shadow snapshot');
    clickOn('#layers input[data-layer="plantOrigins"]');
    clickOn('#layers input[data-layer="shadowGrid"]');
    check(!diagnostics.wires.plantOrigins.visible, 'origins hidden');
});

test('time of day', () => {
    eq(sky.current, 'golden', 'starts at golden hour');
    clickOn('#tod button[data-value="night"]');
    eq(sky.current, 'night');
    eq(sky.emissiveGain, 3.0, 'blooms glow at night');
    frames(5);
    shot('night');
    clickOn('#tod button[data-value="noon"]');
    eq(sky.current, 'noon');
});

test('sliders', () => {
    setValue('#timeScale', 3);
    eq(text('#timeScaleV'), '3.0×');
    setValue('#temp', 5);
    eq(text('#tempV'), '5.0 °C');
});

packets(2);
shot('main');

test('Specimen: a species grown, drawn at its mature height and measured', () => {
    const packetsBefore = view.packets;
    clickOn('#modes [data-tab="specimen"]');
    frames(3);
    eq(specimen.active, true, 'specimen mode');
    eq(view.active, false, 'meadow paused');
    check(!layers.nodes.branches.visible, 'meadow hidden');
    eq(specimen.name, 'oak');
    near(measures().height, 22, 0.2, 'oak drawn at 22 m');
    check(person.visible, 'post shown');
    check(/22\.0 m/.test(text('#measured')), 'measured: ' + text('#measured'));
    frames(10);
    check(view.packets - packetsBefore <= 2, 'the worker idles');
    clickOn('#species button[data-value="redwood"]');
    near(measures().height, 90, 0.5, 'redwood at 90 m');
    clickOn('#species button[data-value="birch"]');
    const leaves = measures().leaves;
    setValue('#leaf', 3);
    check(measures().leaves < leaves, 'bigger leaves, fewer of them');
    setValue('#leaf', 1.5);
    frames(20);
    shot('specimen');
});

test('Forest: a stand at levels by distance; the view and layout change them', () => {
    clickOn('#modes [data-tab="forest"]');
    frames(3);
    eq(specimen.active, false);
    eq(stand.active, true);
    const s = standStats();
    check(s.trees > 300, 'trees: ' + s.trees);
    eq(s.counts.reduce((a, b) => a + b, 0), s.trees, 'every tree at a level');
    check(s.counts[3] > s.counts[0], 'from the edge most trees are far');
    check(!person.visible, 'no post');
    shot('forest');
    clickOn('#views button[data-value="walk"]');
    frames(3);
    const w = standStats();
    check(w.counts[0] > 0 && w.swaps > s.swaps, 'walking in brings near levels: ' + w.counts.join('/'));
    shot('forest-walk');
    setValue('#half', 100);
    document.getElementById('half').dispatchEvent(new Event('change'));
    frames(2);
    check(standStats().trees < s.trees / 2, 'a smaller stand: ' + standStats().trees);
    clickOn('#views button[data-value="above"]');
    frames(3);
    shot('forest-above');
});

test('back to Grow: the meadow shows and grows again', () => {
    clickOn('#modes [data-tab="grow"]');
    eq(stand.active, false);
    check(stand.lod === null, 'stand cleared');
    eq(view.active, true);
    check(layers.nodes.branches.visible, 'meadow shown');
    const t = view.stats.simTime;
    packets(3);
    check(view.stats.simTime > t, 'growing');
});

done('flora-lab');
