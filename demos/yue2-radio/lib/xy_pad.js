// Tactile 2D XY Control Pad for calibrated YuE2 deep-residual spaces.
//
// Coordinates are normalized in [-1, 1] x [-1, 1] where:
//   x = -1 (west) .. +1 (east)
//   y = -1 (south) .. +1 (north)
// Dragging updates continuously; double-click or right-click recenters to (0, 0).

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function createXYPad(canvas, opts) {
    const o = Object.assign({
        north: 'HIGH',
        south: 'LOW',
        west: 'LEFT',
        east: 'RIGHT',
        accent: '#e6a23c',
        accentRgb: '230, 162, 60',
        onChange: null,
        onCommit: null,
    }, opts || {});

    let x = 0, y = 0;
    let dragging = false;
    let hover = false;
    let W = 0, H = 0, g = null;

    function ensureSize() {
        const r = canvas.getBoundingClientRect();
        if (r.width < 10 || r.height < 10) return false;
        const dpr = window.devicePixelRatio || 1;
        const w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
        if (w !== W || h !== H || !g) {
            canvas.width = W = w;
            canvas.height = H = h;
            g = canvas.getContext('2d');
        }
        return true;
    }

    function draw() {
        if (!ensureSize()) return;
        const dpr = window.devicePixelRatio || 1;
        const padX = 14 * dpr;
        const padY = 16 * dpr;
        const innerW = W - padX * 2;
        const innerH = H - padY * 2;
        const cx = padX + ((x + 1) * 0.5) * innerW;
        const cy = padY + ((1 - y) * 0.5) * innerH;
        const midX = padX + innerW * 0.5;
        const midY = padY + innerH * 0.5;

        g.clearRect(0, 0, W, H);

        // Subtle radial warmth around puck
        const glow = g.createRadialGradient(cx, cy, 2 * dpr, cx, cy, Math.max(W, H) * 0.52);
        glow.addColorStop(0, `rgba(${o.accentRgb}, ${dragging ? 0.30 : 0.19})`);
        glow.addColorStop(0.55, `rgba(${o.accentRgb}, 0.05)`);
        glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
        g.fillStyle = glow;
        g.fillRect(0, 0, W, H);

        // Fine 4x4 studio grid
        g.strokeStyle = 'rgba(255, 255, 255, 0.055)';
        g.lineWidth = Math.max(1, dpr * 0.8);
        g.beginPath();
        for (let i = 1; i <= 3; i++) {
            const gx = padX + (innerW * i) / 4;
            const gy = padY + (innerH * i) / 4;
            g.moveTo(gx, padY); g.lineTo(gx, H - padY);
            g.moveTo(padX, gy); g.lineTo(W - padX, gy);
        }
        g.stroke();

        // Center axes (origin crosshair)
        g.strokeStyle = 'rgba(255, 255, 255, 0.13)';
        g.lineWidth = Math.max(1, dpr);
        g.beginPath();
        g.moveTo(midX, padY); g.lineTo(midX, H - padY);
        g.moveTo(padX, midY); g.lineTo(W - padX, midY);
        g.stroke();

        // Crisp in-canvas pole labels (zero CSS writing-mode quirks)
        g.font = `600 ${Math.round(8.5 * dpr)}px Consolas, monospace`;
        g.fillStyle = 'rgba(154, 164, 186, 0.72)';
        g.textAlign = 'center';
        g.textBaseline = 'top';
        g.fillText(o.north, midX, 4 * dpr);
        g.textBaseline = 'bottom';
        g.fillText(o.south, midX, H - 4 * dpr);
        g.textBaseline = 'middle';
        g.textAlign = 'left';
        g.fillText(o.west, 6 * dpr, midY - 7 * dpr);
        g.textAlign = 'right';
        g.fillText(o.east, W - 6 * dpr, midY - 7 * dpr);

        // Vector tether from origin (0,0) to puck
        const dist = Math.hypot(x, y);
        if (dist > 0.02) {
            g.strokeStyle = `rgba(${o.accentRgb}, 0.55)`;
            g.lineWidth = 1.6 * dpr;
            g.beginPath();
            g.moveTo(midX, midY);
            g.lineTo(cx, cy);
            g.stroke();
        }

        // Origin dot
        g.fillStyle = 'rgba(255, 255, 255, 0.25)';
        g.beginPath();
        g.arc(midX, midY, 2.2 * dpr, 0, Math.PI * 2);
        g.fill();

        // Puck crosshair hairlines
        g.strokeStyle = `rgba(${o.accentRgb}, 0.22)`;
        g.lineWidth = 1 * dpr;
        g.beginPath();
        g.moveTo(cx, padY); g.lineTo(cx, H - padY);
        g.moveTo(padX, cy); g.lineTo(W - padX, cy);
        g.stroke();

        // Puck outer ring + core
        const rOuter = (dragging ? 9.5 : hover ? 8.5 : 7.5) * dpr;
        g.fillStyle = `rgba(${o.accentRgb}, 0.24)`;
        g.beginPath();
        g.arc(cx, cy, rOuter + 4 * dpr, 0, Math.PI * 2);
        g.fill();

        g.fillStyle = o.accent;
        g.beginPath();
        g.arc(cx, cy, rOuter, 0, Math.PI * 2);
        g.fill();

        g.fillStyle = '#0c0d10';
        g.beginPath();
        g.arc(cx, cy, 3 * dpr, 0, Math.PI * 2);
        g.fill();
    }

    function fromPointer(e) {
        const r = canvas.getBoundingClientRect();
        const padX = 14, padY = 16;
        const nx = ((e.clientX - r.left - padX) / Math.max(1, r.width - padX * 2)) * 2 - 1;
        const ny = 1 - ((e.clientY - r.top - padY) / Math.max(1, r.height - padY * 2)) * 2;
        x = Math.abs(nx) < 0.04 ? 0 : clamp(nx, -1, 1);
        y = Math.abs(ny) < 0.04 ? 0 : clamp(ny, -1, 1);
        draw();
        if (o.onChange) o.onChange(x, y);
    }

    canvas.addEventListener('pointerdown', (e) => {
        if (e.button === 2) return;
        dragging = true;
        try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        fromPointer(e);
    });
    canvas.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        fromPointer(e);
    });
    const endDrag = () => {
        if (!dragging) return;
        dragging = false;
        draw();
        if (o.onCommit) o.onCommit(x, y);
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('pointerenter', () => { hover = true; draw(); });
    canvas.addEventListener('pointerleave', () => { hover = false; draw(); });
    canvas.addEventListener('dblclick', () => {
        x = 0; y = 0; draw();
        if (o.onChange) o.onChange(0, 0);
        if (o.onCommit) o.onCommit(0, 0);
    });
    canvas.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        x = 0; y = 0; draw();
        if (o.onChange) o.onChange(0, 0);
        if (o.onCommit) o.onCommit(0, 0);
    });

    return {
        set(nx, ny) {
            x = clamp(Number(nx) || 0, -1, 1);
            y = clamp(Number(ny) || 0, -1, 1);
            draw();
        },
        get() { return { x, y }; },
        redraw: draw,
    };
}
