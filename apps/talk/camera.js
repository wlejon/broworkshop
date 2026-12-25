// Our picture: the camera's newest one, drawn on a small canvas, whose stream
// is what the others are sent. Opened by a click and by nothing else.

const WIDTH = 640, HEIGHT = 480, FPS = 24;

export class Camera {
    /** @param {function(string)} onLost the camera stopped by itself, and why */
    constructor(onLost) {
        this.onLost = onLost;
        this.canvas = document.createElement('canvas');
        this.canvas.className = 'mine';
        this.canvas.width = WIDTH;
        this.canvas.height = HEIGHT;
        this.context = this.canvas.getContext('2d');
        this.device = null;
        this.track = null;
        this.asked = 0;
    }

    get on() { return !!this.track; }

    static async list() {
        try { return await bro.camera.devices(); } catch (_) { return []; }
    }

    /** Resolves with the track to send, or null when it was closed again meanwhile. */
    async open(id) {
        const asked = ++this.asked;
        const options = {
            width: WIDTH, height: HEIGHT, fps: 30,
            onFrame: () => this.draw(),
            onError: () => { if (this.on) { this.close(); this.onLost('The camera stopped.'); } },
        };
        if (id && (await Camera.list()).some((d) => d.id === id)) options.id = id;
        const device = await bro.camera.open(options);
        if (asked !== this.asked) {
            device.close();
            return null;
        }
        this.device = device;
        this.track = this.canvas.captureStream(FPS).getVideoTracks()[0];
        return this.track;
    }

    draw() {
        const p = this.device && this.device.read();
        if (!p) return;
        // The canvas has the camera's shape, and is never larger than what was asked for.
        const scale = Math.min(1, WIDTH / p.width);
        const w = Math.round(p.width * scale), h = Math.round(p.height * scale);
        if (this.canvas.width !== w || this.canvas.height !== h) {
            this.canvas.width = w;
            this.canvas.height = h;
        }
        const image = new ImageData(new Uint8ClampedArray(p.data.buffer, p.data.byteOffset, p.data.byteLength), p.width, p.height);
        if (scale === 1) return this.context.putImageData(image, 0, 0);
        if (!this.whole) this.whole = document.createElement('canvas');
        if (this.whole.width !== p.width || this.whole.height !== p.height) {
            this.whole.width = p.width;
            this.whole.height = p.height;
        }
        this.whole.getContext('2d').putImageData(image, 0, 0);
        this.context.drawImage(this.whole, 0, 0, w, h);
    }

    close() {
        this.asked++;
        if (this.track) this.track.stop();
        if (this.device) this.device.close();
        this.track = null;
        this.device = null;
        this.context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
}
