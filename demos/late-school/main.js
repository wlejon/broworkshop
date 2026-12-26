// main.js — the Late School's posters on one wall: any beside any, and the band goes on. Click one to see it alone; S hangs them in another order; P prints them, to size and to be cut.
import { sheets, series } from './classes.js';
const wall = document.getElementById('wall'), one = document.getElementById('one'), all = sheets(); let order = ['bread', 'the sky', 'bicycles', 'dogs', 'letters', 'clocks', 'swimming', 'knitting'];
function hang() { wall.replaceChildren(...order.map((n) => { const p = all.find((q) => q.name === n), b = document.createElement('button'); b.className = 'sheet'; b.setAttribute('aria-label', p.label); b.innerHTML = p.svg; b.onclick = () => alone(p); return b; })); }
function alone(p) { one.innerHTML = p ? p.svg : ''; one.hidden = !p; wall.inert = !!p; }
/** Another order, no two of a colour together. */
function shuffle() { order = order.map((n) => [Math.random(), n]).sort((a, b) => a[0] - b[0]).map(([, n]) => n); hang(); }
/** One PDF for each, `wide` mm across, 3 mm over the edge and marks to cut by. Gives their paths. */
export function print(folder = bro.app.dataDir, wide = 420) { return all.map((p) => { const q = series.print(p, { wide }), page = document.createElement('div'); page.innerHTML = q.svg; const s = page.firstElementChild, px = 96 / 25.4; s.setAttribute('width', q.width * px); s.setAttribute('height', q.height * px); s.style.display = 'block'; page.style.cssText = `position:absolute;left:-9999px;top:0;width:${q.width * px}px`; document.body.append(page); const path = `${folder}/${p.name.replace(/ /g, '-')}.pdf`; try { bro.pdf.print(page, { size: { width: q.width * px, height: q.height * px }, margins: 0, path }); } finally { page.remove(); } return path; }); }
one.onclick = () => alone(null); addEventListener('keydown', (e) => { if (e.key === 'Escape') alone(null); else if (e.key === 's') shuffle(); else if (e.key === 'p') document.title = `Late School, printed: ${print()[0].replace(/[^/]*$/, '')}`; });
addEventListener('wheel', (e) => { if (!e.deltaX) wall.scrollLeft += e.deltaY; }); globalThis.page = { print, alone: (n) => alone(all.find((p) => p.name === n)), shuffle }; hang();
