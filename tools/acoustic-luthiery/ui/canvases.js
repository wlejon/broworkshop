// The two pictures drawn over canvases: the overtones it rings beside those it
// should ring, and the room's map with the places dragged about on it.

import { fitCanvas } from "/lib/kit/gauges.js";
import { CHAMBER_EXTENT } from "/app/kernels/wave_chamber.js";
import { centsOff, noteName } from "/app/ui/words.js";

const FONT = '12px system-ui, "Segoe UI", sans-serif';
const LOW = Math.log2(75), HIGH = Math.log2(4800);
const RIGHT = '#34d399', NEAR = '#fbbf24', WRONG = '#fb7185', WANTED = '#f2b84b', ALONE = '#f8fafc';

/** `onDrag(k, hz)` moves what overtone k should be; `onAlone(k)` is a click on the one it is. */
export function createOvertones(canvas, { onDrag, onAlone }) {
  let state = null, dragging = -1, moved = false;
  const L = 24, R = 24, T = 40, B = 24;
  const toX = (hz, w) => L + (Math.log2(Math.max(75, Math.min(4800, hz))) - LOW) / (HIGH - LOW) * Math.max(10, w - L - R);
  const toHz = (x, w) => Math.pow(2, LOW + Math.max(0, Math.min(1, (x - L) / Math.max(10, w - L - R))) * (HIGH - LOW));

  function draw(next) {
    if (next) state = next;
    if (!state) return;
    const { ctx, w, h } = fitCanvas(canvas);
    const { targetHz, modalHz, modeWeights, modeGains, solo } = state;
    const base = h - B, high = Math.max(20, base - T);
    ctx.clearRect(0, 0, w, h);
    ctx.font = FONT;
    ctx.textAlign = 'center';
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#2a3447';
    ctx.fillStyle = '#97a1b2';
    for (const hz of [110, 220, 440, 880, 1760, 3520]) {
      const x = toX(hz, w);
      ctx.beginPath(); ctx.moveTo(x, T); ctx.lineTo(x, base); ctx.stroke();
      ctx.fillText(noteName(hz), x, h - 7);
    }
    ctx.beginPath(); ctx.moveTo(L, base); ctx.lineTo(w - R, base); ctx.stroke();

    const named = [];
    const order = Array.from(modalHz.keys()).filter((k) => targetHz[k] > 75 && targetHz[k] < 4800).sort((a, b) => modeWeights[b] - modeWeights[a]);
    for (const k of order) {
      const wantedX = toX(targetHz[k], w), x = toX(modalHz[k], w), off = Math.abs(centsOff(modalHz[k], targetHz[k]));
      const wantedY = base - (0.28 + 0.65 * Math.min(1, modeWeights[k] / 3.8)) * high;
      ctx.strokeStyle = 'rgba(242, 184, 75, 0.6)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(wantedX, base); ctx.lineTo(wantedX, wantedY); ctx.stroke();
      ctx.setLineDash([]);

      const y = base - (0.2 + 0.7 * Math.min(1, modeGains[k])) * high;
      ctx.strokeStyle = ctx.fillStyle = solo === k ? ALONE : off < 18 ? RIGHT : off < 60 ? NEAR : WRONG;
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(x, base); ctx.lineTo(x, y); ctx.stroke();

      const s = dragging === k ? 7 : 5;
      ctx.save();
      ctx.fillStyle = WANTED;
      ctx.beginPath();
      ctx.moveTo(wantedX, wantedY - s); ctx.lineTo(wantedX + s, wantedY); ctx.lineTo(wantedX, wantedY + s); ctx.lineTo(wantedX - s, wantedY);
      ctx.closePath(); ctx.fill();
      ctx.restore();
      // Named from the most important on, where there is room.
      if (named.every((at) => Math.abs(at - x) > 34)) {
        named.push(x);
        ctx.fillText(noteName(modalHz[k]), x, T - 8);
      }
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = WANTED;
    ctx.fillText('◆ wanted, drag it', 14, 18);
    ctx.fillStyle = RIGHT;
    ctx.fillText('┃ rings, click to hear it alone', 134, 18);
  }

  /** The nearest of `list` to where the pointer is, within `reach` px. */
  function nearest(e, list, reach) {
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left;
    let best = -1;
    list.forEach((hz, k) => {
      const d = Math.abs(x - toX(hz, r.width));
      if (d < reach) { reach = d; best = k; }
    });
    return best;
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (!state) return;
    dragging = nearest(e, state.targetHz, 14);
    moved = false;
    if (dragging >= 0) canvas.setPointerCapture?.(e.pointerId);
    draw();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (dragging < 0) return;
    const r = canvas.getBoundingClientRect();
    if (!moved && Math.abs(e.clientX - r.left - toX(state.targetHz[dragging], r.width)) < 4) return;
    moved = true;
    onDrag(dragging, toHz(e.clientX - r.left, r.width));
  });
  canvas.addEventListener('pointerup', (e) => {
    dragging = -1;
    if (!moved && state) {
      const k = nearest(e, state.modalHz, 14);
      if (k >= 0) onAlone(k === state.solo ? -1 : k);
    }
    draw();
  });
  return { draw };
}

/** `onMove('quiet' | 'loud' | 'you', x, z)` is a place dragged to elsewhere in the room, in metres. */
export function createRoomMap(canvas, onMove) {
  let state = null, dragging = null;
  const toPx = (m, size) => (m / CHAMBER_EXTENT * 0.5 + 0.5) * size;

  function draw(next) {
    if (next) state = next;
    if (!state) return;
    const { ctx, w, h } = fitCanvas(canvas);
    ctx.clearRect(0, 0, w, h);
    ctx.font = '600 13px system-ui, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    for (const p of state) {
      const x = toPx(p.x, w), y = toPx(p.z, h), r = p.r ? p.r / (CHAMBER_EXTENT * 2) * Math.min(w, h) : 8;
      ctx.lineWidth = 2;
      ctx.strokeStyle = p.color;
      ctx.fillStyle = p.r ? p.color + '30' : p.color;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      const wide = ctx.measureText(p.name).width + 12, ty = p.r ? y - r - 14 : y + r + 14;
      ctx.fillStyle = 'rgba(8, 12, 22, 0.85)';
      ctx.beginPath(); ctx.roundRect(x - wide / 2, ty - 10, wide, 20, 4); ctx.fill();
      ctx.fillStyle = '#f1f5f9';
      ctx.fillText(p.name, x, ty + 5);
    }
  }

  canvas.addEventListener('pointerdown', (e) => {
    const r = canvas.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    // (The small one lies inside another's ring.)
    const hit = (p) => Math.hypot(x - toPx(p.x, r.width), y - toPx(p.z, r.height)) < (p.r ? 40 : 18);
    const on = state && (state.find((p) => !p.r && hit(p)) || state.find(hit));
    if (!on) return;
    dragging = on.id;
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const r = canvas.getBoundingClientRect(), to = (v, size) => Math.max(-3.2, Math.min(3.2, (v / size * 2 - 1) * CHAMBER_EXTENT));
    onMove(dragging, to(e.clientX - r.left, r.width), to(e.clientY - r.top, r.height));
  });
  canvas.addEventListener('pointerup', () => { dragging = null; });
  return { draw };
}
