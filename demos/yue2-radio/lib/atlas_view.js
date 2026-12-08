// The atlas map's view: zoom and pan over the plane, and the − / + / Fit
// buttons drawn in its top-right corner.
//
// The view is `zoom` × magnification centred on (u, v), both fractions of
// the whole plane (0..1, v up); zoom 1 shows all of it. Pixel positions are
// canvas backing pixels, inside a padding of padX × padY CSS px.

export const MAX_ZOOM = 8;

/**
 * @param {() => {W:number, H:number, dpr:number}} size  the canvas backing now
 * @param {{padX:number, padY:number, onChange:() => void}} o
 */
export function createAtlasView(size, o) {
    let zoom = 1, u0 = 0.5, v0 = 0.5;

    const geo = () => {
        const { W, H, dpr } = size();
        return {
            W, H, dpr,
            left: o.padX * dpr, bottom: H - o.padY * dpr,
            iw: Math.max(1, W - 2 * o.padX * dpr),
            ih: Math.max(1, H - 2 * o.padY * dpr),
        };
    };

    function clamp() {
        zoom = Math.max(1, Math.min(MAX_ZOOM, zoom));
        const h = 0.5 / zoom;
        u0 = Math.max(h, Math.min(1 - h, u0));
        v0 = Math.max(h, Math.min(1 - h, v0));
    }

    /** Screen pixel -> plane fraction. */
    function fracOfPx(px, py) {
        const k = geo();
        return [
            u0 - 0.5 / zoom + (px - k.left) / k.iw / zoom,
            v0 - 0.5 / zoom + (k.bottom - py) / k.ih / zoom,
        ];
    }

    /** Plane fraction -> screen pixel. */
    function pxOfFrac(u, v) {
        const k = geo();
        return [
            k.left + (u - u0 + 0.5 / zoom) * zoom * k.iw,
            k.bottom - (v - v0 + 0.5 / zoom) * zoom * k.ih,
        ];
    }

    /** Zoom by `factor`, keeping the plane point under (px, py) in place. */
    function zoomAt(px, py, factor) {
        const k = geo();
        const [u, v] = fracOfPx(px, py);
        const fx = (px - k.left) / k.iw;
        const fy = (k.bottom - py) / k.ih;
        zoom = Math.max(1, Math.min(MAX_ZOOM, zoom * factor));
        u0 = u - fx / zoom + 0.5 / zoom;
        v0 = v - fy / zoom + 0.5 / zoom;
        clamp();
        o.onChange();
    }

    function panBy(dx, dy) {
        const k = geo();
        u0 -= dx / k.iw / zoom;
        v0 += dy / k.ih / zoom;
        clamp();
        o.onChange();
    }

    /** Back to the whole plane; `quiet` skips the redraw. */
    function reset(quiet) {
        const changed = zoom !== 1 || u0 !== 0.5 || v0 !== 0.5;
        zoom = 1; u0 = 0.5; v0 = 0.5;
        if (changed && !quiet) o.onChange();
    }

    const zoomed = () => zoom > 1.001;

    function buttons() {
        const { W, dpr } = geo();
        const s = Math.round(22 * dpr), gap = Math.round(4 * dpr);
        const y = Math.round(24 * dpr);
        let x = W - Math.round(10 * dpr);
        const out = [];
        const add = (id, label, w) => { x -= w; out.push({ id, label, x, y, w, h: s }); x -= gap; };
        if (zoomed()) add('fit', 'Fit', Math.round(34 * dpr));
        add('in', '+', s);
        add('out', '−', s);
        return out;
    }

    function buttonAt(px, py) {
        for (const b of buttons()) {
            if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return b;
        }
        return null;
    }

    /** A press on a button: zoom by a step about the centre, or fit. */
    function press(b) {
        const { W, H } = geo();
        if (b.id === 'fit') reset();
        else zoomAt(W / 2, H / 2, b.id === 'in' ? 1.5 : 1 / 1.5);
    }

    function drawButtons(g, hoverId) {
        const { dpr } = geo();
        const bs = buttons();
        g.textAlign = 'center'; g.textBaseline = 'middle';
        for (const b of bs) {
            const off = (b.id === 'out' && !zoomed()) || (b.id === 'in' && zoom >= MAX_ZOOM - 0.001);
            g.fillStyle = hoverId === b.id && !off ? 'rgba(40, 46, 60, 0.95)' : 'rgba(18, 21, 29, 0.88)';
            g.strokeStyle = 'rgba(255, 255, 255, 0.14)';
            g.lineWidth = 1 * dpr;
            g.beginPath();
            g.roundRect(b.x + 0.5, b.y + 0.5, b.w, b.h, 6 * dpr);
            g.fill(); g.stroke();
            g.fillStyle = off ? 'rgba(160, 170, 190, 0.35)' : '#dfe5f1';
            g.font = b.id === 'fit'
                ? `600 ${Math.round(10.5 * dpr)}px "Segoe UI", sans-serif`
                : `600 ${Math.round(15 * dpr)}px "Segoe UI", sans-serif`;
            g.fillText(b.label, Math.round(b.x + b.w / 2), Math.round(b.y + b.h / 2));
        }
        if (zoomed()) {
            const last = bs[bs.length - 1];
            g.font = `600 ${Math.round(9.5 * dpr)}px Consolas, monospace`;
            g.fillStyle = 'rgba(190, 200, 220, 0.7)';
            g.textAlign = 'right';
            g.fillText(`${zoom.toFixed(1)}×`, Math.round(last.x - 6 * dpr), Math.round(last.y + last.h / 2));
        }
    }

    return {
        get zoom() { return zoom; },
        get u() { return u0; },
        get v() { return v0; },
        zoomed, fracOfPx, pxOfFrac, zoomAt, panBy, reset,
        buttonAt, press, drawButtons,
    };
}
