// signs.js — what is lettered and drawn at the halt: the name on its boards,
// the times of its trains, two bills for other places, the clock's face.
import { picture } from "/lib/nature/pictures.js";
import { random } from "/app/land.js";

const SANS = '"Gill Sans MT", "Gill Sans", "Trebuchet MS", sans-serif';

/** The times in the week there is a car each way, as minutes after midnight: [to the north, to the south]. */
export const TIMES = [[412, 431], [485, 508], [583, 611], [724, 747], [842, 866], [961, 983], [1049, 1072], [1131, 1158], [1236, 1263], [1372, 1391]];
const clock = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}.${String(m % 60).padStart(2, '0')}`;

/** Streaks and spots of weather over a sheet. */
function weathered(g, W, H, rnd, much) {
    for (let k = 0; k < 160 * much; k++) {
        const x = W * rnd(), y = H * rnd(), l = H * (0.05 + 0.4 * rnd()), f = g.createLinearGradient(x, y, x, y + l);
        f.addColorStop(0, `rgba(60, 46, 30, ${0.10 * rnd()})`);
        f.addColorStop(1, 'rgba(60, 46, 30, 0)');
        g.fillStyle = f;
        g.fillRect(x, y, 1 + 3 * rnd(), l);
    }
}

export function nameboard(name) {
    const rnd = random(88);
    return picture(1280, (g, W, H) => {
        g.fillStyle = '#e9e3d0';
        g.fillRect(0, 0, W, H);
        g.fillStyle = '#16161a';
        g.font = `bold 150px ${SANS}`;
        g.textAlign = 'center';
        const letters = [...name], gap = 14, wide = letters.reduce((a, c) => a + g.measureText(c).width + gap, -gap);
        let x = (W - wide) / 2;
        g.textAlign = 'left';
        for (const c of letters) { g.fillText(c, x, 150); x += g.measureText(c).width + gap; }
        g.font = `bold 46px ${SANS}`;
        g.textAlign = 'center';
        g.fillText('H A L T', W / 2, 212);
        weathered(g, W, H, rnd, 1);
    }, 236);
}

export function timetable(name) {
    const rnd = random(89);
    return picture(700, (g, W, H) => {
        g.fillStyle = '#e8e0c6';
        g.fillRect(0, 0, W, H);
        g.fillStyle = '#7d1418';
        g.fillRect(0, 0, W, 112);
        g.fillStyle = '#efe7cf';
        g.textAlign = 'center';
        g.font = `bold 54px ${SANS}`;
        g.fillText('RAILCARS', W / 2, 56);
        g.font = `28px ${SANS}`;
        g.fillText(`from ${name[0]}${name.slice(1).toLowerCase()} Halt, weekdays`, W / 2, 94);
        g.fillStyle = '#1b1712';
        g.font = `bold 30px ${SANS}`;
        g.fillText('To Larchford', W * 0.27, 168);
        g.fillText('To Stowe Quay', W * 0.73, 168);
        g.strokeStyle = '#1b1712';
        g.lineWidth = 2;
        for (const y of [128, 186]) { g.beginPath(); g.moveTo(40, y); g.lineTo(W - 40, y); g.stroke(); }
        g.beginPath(); g.moveTo(W / 2, 128); g.lineTo(W / 2, 800); g.stroke();
        g.font = `36px ${SANS}`;
        for (const [i, [a, b]] of TIMES.entries()) { g.fillText(clock(a), W * 0.27, 238 + 60 * i); g.fillText(clock(b), W * 0.73, 238 + 60 * i); }
        g.font = `22px ${SANS}`;
        g.fillText('Passengers wishing to join should stand where the', W / 2, 880);
        g.fillText('driver can see them.  Ring for the porter: there is none.', W / 2, 912);
        weathered(g, W, H, rnd, 0.5);
    }, 1000);
}

/** A bill for somewhere else: 'sea' or 'hills'. */
export function poster(kind) {
    return picture(512, (g, W, H) => {
        const bands = kind === 'sea' ? ['#e7c98f', '#efdfb6', '#7fb0b4', '#3f7f90', '#1f5266', '#d8bf87'] : ['#f0d9a6', '#e9b878', '#8c8fa6', '#59627f', '#39524a', '#22382c'];
        g.fillStyle = bands[0];
        g.fillRect(0, 0, W, H);
        g.fillStyle = bands[1];
        g.beginPath(); g.arc(W * 0.68, H * 0.24, 62, 0, 6.3); g.fill();
        const hill = (y, tall, wave, at, fill) => {
            g.fillStyle = fill;
            g.beginPath();
            g.moveTo(0, H);
            for (let x = 0; x <= W; x += 8) g.lineTo(x, H * y - tall * (Math.sin(x / wave + at) + 0.5 * Math.sin(x / wave * 2.3 + at * 2)));
            g.lineTo(W, H);
            g.closePath();
            g.fill();
        };
        if (kind === 'sea') {
            g.fillStyle = bands[3]; g.fillRect(0, H * 0.42, W, H * 0.3);
            hill(0.5, 8, 90, 1, bands[2]);
            hill(0.60, 10, 60, 2, bands[4]);
            hill(0.72, 22, 170, 0.4, bands[5]);
            g.fillStyle = '#f4efe2';
            g.beginPath(); g.moveTo(150, H * 0.46); g.lineTo(196, H * 0.46); g.lineTo(188, H * 0.48); g.lineTo(160, H * 0.48); g.fill();
            g.beginPath(); g.moveTo(172, H * 0.455); g.lineTo(172, H * 0.36); g.lineTo(206, H * 0.45); g.fill();
        } else {
            hill(0.46, 40, 110, 0.6, bands[2]);
            hill(0.56, 34, 84, 2.1, bands[3]);
            hill(0.68, 26, 130, 4, bands[4]);
            hill(0.78, 14, 60, 1, bands[5]);
        }
        g.fillStyle = kind === 'sea' ? '#12303d' : '#14231b';
        g.fillRect(0, H - 132, W, 132);
        g.fillStyle = '#f2e7cb';
        g.textAlign = 'center';
        g.font = `bold 62px ${SANS}`;
        g.fillText(kind === 'sea' ? 'STOWE QUAY' : 'LARCHFORD', W / 2, H - 66);
        g.font = `25px ${SANS}`;
        g.fillText(kind === 'sea' ? 'where the line meets the sea' : 'for the high country', W / 2, H - 24);
    }, 710);
}

/** Where a car is bound, as its blind has it. */
export const blind = (to) => picture(512, (g, W, H) => {
    g.fillStyle = '#08080a';
    g.fillRect(0, 0, W, H);
    g.fillStyle = '#f3ecd2';
    g.font = `bold 62px ${SANS}`;
    g.textAlign = 'center';
    g.fillText(to, W / 2, 70);
}, 96);

export const clockFace = () => picture(512, (g, S) => {
    const c = S / 2;
    g.fillStyle = '#efe9d8';
    g.fillRect(0, 0, S, S);
    g.fillStyle = '#141416';
    for (let k = 0; k < 60; k++) {
        g.save();
        g.translate(c, c);
        g.rotate(k / 60 * 2 * Math.PI);
        if (k % 5) g.fillRect(-2, -c * 0.93, 4, 14); else g.fillRect(-6, -c * 0.93, 12, 36);
        g.restore();
    }
    g.font = `bold 62px ${SANS}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (let h = 1; h <= 12; h++) { const a = h / 12 * 2 * Math.PI; g.fillText(String(h), c + c * 0.65 * Math.sin(a), c - c * 0.65 * Math.cos(a)); }
});
