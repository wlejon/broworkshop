// Journeys on the corner pad: a path drawn across the pad that the puck
// travels over a set number of minutes, so the radio moves from one blend to
// the next on its own ("start ambient, build to techno over ten minutes").
//
// The journey lives in `state.pad.journey`:
//   { path: [[x, y], …] (even spacing along its length), minutes, loop, f }
// where f is how far along it the puck is (0..1). Playing is not saved.

const SAMPLES = 64;
// The puck moves at most this often: each move retunes the stream, which
// takes several seconds to reach the audio.
const STEP_MS = 4000;

function length(pts) {
    let d = 0;
    for (let i = 1; i < pts.length; i++) d += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    return d;
}

/** `n` points spaced evenly along the drawn stroke. */
export function resamplePath(pts, n = SAMPLES) {
    if (pts.length < 2) return pts.map((p) => p.slice());
    const total = length(pts);
    const out = [pts[0].slice()];
    let seg = 1, segStart = 0;
    for (let k = 1; k < n - 1; k++) {
        const target = (k / (n - 1)) * total;
        while (seg < pts.length - 1) {
            const sl = Math.hypot(pts[seg][0] - pts[seg - 1][0], pts[seg][1] - pts[seg - 1][1]);
            if (segStart + sl >= target) break;
            segStart += sl;
            seg++;
        }
        const a = pts[seg - 1], b = pts[seg];
        const sl = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const t = Math.max(0, Math.min(1, (target - segStart) / sl));
        out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    out.push(pts[pts.length - 1].slice());
    return out;
}

/** True when a stroke is long enough to be a journey rather than a click. */
export function isJourneyStroke(pts) {
    return pts.length >= 3 && length(pts) > 0.12;
}

/** The point `f` (0..1) of the way along an evenly spaced path. */
export function pointAt(path, f) {
    if (!path.length) return [0.5, 0.5];
    const u = Math.max(0, Math.min(1, f)) * (path.length - 1);
    const i = Math.min(path.length - 2, Math.floor(u));
    const t = u - i;
    const a = path[i], b = path[i + 1] || a;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

export function formatClock(sec) {
    sec = Math.max(0, Math.round(sec));
    return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}

/**
 * Draws the path: the stretch already travelled dim, the rest bright, a dot
 * at each quarter with the time it is reached, and an arrow at the end.
 */
export function drawJourney(g, j, toPx, dpr, drawing) {
    const path = j.path;
    if (!path || path.length < 2) return;
    const pts = path.map((p) => toPx(p[0], p[1]));
    const split = Math.max(0, Math.min(pts.length - 1, Math.round((j.f || 0) * (pts.length - 1))));
    const stroke = (from, to, style, width) => {
        if (to <= from) return;
        g.strokeStyle = style;
        g.lineWidth = width;
        g.lineJoin = 'round'; g.lineCap = 'round';
        g.beginPath();
        g.moveTo(pts[from][0], pts[from][1]);
        for (let i = from + 1; i <= to; i++) g.lineTo(pts[i][0], pts[i][1]);
        g.stroke();
    };
    g.save();
    stroke(0, pts.length - 1, 'rgba(9, 11, 16, 0.75)', 7 * dpr);
    stroke(0, split, 'rgba(255, 255, 255, 0.30)', 3 * dpr);
    stroke(split, pts.length - 1, drawing ? 'rgba(245, 188, 97, 0.95)' : 'rgba(245, 188, 97, 0.85)', 3 * dpr);

    if (!drawing) {
        // Start ring, quarter marks with their times, end arrow.
        const [sx, sy] = pts[0];
        g.strokeStyle = '#f5bc61'; g.lineWidth = 2 * dpr;
        g.beginPath(); g.arc(sx, sy, 6 * dpr, 0, Math.PI * 2); g.stroke();
        g.font = `600 ${Math.round(10 * dpr)}px Consolas, monospace`;
        g.textAlign = 'center'; g.textBaseline = 'bottom';
        for (const q of [0.25, 0.5, 0.75]) {
            const [qx, qy] = toPx(...pointAt(path, q));
            g.fillStyle = '#f5bc61';
            g.beginPath(); g.arc(qx, qy, 3 * dpr, 0, Math.PI * 2); g.fill();
            const txt = formatClock(q * j.minutes * 60);
            g.lineWidth = 3 * dpr; g.strokeStyle = 'rgba(7, 9, 13, 0.9)';
            g.strokeText(txt, Math.round(qx), Math.round(qy - 6 * dpr));
            g.fillStyle = 'rgba(245, 188, 97, 0.9)';
            g.fillText(txt, Math.round(qx), Math.round(qy - 6 * dpr));
        }
        const a = pts[pts.length - 2], b = pts[pts.length - 1];
        const ang = Math.atan2(b[1] - a[1], b[0] - a[0]);
        const s = 9 * dpr;
        g.fillStyle = '#f5bc61';
        g.beginPath();
        g.moveTo(b[0] + Math.cos(ang) * s * 0.6, b[1] + Math.sin(ang) * s * 0.6);
        g.lineTo(b[0] + Math.cos(ang + 2.5) * s, b[1] + Math.sin(ang + 2.5) * s);
        g.lineTo(b[0] + Math.cos(ang - 2.5) * s, b[1] + Math.sin(ang - 2.5) * s);
        g.closePath(); g.fill();
    }
    g.restore();
}

/**
 * Runs a journey against the clock.
 * @param {object} o
 *   o.journey () => the journey object (state.pad.journey) or null
 *   o.move    (x, y) => void — put the puck there (retunes the stream)
 *   o.changed () => void — progress moved (redraw)
 *   o.onStart () => void — optional, called as a pass starts or resumes
 */
export function createJourneyRunner(o) {
    let timer = 0;
    let startedAt = 0, startF = 0;
    let lastMoveAt = 0;
    let lastF = -1;

    function tick() {
        const j = o.journey();
        if (!j || !j.path || j.path.length < 2) { stop(); return; }
        const dur = Math.max(10, j.minutes * 60) * 1000;
        let f = startF + (performance.now() - startedAt) / dur;
        if (f >= 1) {
            if (j.loop) {
                // Back to the start: the journey replays, from its first point.
                startF = 0; startedAt = performance.now(); f = 0;
            } else {
                f = 1;
            }
        }
        j.f = f;
        const now = performance.now();
        if (now - lastMoveAt >= STEP_MS || f >= 1 || lastF < 0) {
            lastMoveAt = now;
            const [x, y] = pointAt(j.path, f);
            o.move(Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000);
        }
        lastF = f;
        o.changed();
        if (f >= 1 && !j.loop) stop();
    }

    function start() {
        if (o.onStart) o.onStart();
        const j = o.journey();
        if (!j || !j.path || j.path.length < 2) return;
        if ((j.f || 0) >= 1) j.f = 0;
        startF = j.f || 0;
        startedAt = performance.now();
        lastMoveAt = 0; lastF = -1;
        if (timer) clearInterval(timer);
        timer = setInterval(tick, 250);
        tick();
    }

    function stop() {
        if (timer) clearInterval(timer);
        timer = 0;
        o.changed();
    }

    return {
        start,
        stop,
        get playing() { return !!timer; },
        /** Seconds left on the current pass. */
        remaining() {
            const j = o.journey();
            return j ? (1 - (j.f || 0)) * j.minutes * 60 : 0;
        },
    };
}
