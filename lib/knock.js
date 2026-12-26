// knock.js — two knocks on the table, for whoever has wet hands: heard among what a kitchen does.
//
//   import { createKnock, listen } from '/lib/knock.js';
//   const k = createKnock({ rate: 48000, heard: (n) => (n === 2 ? done() : back()) });
//   k.push(samples);                                       // mono, any length, as they come; `heard` is called with 2 or 3
//   const stop = await listen((n) => ...);                 // the same from the microphone, which the person is asked for
//
// A knock is low, sudden and gone: it stands far over what was heard just before, has its weight under 900 Hz, and has died a tenth of a second later. Two or three of them, a
// tenth to half a second apart and much alike, with quiet before and after, are meant. A knife on a board goes on; a fork is bright; a tap and a pan neither begin nor
// end: none of these count. `least` is the quietest knock taken, as a share of full scale.
export function createKnock({ rate = 48000, heard = () => {}, least = 0.004 } = {}) {
    const step = Math.round(rate * 0.005), lp = 1 - Math.exp(-2 * Math.PI * 900 / rate), hp = 1 - Math.exp(-2 * Math.PI * 70 / rate), quiet = 0.55, SLOW = 0.03;
    let a = 0, b = 0, d = 0, low = 0, all = 0, n = 0, time = 0, floor = 0, last = [0, 0, 0], open = null, row = [], shut = -1;
    const frame = (e, bright) => {
        time += 0.005; const before = Math.max(floor, last[0]);
        if (open) {
            if (e > open.peak) { open.peak = e; open.bright = bright; open.at = time; }
            if (time - open.at >= 0.09) { const gone = e < open.peak * 0.3; if (gone && open.bright < 0.75) row.push({ at: open.at, peak: open.peak }); else if (!gone) { row = []; shut = time + 0.3; } else row.push({ at: open.at, peak: open.peak, bright: true }); open = null; }
        } else if (e > least && e > 5 * before + least * 0.5 && time > shut) open = { peak: e, at: time, bright };
        floor += (Math.min(e, floor * 3 + least * 0.2) - floor) * SLOW; last = [last[1], last[2], e];
        if (row.length && !open && time - row.at(-1).at > quiet) {
            // (A pan that spits between them is far fainter than a hand.)
            const most = Math.max(...row.map((k) => k.peak)); row = row.filter((k) => k.peak > most * 0.22); const many = row.length, gaps = row.slice(1).map((k, i) => k.at - row[i].at), peaks = row.map((k) => k.peak), fits = (many === 2 || many === 3) && !row.some((k) => k.bright) && gaps.every((g) => g >= 0.1 && g <= 0.5) && Math.max(...peaks) < 4.5 * Math.min(...peaks) && (many === 2 || Math.abs(gaps[0] - gaps[1]) < 0.16);
            row = []; if (fits) heard(many);
        }
    };
    return {
        push(x) { for (let i = 0; i < x.length; i++) { a += (x[i] - a) * lp; b += (a - b) * hp; const v = a - b; d += (v - d) * lp; low += d * d; const h = x[i] - a; all += h * h; if (++n === step) { const l = Math.sqrt(low / step), t = Math.sqrt(all / step); frame(l, t / (t + l + 1e-9)); low = all = n = 0; } } },
        get time() { return time; },
    };
}

/** From the microphone until the function it gives is called. Nothing is kept or sent. */
export async function listen(heard, { least } = {}) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }), ctx = new AudioContext(), from = ctx.createMediaStreamSource(stream), ear = ctx.createScriptProcessor(1024, 1, 1), k = createKnock({ rate: ctx.sampleRate, heard, least });
    ear.onaudioprocess = (e) => k.push(e.inputBuffer.getChannelData(0)); from.connect(ear); ear.connect(ctx.destination);
    return () => { ear.disconnect(); from.disconnect(); for (const t of stream.getTracks()) t.stop(); ctx.close(); };
}
