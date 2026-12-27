// sound.js — short made sounds for what happens, and the sea itself, louder as it comes.
const TONES = { clamp: [[494, 0.06], [740, 0.12]], storm: [[82, 0.5], [73, 0.6], [62, 0.9]], held: [[98, 0.2], [392, 0.08], [523, 0.16]], point: [[880, 0.05], [1047, 0.09]], take: [[660, 0.05]], swap: [[587, 0.05], [698, 0.06]], home: [[523, 0.08], [784, 0.12]], haul: [[523, 0.08], [659, 0.08], [784, 0.08], [1047, 0.22]], open: [[392, 0.06], [587, 0.14]], beak: [[880, 0.05], [1175, 0.14]], post: [[740, 0.08], [988, 0.18]], strike: [[180, 0.07]], struck: [[220, 0.1], [150, 0.18]], swept: [[300, 0.12], [200, 0.16], [130, 0.24]], lure: [[466, 0.08], [440, 0.08], [415, 0.2]], wake: [[160, 0.12], [190, 0.1]], rode: [[587, 0.08], [880, 0.16]], shoved: [[392, 0.08], [523, 0.08], [784, 0.2]], dark: [[196, 0.25], [147, 0.4]], relit: [[659, 0.1], [988, 0.3]], surge: [[110, 0.35], [110, 0.35]], bell: [[988, 0.35], [988, 0.35], [988, 0.6]], rise: [[130, 0.2], [98, 0.3]], lunge: [[82, 0.35]], missed: [[659, 0.06], [880, 0.1]], tide: [[392, 0.3], [330, 0.5]] };
export function createSound() {
    let a = null, sea = null, last = -1;
    return {
        begin() {
            if (a) return; a = new AudioContext(); const n = a.createBuffer(1, a.sampleRate * 3, a.sampleRate), d = n.getChannelData(0); let v = 0; for (let i = 0; i < d.length; i++) { v = v * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = v * 5; }
            const src = a.createBufferSource(), low = a.createBiquadFilter(); src.buffer = n; src.loop = true; low.type = 'lowpass'; low.frequency.value = 700; sea = a.createGain(); sea.gain.value = 0; src.connect(low).connect(sea).connect(a.destination); src.start();
        },
        play(kind, loud = 1) { if (!a || !TONES[kind]) return; let at = a.currentTime; for (const [hz, len] of TONES[kind]) { const o = a.createOscillator(), g = a.createGain(); o.type = hz < 200 ? 'triangle' : 'sine'; o.frequency.value = hz; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(0.16 * loud, at + 0.008); g.gain.exponentialRampToValueAtTime(0.001, at + len + 0.08); o.connect(g).connect(a.destination); o.start(at); o.stop(at + len + 0.1); at += len; } },
        water(rising) { if (sea) sea.gain.setTargetAtTime(rising, a.currentTime, 0.4); },
        /** What is new since it was asked last. */
        hear(s, me) { for (const m of s.moments) if (m.f > last) this.play(m.kind, m.player < 0 || m.player === me ? 1 : 0.35); last = s.frame; },
        quiet() { sea?.gain.setTargetAtTime(0, a.currentTime, 0.2); },
    };
}
