// lib/robot/program.js — motions as a programme that a robot's own controller runs: URScript, or the
// goals of ROS 2 (JSON or YAML), read back again and held against what was meant.
//
//   const p = programOf(arm, [{ motion }, { grip: 'close', seconds: 0.35, width: 0.1 }, { motion: next }], { name: 'stacking' });
//   p.check().text;                                  // speed and acceleration between its points, against the joints' limits
//   fs.writeFileSync('stacking.script', p.urscript());   p.ros('json');   p.ros('yaml');
//   readProgram(text).compare(p).text;               // how far apart the two are at worst
//
// A motion becomes points with speed and acceleration, and between two of them a polynomial of the fifth degree, which is
// also what ROS 2's joint_trajectory_controller lays through such points. The points stand as close as the limits need.

import { fail, only, plural, say, sayTime } from './common.js';

const STEPS = [0.05, 0.025, 0.0125, 0.00625], KEEPS = 1.005;
/** A number as every reader takes it: eight decimals at most, never with an exponent, which YAML 1.1 takes for a word. */
const num = (v) => { const t = v.toFixed(8).replace(/\.?0+$/, ''); return t === '-0' ? '0' : t; };
/** URScript tells whole numbers from others, and a variable keeps its kind. */
const real = (v) => { const t = num(v); return t.includes('.') ? t : `${t}.0`; };
const list = (l) => `[${Array.from(l, real).join(', ')}]`, short = (v) => Number(num(v)), still = (n) => new Array(n).fill(0);

/** Place, speed and acceleration `u` seconds after point `a`, on the way to point `b`. */
function between(a, b, u) {
    const T = b.t - a.t, out = { q: [], v: [], a: [] };
    for (let i = 0; i < a.q.length; i++) {
        const v = a.v[i], k = a.a[i], D = b.q[i] - a.q[i] - v * T - (k * T * T) / 2, V = (b.v[i] - v - k * T) * T, A = (b.a[i] - k) * T * T, c3 = (10 * D - 4 * V + A / 2) / T ** 3, c4 = (-15 * D + 7 * V - A) / T ** 4, c5 = (6 * D - 3 * V + A / 2) / T ** 5;
        out.q.push(a.q[i] + u * (v + u * (k / 2 + u * (c3 + u * (c4 + u * c5)))));
        out.v.push(v + u * (k + u * (3 * c3 + u * (4 * c4 + u * 5 * c5))));
        out.a.push(k + u * (6 * c3 + u * (12 * c4 + u * 20 * c5)));
    }
    return out;
}
/** The greatest share of any limit that points come to, with those between them: { share, what, joint }. */
function strain(joints, points) {
    let worst = { share: 0, what: 'speed', joint: joints[0].name };
    const note = (share, what, i) => { if (share > worst.share) worst = { share, what, joint: joints[i].name }; };
    for (let k = 0; k + 1 < points.length; k++) for (let m = 0; m <= 8; m++) {
        const s = between(points[k], points[k + 1], ((points[k + 1].t - points[k].t) * m) / 8);
        joints.forEach((j, i) => { note(Math.abs(s.v[i]) / j.speed, 'speed', i); note(Math.abs(s.a[i]) / j.acceleration, 'acceleration', i); if (s.q[i] < j.low - 1e-6 || s.q[i] > j.high + 1e-6) note(Infinity, 'range', i); });
    }
    return worst;
}
function pointsOf(joints, motion) {
    let points;
    for (const h of STEPS) {
        const n = Math.max(1, Math.ceil(motion.duration / h - 1e-9));
        points = Array.from({ length: n + 1 }, (_, k) => {
            const t = (motion.duration * k) / n, s = motion.at(t), rests = k === 0 || k === n;
            return { t: short(t), q: s.q.map(short), v: rests ? still(joints.length) : s.v.map(short), a: rests ? still(joints.length) : s.a.map(short) };
        });
        if (strain(joints, points).share <= KEEPS) break;
    }
    return points;
}

/**
 * A programme for an arm. `steps` are { motion, text } and { grip: 'close' | 'open', seconds, width (m, of what is held), text }, one after another; a motion
 * begins and ends at rest, where the last one ended. Motions joined by inTurn() are taken apart. { wait: seconds, q, text } holds the arm at q.
 * share() gives such lists for two arms; the `at` in them is not looked at.
 */
export function programOf(arm, steps, options = {}) {
    only('programOf', options, ['name']);
    const joints = arm.joints.map(({ name, type, low, high, speed, acceleration }) => ({ name, type, low, high, speed, acceleration })), out = [];
    for (const s of steps) {
        only('a step of a programme', s, ['motion', 'grip', 'seconds', 'width', 'text', 'wait', 'q', 'at']);
        if (s.wait) { out.push({ do: 'move', text: s.text || 'waits', points: [0, s.wait].map((t) => ({ t: short(t), q: Array.from(arm.take(s.q), short), v: still(joints.length), a: still(joints.length) })) }); continue; }
        if (s.motion) { for (const m of s.motion.motions || [s.motion]) out.push({ do: 'move', text: s.text || '', points: pointsOf(joints, m) }); continue; }
        if (s.grip !== 'close' && s.grip !== 'open') fail('input', 'programOf: a step has a motion, or grip: \'close\' or \'open\'');
        out.push({ do: 'grip', close: s.grip === 'close', seconds: s.seconds ?? 0.35, width: s.width ?? 0.1, text: s.text || '' });
    }
    return new Program({ name: options.name || 'motion', robot: arm.name, joints, steps: out });
}

export class Program {
    /** Plain data: name, robot, joints ({ name, type, low, high, speed, acceleration }) and steps. */
    constructor({ name, robot, joints, steps }) {
        Object.assign(this, { name, robot, joints, steps, starts: [] });
        const moves = steps.filter((s) => s.do === 'move');
        if (!moves.length) fail('input', 'a programme has one motion at least');
        let t = 0, last = null;
        for (const s of steps) {
            this.starts.push(t);
            if (s.do === 'grip') { t += s.seconds; continue; }
            const { points: p } = s, first = p[0].q;
            if (p.length < 2 || p.some((x, k) => [x.q, x.v, x.a].some((l) => l.length !== joints.length || !l.every(Number.isFinite)) || (k && !(x.t > p[k - 1].t)))) fail('input', `${s.text || 'a motion'}: its points have ${plural(joints.length, 'joint')} each, and times that rise`);
            if (last && first.some((v, i) => Math.abs(v - last[i]) > 1e-5)) fail('input', `${s.text || 'a motion'} does not begin where the one before it ends`);
            last = p[p.length - 1].q; t += p[p.length - 1].t;
        }
        this.duration = t; this.first = moves[0].points[0].q;
    }
    /** Joints, speeds and accelerations at a time, as a controller goes through the points. */
    at(t) {
        let k = 0, held = this.first;
        const n = this.joints.length;
        while (k + 1 < this.steps.length && this.starts[k + 1] <= t) { const s = this.steps[k++]; if (s.do === 'move') held = s.points[s.points.length - 1].q; }
        const s = this.steps[k], u = t - this.starts[k];
        if (s.do === 'grip') return { q: held.slice(), v: still(n), a: still(n) };
        const { points: p } = s, end = p[p.length - 1];
        if (u <= 0 || u >= end.t) return { q: (u <= 0 ? p[0] : end).q.slice(), v: still(n), a: still(n) };
        let a = 0, b = p.length - 2;
        while (a < b) { const m = (a + b + 1) >> 1; if (p[m].t <= u) a = m; else b = m - 1; }
        return between(p[a], p[a + 1], u - p[a].t);
    }
    /** Whether speed, acceleration and range are kept also between the points: { ok, share, what, joint, text }. */
    check() {
        const w = this.steps.filter((s) => s.do === 'move').map((s) => strain(this.joints, s.points)).reduce((a, b) => (b.share > a.share ? b : a)), ok = w.share <= 1.01;
        return { ok, ...w, text: w.share === Infinity ? `It takes ${w.joint} past the end of its range.` : `${ok ? 'It keeps the limits of every joint' : 'It breaks a limit'}: at most ${say(100 * w.share)} % of the ${w.what} of ${w.joint}.` };
    }
    /** Held against another programme or a motion, at every hundredth of a second: { ok, off (rad or m), at, joint, later (s), text }; `ok` up to `tol`. */
    compare(other, { tol = 1e-3 } = {}) {
        const T = Math.max(this.duration, other.duration), n = Math.ceil(T / 0.01), later = this.duration - other.duration;
        let off = 0, at = 0, joint = 0;
        if (other.at(0).q.length !== this.joints.length) return { ok: false, off: Infinity, at: 0, joint: null, later, text: `One has ${plural(this.joints.length, 'joint')}, the other ${other.at(0).q.length}.` };
        for (let k = 0; k <= n; k++) { const t = (T * k) / n, a = this.at(t).q, b = other.at(t).q; a.forEach((v, i) => { const d = Math.abs(v - b[i]); if (d > off) { off = d; at = t; joint = i; } }); }
        const j = this.joints[joint], ok = off <= tol && Math.abs(later) <= 1e-3, much = j.type === 'revolute' ? `${say((off * 180) / Math.PI)} degrees` : `${say(1000 * off)} mm`;
        return { ok, off, at, joint: j.name, later, text: `${ok ? 'They are the same motion' : 'They differ'}: ${off > 0 ? `${j.name} is ${much} apart at most, at ${sayTime(at)}` : 'no joint is apart'}${Math.abs(later) > 1e-3 ? `, and one takes ${sayTime(Math.abs(later))} longer` : ''}.` };
    }
    get text() { const g = this.steps.filter((s) => s.do === 'grip').length, m = this.steps.length - g, p = this.steps.reduce((s, x) => s + (x.points ? x.points.length : 0), 0); return `${plural(m, 'motion')} of ${plural(p, 'point')}${g ? `, ${plural(g, 'time')} the hand opens or closes` : ''}, ${sayTime(this.duration)} in all.`; }

    /**
     * URScript, for six turning joints. The controller works the points' polynomials out in each of its own time steps and follows them by servoj;
     * the hand is the digital output `output`. It first goes slowly to where the programme begins, and with `start` waits there until that digital input is on.
     */
    urscript({ output = 0, start = null } = {}) {
        const { joints } = this, six = [0, 1, 2, 3, 4, 5];
        if (joints.length !== 6 || joints.some((j) => j.type !== 'revolute')) fail('input', `URScript is for six turning joints; ${this.robot} has ${joints.length === 6 ? 'a sliding one' : joints.length}. ros() writes it`);
        const plain = (t) => t.replace(/[\r\n]+/g, ' '), out = [
            `def ${this.name.replace(/\W+/g, '_').replace(/^(?=\d|$)/, 'p')}():`,
            `  # robot: ${plain(this.robot)}`,
            '  # The joints are that arm\'s: one of other lengths comes elsewhere with them.',
            ...joints.map((j) => `  # joint ${JSON.stringify(j.name)}: ${Number.isFinite(j.low) ? num(j.low) : '-'} to ${Number.isFinite(j.high) ? num(j.high) : '-'} rad, ${num(j.speed)} rad/s, ${num(j.acceleration)} rad/s2`),
            `  global q0 = ${list(still(6))}`, `  global v0 = ${list(still(6))}`, `  global a0 = ${list(still(6))}`, '  global t0 = 0.0', '  global clock = 0.0',
            '  step = get_steptime()',
            '  def spot(p0, s0, k0, p1, s1, k1, T, u):',
            '    local D = p1 - p0 - s0 * T - k0 * T * T / 2',
            '    local V = (s1 - s0 - k0 * T) * T',
            '    local A = (k1 - k0) * T * T',
            '    local c3 = (10 * D - 4 * V + A / 2) / (T * T * T)',
            '    local c4 = (7 * V - 15 * D - A) / (T * T * T * T)',
            '    local c5 = (6 * D - 3 * V + A / 2) / (T * T * T * T * T)',
            '    return p0 + u * (s0 + u * (k0 / 2 + u * (c3 + u * (c4 + u * c5))))',
            '  end',
            '  def begin(q):', '    global q0 = q', `    global v0 = ${list(still(6))}`, `    global a0 = ${list(still(6))}`, '    global t0 = 0.0', '    global clock = step', '  end',
            '  def through(q1, v1, a1, t1):',
            '    local T = t1 - t0',
            '    local u = 0.0',
            '    while clock < t1:',
            '      u = clock - t0',
            `      servoj([${six.map((i) => `spot(q0[${i}], v0[${i}], a0[${i}], q1[${i}], v1[${i}], a1[${i}], T, u)`).join(', ')}], 0, 0, step, 0.05, 500)`,
            '      global clock = clock + step',
            '    end',
            '    global q0 = q1', '    global v0 = v1', '    global a0 = a1', '    global t0 = t1',
            '  end',
            '  def arrive():', '    servoj(q0, 0, 0, step, 0.05, 500)', '    stopj(2)', '  end',
            `  movej(${list(this.first)}, a=0.5, v=0.3)`,
            ...(start === null ? [] : [`  while not get_standard_digital_in(${start}):`, '    sync()', '  end']),
        ];
        for (const s of this.steps) {
            if (s.text) out.push(`  # step: ${plain(s.text)}`);
            if (s.do === 'grip') { out.push(`  set_standard_digital_out(${output}, ${s.close ? 'True' : 'False'})  # ${num(1000 * s.width)} mm`, `  sleep(${num(s.seconds)})`); continue; }
            out.push(`  begin(${list(s.points[0].q)})`, ...s.points.slice(1).map((p) => `  through(${list(p.q)}, ${list(p.v)}, ${list(p.a)}, ${real(p.t)})`), '  arrive()');
        }
        return `${out.join('\n')}\nend\n`;
    }
    /**
     * For ROS 2, as 'json' or 'yaml': { name, robot, joints, steps }, each step with the `action`, the `type` and the `goal` that is sent to it: FollowJointTrajectory for
     * a motion, GripperCommand for the hand. `arm` and `hand` name the actions, `open` is how much wider (m) than the thing the hand opens, `effort` newtons.
     */
    ros(form = 'json', options = {}) {
        only('ros', options, ['arm', 'hand', 'open', 'effort']);
        if (form !== 'json' && form !== 'yaml') fail('input', 'ros: \'json\' or \'yaml\'');
        const { arm = '/joint_trajectory_controller/follow_joint_trajectory', hand = '/gripper_controller/gripper_cmd', open = 0.02, effort = 40 } = options, names = this.joints.map((j) => j.name);
        const time = (t) => { const ns = Math.round(t * 1e9); return { sec: Math.floor(ns / 1e9), nanosec: ns % 1e9 }; }, end = (v) => (Number.isFinite(v) ? v : null);
        const all = { name: this.name, robot: this.robot, joints: this.joints.map((j) => ({ ...j, low: end(j.low), high: end(j.high) })), steps: this.steps.map((s) => (s.do === 'grip'
            ? { text: s.text, action: hand, type: 'control_msgs/action/GripperCommand', grip: s.close ? 'close' : 'open', seconds: s.seconds, width: s.width, goal: { command: { position: s.close ? s.width : s.width + open, max_effort: effort } } }
            : { text: s.text, action: arm, type: 'control_msgs/action/FollowJointTrajectory', goal: { trajectory: { joint_names: names, points: s.points.map((p) => ({ positions: p.q, velocities: p.v, accelerations: p.a, time_from_start: time(p.t) })) } } })) };
        return form === 'json' ? `${json(all, '')}\n` : `${yaml(all, '').join('\n')}\n`;
    }
}

// ---- Written and read ----

const single = (v) => v === null || typeof v !== 'object', leaf = (v) => single(v) || Object.values(v).every(single);
const flow = (v) => (typeof v === 'number' ? num(v) : single(v) ? JSON.stringify(v) : Array.isArray(v) ? `[${v.map(flow).join(', ')}]` : `{${Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${flow(x)}`).join(', ')}}`);
function json(v, pad) {
    if (leaf(v)) return flow(v);
    const more = `${pad}  `, rows = Array.isArray(v) ? v.map((x) => json(x, more)) : Object.entries(v).map(([k, x]) => `${JSON.stringify(k)}: ${json(x, more)}`), [a, b] = Array.isArray(v) ? '[]' : '{}';
    return `${a}\n${rows.map((r) => more + r).join(',\n')}\n${pad}${b}`;
}
function yaml(v, pad) {
    if (Array.isArray(v)) return v.flatMap((x) => { if (leaf(x)) return [`${pad}- ${flow(x)}`]; const l = yaml(x, `${pad}  `); return [`${pad}- ${l[0].slice(pad.length + 2)}`, ...l.slice(1)]; });
    return Object.entries(v).flatMap(([k, x]) => (leaf(x) ? [`${pad}${k}: ${flow(x)}`] : [`${pad}${k}:`, ...yaml(x, `${pad}  `)]));
}
/** The YAML that is written here: maps and lists by indentation, and what stands on one line as JSON has it. */
function fromYaml(text) {
    const lines = text.split(/\r?\n/).filter((l) => l.trim() && !/^\s*(?:#|---)/.test(l)).map((l) => ({ in: l.search(/\S/), text: l.trim() })), no = (l) => fail('input', `this YAML is not of the form that ros('yaml') writes: ${l ? l.text.slice(0, 60) : 'it ends too early'}`), value = (t, l) => { try { return JSON.parse(t); } catch (e) { return no(l); } };
    let k = 0;
    const read = (deep) => {
        if (/^- /.test(lines[k].text)) {
            const out = [];
            while (k < lines.length && lines[k].in === deep && /^- /.test(lines[k].text)) { const rest = lines[k].text.slice(2).trim(); if (/^\w+:(?: |$)/.test(rest)) { lines[k] = { in: deep + 2, text: rest }; out.push(read(deep + 2)); } else out.push(value(rest, lines[k++])); }
            return out;
        }
        const out = {};
        while (k < lines.length && lines[k].in === deep) {
            const l = lines[k], m = /^(\w+):(?: +(.*))?$/.exec(l.text);
            if (!m) no(l);
            k++;
            if (m[2] !== undefined) out[m[1]] = value(m[2], l); else { if (!lines[k] || lines[k].in <= deep) no(lines[k]); out[m[1]] = read(lines[k].in); }
        }
        return out;
    };
    const all = lines.length ? read(lines[0].in) : no();
    if (k < lines.length) no(lines[k]);
    return all;
}
function fromRos(d) {
    if (!d || !Array.isArray(d.joints) || !Array.isArray(d.steps)) fail('input', 'a programme for ROS 2 has joints and steps, as ros() writes them');
    const names = d.joints.map((j) => j.name), end = (v, none) => (v === null ? none : v);
    return new Program({ name: d.name, robot: d.robot, joints: d.joints.map((j) => ({ ...j, low: end(j.low, -Infinity), high: end(j.high, Infinity) })), steps: d.steps.map((s, k) => {
        if (s.grip) return { do: 'grip', close: s.grip === 'close', seconds: s.seconds, width: s.width, text: s.text || '' };
        const way = s.goal && s.goal.trajectory;
        if (!way || !Array.isArray(way.joint_names) || !Array.isArray(way.points)) fail('input', `step ${k + 1} has neither a trajectory nor a grip`);
        // The names say which number is whose, in whatever order they stand.
        const order = names.map((n) => way.joint_names.indexOf(n));
        if (order.includes(-1)) fail('input', `step ${k + 1} says nothing of ${names[order.indexOf(-1)]}`);
        const of = (l) => order.map((i) => l[i]);
        return { do: 'move', text: s.text || '', points: way.points.map((p) => ({ t: p.time_from_start.sec + p.time_from_start.nanosec / 1e9, q: of(p.positions), v: of(p.velocities), a: of(p.accelerations) })) };
    }) });
}
function fromScript(text) {
    const joints = [], steps = [], three = /^through\((\[.*?\]), (\[.*?\]), (\[.*?\]), ([\d.]+)\)$/;
    let robot = 'arm', name = 'motion', label = '', now = null;
    for (const raw of text.split(/\r?\n/)) {
        const l = raw.trim();
        let m;
        // Only the first stands at the margin.
        if ((m = /^def (\w+)\(\):$/.exec(raw))) [, name] = m; else if ((m = /^# robot: (.*)$/.exec(l))) [, robot] = m; else if ((m = /^# step: (.*)$/.exec(l))) [, label] = m;
        else if ((m = /^# joint (".*"): (\S+) to (\S+) rad, (\S+) rad\/s, (\S+) rad\/s2$/.exec(l))) joints.push({ name: JSON.parse(m[1]), type: 'revolute', low: m[2] === '-' ? -Infinity : Number(m[2]), high: m[3] === '-' ? Infinity : Number(m[3]), speed: Number(m[4]), acceleration: Number(m[5]) });
        else if ((m = /^begin\((\[.*\])\)$/.exec(l))) { const q = JSON.parse(m[1]); now = { do: 'move', text: label, points: [{ t: 0, q, v: still(q.length), a: still(q.length) }] }; steps.push(now); label = ''; } else if ((m = three.exec(l)) && now) now.points.push({ t: Number(m[4]), q: JSON.parse(m[1]), v: JSON.parse(m[2]), a: JSON.parse(m[3]) });
        else if ((m = /^set_standard_digital_out\(\d+, (True|False)\)\s+# ([\d.]+) mm$/.exec(l))) { steps.push({ do: 'grip', close: m[1] === 'True', seconds: 0, width: Number(m[2]) / 1000, text: label }); label = ''; } else if ((m = /^sleep\(([\d.]+)\)$/.exec(l)) && steps.length && steps[steps.length - 1].do === 'grip') steps[steps.length - 1].seconds = Number(m[1]);
    }
    if (!joints.length || !steps.length) fail('input', 'this URScript was not written by urscript(): it names no joints, or has no motion of that form');
    return new Program({ name, robot, joints, steps });
}
/** A programme from what urscript() or ros() wrote. Other people's scripts are not understood, and refused. */
export function readProgram(text) {
    if (/^\s*def \w+\(/.test(text)) return fromScript(text);
    if (/^\s*\{/.test(text)) { let d; try { d = JSON.parse(text); } catch (e) { fail('input', `this is not JSON: ${e.message}`); } return fromRos(d); }
    return fromRos(fromYaml(text));
}
