// PlanetForge Camera & Controls — exact smallworlds planet camera math and intuitive mouse controls:
//   Left-drag  : smoothly pans the planet/ground directly under the cursor at metres-per-pixel
//   Right-drag : smoothly rotates heading (yaw) and pitch (-90 deg straight down .. 0 deg horizon)
//   Scroll     : logarithmic altitude zoom from 2 m ground level to 3.2x planet radius orbit
//   WASD / QE  : optional keyboard pan + rotate, R/F zoom in/out

const v3 = {
    add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
    sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
    scale: (a, s) => [a[0] * s, a[1] * s, a[2] * s],
    cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    norm: (a) => {
        const l = Math.hypot(a[0], a[1], a[2]) || 1;
        return [a[0] / l, a[1] / l, a[2] / l];
    },
};

export class PlanetCamera {
    constructor(canvas, radius, { groundHeight = () => 0 } = {}) {
        this.canvas = canvas;
        this.radius = radius;
        this.groundHeight = groundHeight;
        this.fov = 52;
        this.minAlt = 2.0;
        this.maxAlt = radius * 3.2;

        // Exact smallworlds spherical camera state:
        // lat/lon in radians, alt in meters above drawn surface, heading & pitch in degrees (-90 = straight down, 0 = horizon)
        this.lat = 0.22;
        this.lon = 0.45;
        this.alt = radius * 1.95;
        this.heading = 0;
        this.pitch = -90;

        this.keys = new Set();
        this._drag = null;
        this._bindEvents();
    }

    _bindEvents() {
        const el = this.canvas;
        el.addEventListener('pointerdown', (e) => {
            this._drag = { x: e.clientX, y: e.clientY, button: e.button };
            el.setPointerCapture?.(e.pointerId);
        });
        el.addEventListener('pointerup', () => { this._drag = null; });
        el.addEventListener('pointercancel', () => { this._drag = null; });
        el.addEventListener('pointermove', (e) => {
            if (!this._drag) return;
            const dx = e.clientX - this._drag.x;
            const dy = e.clientY - this._drag.y;
            this._drag.x = e.clientX;
            this._drag.y = e.clientY;

            // Right-drag: look around (exact smallworlds heading/pitch)
            if (this._drag.button === 2) {
                this.heading = ((this.heading + dx * 0.22) % 360 + 360) % 360;
                this.pitch = Math.max(-90, Math.min(8, this.pitch - dy * 0.22));
                return;
            }

            // Left-drag: move ground point under cursor smoothly across the sphere (exact smallworlds mpp math!)
            const hPx = el.clientHeight || 1080;
            const mpp = 2 * Math.max(this.alt, 12) * Math.tan(this.fov * Math.PI / 360) / hPx;
            const hd = this.heading * Math.PI / 180;
            const north = (dy * Math.cos(hd) + dx * Math.sin(hd)) * mpp;
            const east = (-dy * Math.sin(hd) + dx * Math.cos(hd)) * -mpp;
            this.lat = Math.max(-1.54, Math.min(1.54, this.lat + north / this.radius));
            this.lon += east / (this.radius * Math.max(0.05, Math.cos(this.lat)));
        });
        el.addEventListener('wheel', (e) => {
            this.alt = Math.max(this.minAlt, Math.min(this.maxAlt, this.alt * Math.pow(1.0015, e.deltaY)));
            e.preventDefault();
        }, { passive: false });
        el.addEventListener('contextmenu', (e) => e.preventDefault());

        window.addEventListener('keydown', (e) => {
            if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT')) return;
            this.keys.add(e.code);
        });
        window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    }

    jumpTo(lat, lon, alt, heading = 0, pitch = -90) {
        this.lat = Math.max(-1.54, Math.min(1.54, lat));
        this.lon = lon;
        this.alt = Math.max(this.minAlt, Math.min(this.maxAlt, alt));
        this.heading = ((heading % 360) + 360) % 360;
        this.pitch = Math.max(-90, Math.min(8, pitch));
    }

    update(dt) {
        const moveScale = Math.max(this.alt, 25) * 0.85 * dt;
        const hd = this.heading * Math.PI / 180;
        let fwdMove = 0, rightMove = 0;
        if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) fwdMove += 1;
        if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) fwdMove -= 1;
        if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) rightMove += 1;
        if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) rightMove -= 1;
        if (fwdMove !== 0 || rightMove !== 0) {
            const north = (fwdMove * Math.cos(hd) - rightMove * Math.sin(hd)) * moveScale;
            const east = (fwdMove * Math.sin(hd) + rightMove * Math.cos(hd)) * moveScale;
            this.lat = Math.max(-1.54, Math.min(1.54, this.lat + north / this.radius));
            this.lon += east / (this.radius * Math.max(0.05, Math.cos(this.lat)));
        }
        if (this.keys.has('KeyQ')) this.heading = ((this.heading - 70 * dt) % 360 + 360) % 360;
        if (this.keys.has('KeyE')) this.heading = (this.heading + 70 * dt) % 360;
        if (this.keys.has('KeyR')) this.alt = Math.max(this.minAlt, this.alt * Math.pow(0.28, dt));
        if (this.keys.has('KeyF')) this.alt = Math.min(this.maxAlt, this.alt * Math.pow(3.5, dt));
    }

    // Exact smallworlds cameraFrame() coordinate basis:
    // up = [cos(lat)*sin(lon), sin(lat), cos(lat)*cos(lon)]
    frame() {
        const cl = Math.cos(this.lat), sl = Math.sin(this.lat);
        const up = [cl * Math.sin(this.lon), sl, cl * Math.cos(this.lon)];
        const east = v3.norm(v3.cross([0, 1, 0], up));
        const north = v3.cross(up, east);
        const hd = this.heading * Math.PI / 180;
        const pt = this.pitch * Math.PI / 180;
        const level = v3.add(v3.scale(north, Math.cos(hd)), v3.scale(east, Math.sin(hd)));
        const right = v3.sub(v3.scale(east, Math.cos(hd)), v3.scale(north, Math.sin(hd)));
        const fwd = v3.add(v3.scale(level, Math.cos(pt)), v3.scale(up, Math.sin(pt)));
        const camUp = v3.cross(right, fwd);
        const surface = this.radius + this.groundHeight(up);
        const pos = v3.scale(up, surface + this.alt);
        const horizon = Math.sqrt(Math.max(this.alt, 10) * (2 * this.radius + Math.max(this.alt, 10)));
        const near = Math.max(0.25, Math.min(this.alt * 0.015, 250.0));
        const far = Math.max(horizon * 1.45 + 60000, this.radius * 4.5);
        return {
            up, east, north, fwd, camUp, right, pos,
            surface, alt: this.alt, near, far, fov: this.fov,
            target: v3.add(pos, v3.scale(fwd, Math.max(this.alt, 100))),
        };
    }
}
