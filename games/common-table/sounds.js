// sounds.js — wood on wood, made here.
let context = null;
function hit(at, pitch, level, long) {
    const o = context.createOscillator(), g = context.createGain();
    o.frequency.setValueAtTime(pitch * 1.6, at);
    o.frequency.exponentialRampToValueAtTime(pitch, at + 0.02);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(level, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    o.connect(g).connect(context.destination);
    o.start(at);
    o.stop(at + long + 0.02);
}
/** 'touch', 'land' (`size` pieces changed place), 'come' a new piece, 'bell'. */
export function play(what, size = 1) {
    context ??= new AudioContext();
    const t = context.currentTime + 0.01;
    if (what === 'touch') hit(t, 420, 0.05, 0.05);
    if (what === 'come') hit(t, 250, 0.035, 0.06);
    if (what === 'land') for (let i = 0; i < Math.min(8, size + 1); i++) hit(t + i * 0.055, 190 + i * 38, 0.13, 0.13);
    if (what === 'bell') { hit(t, 330, 0.16, 1.2); hit(t, 497, 0.08, 0.9); }
}
