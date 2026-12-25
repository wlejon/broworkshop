// Five small models, each with one thing to change and a line on how far its answer holds.
import { figure, line } from '/lib/figure/index.js';
import { circle, circuit, compile, component, elasticity, mesh, parts as P, path, replicate } from '/lib/model/index.js';
import { draw, loaded } from '/lib/model/demo/bracket.js';

const WIDTH = 560, HEIGHT = 300, short = (v) => (v === 0 ? '0' : Math.abs(v) < 1e-3 ? v.toExponential(1) : String(+v.toPrecision(3)));

/** A slider, a picture and a note in section `id`; show(value, picture) draws and returns the note. */
function panel(id, { name, min, max, step, value, unit }, show) {
    const host = document.getElementById(id), label = document.createElement('label'), slider = document.createElement('input'), out = document.createElement('span'), picture = document.createElement('div'), note = document.createElement('div');
    Object.assign(slider, { type: 'range', min, max, step, value });
    label.append(name, slider, out);
    out.className = 'value'; picture.className = 'picture';
    host.append(label, picture, note);
    const update = () => {
        const v = Number(slider.value);
        out.textContent = `${v} ${unit}`;
        try { note.textContent = show(v, picture); note.className = 'note'; } catch (e) { note.textContent = e.message; note.className = 'note error'; }
    };
    slider.addEventListener('change', update);
    update();
}
const plot = (picture, rows, spec) => picture.replaceChildren(figure(rows, { width: WIDTH, height: HEIGHT, theme: 'dark', marks: [line()], ...spec }).element);

panel('circuit', { name: 'Capacitor', min: 10, max: 1000, step: 10, value: 220, unit: 'uF' }, (uF, picture) => {
    const run = circuit(`bridge rectifier
        .model d d(is=1e-9 n=1.8 rs=0.05)
        V1 a b sin(0 12 50)
        D1 a out d
        D2 b out d
        D3 0 a d
        D4 0 b d
        C1 out 0 ${uF}u
        R1 out 0 100`).tran({ end: 0.1 });
    const out = run.v('out'), from = run.v('a', 'b'), rows = [];
    run.t.forEach((t, k) => rows.push({ ms: t * 1e3, volts: from[k], which: 'mains' }, { ms: t * 1e3, volts: out[k], which: 'output' }));
    const late = out.filter((_, k) => run.t[k] > 0.06);
    plot(picture, rows, { x: { value: 'ms', label: 'Time (ms)' }, y: { value: 'volts', label: 'Voltage (V)' }, color: 'which' });
    return `Ripple ${short(Math.max(...late) - Math.min(...late))} V. ${run.trust.steps} steps, energy unaccounted for ${short(100 * run.trust.energy.relative)} %.`;
});

const Drive = component('Drive', {
    parts: { goal: P.Step({ t: 0.1, to: 80 }), pid: P.PID({ kp: 0.4, ki: 4, low: -24, high: 24, back: 10 }), amp: P.SignalVoltage(), motor: P.Motor({ R: 1, L: 2e-3, k: 0.1 }), wheel: P.Inertia({ J: 0.005 }), drag: P.RotaryDamper({ d: 0.002 }), frame: P.FixedShaft(), speed: P.SpeedSensor(), ground: P.Ground() },
    connect: [['goal.y', 'pid.u'], ['speed.y', 'pid.m'], ['pid.y', 'amp.u'], ['amp.p', 'motor.p'], ['amp.n', 'motor.n', 'ground.p'], ['motor.shaft', 'wheel.a', 'speed.a'], ['wheel.b', 'drag.a'], ['drag.b', 'frame.a']],
});
const drive = compile(Drive());
panel('motor', { name: 'Proportional gain', min: 0.05, max: 2, step: 0.05, value: 0.4, unit: '' }, (kp, picture) => {
    const run = drive.set('pid.kp', kp).simulate(2), s = run.series(['goal.y', 'wheel.w', 'amp.v'], 400), rows = [];
    s.t.forEach((t, k) => rows.push({ t, value: s['goal.y'][k], which: 'wanted' }, { t, value: s['wheel.w'][k], which: 'speed' }, { t, value: s['amp.v'][k], which: 'volts' }));
    plot(picture, rows, { x: { value: 't', label: 'Time (s)' }, y: { value: 'value', label: 'rad/s, V' }, color: 'which' });
    return `${drive.about.states.length} states from ${drive.about.variables} variables. Energy unaccounted for ${short(100 * run.energy().relative)} %.`;
});

/** Black through red and yellow to white. */
const heat = (s) => { const c = (a) => Math.round(255 * Math.max(0, Math.min(1, a))); return `rgb(${c(0.1 + 3 * s)}, ${c(3 * s - 1)}, ${c(3 * s - 2 + 0.3 * (1 - s))})`; };
panel('bracket', { name: 'Fillet radius', min: 2, max: 30, step: 1, value: 10, unit: 'mm' }, (mm, picture) => {
    const r = mm / 1000, m = mesh({ outline: path([0, 0], [0.2, 0, 'bottom'], [0.2, 0.04, 'tip'], [0.04 + r, 0.04, 'top'], { arc: [0.04 + r, 0.04 + r], to: [0.04, 0.04 + r], turn: -1, name: 'fillet' }, [0.04, 0.16, 'side'], [0, 0.16, 'wall'], [0, 0, 'back']), holes: [circle(0.17, 0.02, 0.008, 'hole')], size: (x, y) => 0.0015 + 0.06 * Math.min(Math.hypot(x - 0.04, y - 0.04), 0.1) });
    const s = elasticity({ mesh: m, E: 210e9, nu: 0.3, fixed: { wall: true }, load: { tip: [0, -2e6] } }), worst = s.worst;
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH; canvas.height = HEIGHT;
    const g = canvas.getContext('2d'), k = 1500, magnify = 0.01 / Math.max(...s.u.map(Math.abs)), X = (n) => 60 + k * (s.x[n] + magnify * s.u[2 * n]), Y = (n) => 255 - k * (s.y[n] + magnify * s.u[2 * n + 1]);
    // Each element is four triangles between its six nodes, each of one colour.
    for (let t = 0; t < m.count; t++) {
        const n = s.elements.subarray(6 * t, 6 * t + 6), at = [0, 1, 2, 3, 4, 5].map((i) => s.stressAt(t, i).mises);
        for (const three of [[0, 3, 5], [3, 1, 4], [5, 4, 2], [3, 4, 5]]) {
            g.fillStyle = g.strokeStyle = heat(three.reduce((a, i) => a + at[i], 0) / 3 / worst.mises);
            g.beginPath(); three.forEach((i, q) => (q ? g.lineTo(X(n[i]), Y(n[i])) : g.moveTo(X(n[i]), Y(n[i])))); g.closePath(); g.fill(); g.stroke();
        }
    }
    picture.replaceChildren(canvas);
    return `Greatest stress ${short(worst.mises / 1e6)} MPa at ${short(worst.x * 1000)}, ${short(worst.y * 1000)} mm; the bend is drawn ${short(magnify)} times its size. ${m.count} elements, estimated error ${short(100 * s.trust.error)} %.`;
});

panel('solid', { name: 'Thickness', min: 5, max: 14, step: 1, value: 8, unit: 'mm' }, (mm, picture) => {
    const s = loaded(mm / 1000, 2000), worst = s.worst, bend = Math.max(-s.min, s.max), canvas = document.createElement('canvas');
    canvas.width = WIDTH; canvas.height = HEIGHT;
    draw(canvas, s, heat, 0.008 / bend);
    picture.replaceChildren(canvas);
    return `2 kN near one corner. Greatest stress ${short(worst.mises / 1e6)} MPa at ${[worst.x, worst.y, worst.z].map((v) => short(v * 1000)).join(', ')} mm; it gives by ${short(bend * 1000)} mm, drawn ${short(0.008 / bend)} times that. ${s.mesh.count} elements, estimated error ${short(100 * s.trust.error)} %.`;
});

panel('queue', { name: 'Minutes to serve one', min: 1, max: 5.5, step: 0.5, value: 4, unit: 'min' }, (minutes, picture) => {
    const rows = [];
    let widest = 0;
    for (const desks of [2, 3, 4, 5, 6]) {
        const r = replicate((sim) => {
            const desk = sim.resource('desk', desks), gaps = sim.random('gaps'), service = sim.random('service');
            sim.arrivals('customer', () => gaps.exponential(3), function* () { yield* desk.use(service.exponential(minutes)); });
            return () => ({ wait: desk.waits.mean });
        }, { runs: 8, until: 4000, warmup: 400 });
        widest = Math.max(widest, r.wait.half);
        rows.push({ desks, wait: r.wait.mean, which: 'simulated' });
        // Erlang's formula for the same counter.
        const a = minutes / 3;
        let blocked = 1;
        for (let k = 1; k <= desks; k++) blocked = (a * blocked) / (k + a * blocked);
        rows.push({ desks, wait: (blocked / (1 - (a / desks) * (1 - blocked)) / (desks - a)) * minutes, which: 'Erlang' });
    }
    plot(picture, rows, { x: { value: 'desks', label: 'Desks', integer: true }, y: { value: 'wait', label: 'Mean wait (min)' }, color: 'which' });
    return `A customer every 3 minutes on average. 8 runs for each point, good to ${short(widest)} min or better at 95 %.`;
});
