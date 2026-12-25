// Small pictures of a film's length, one a second, off the page's thread.
onmessage = ({ data: { id, path, seconds, height } }) => {
    try {
        const count = Math.max(1, Math.min(240, Math.round(seconds))), s = bro.media.thumbnails(path, { count, height });
        if (!s) throw new Error('no pictures in it');
        // In rows, so that a long film's is not one picture wider than a graphics card takes.
        const across = Math.min(s.count, 32), down = Math.ceil(s.count / across), row = s.width * 4, data = new Uint8ClampedArray(across * down * s.height * row);
        for (let i = 0; i < s.count; i++) for (let y = 0; y < s.height; y++) { const from = (y * s.count + i) * row; data.set(s.data.subarray(from, from + row), ((Math.floor(i / across) * s.height + y) * across + i % across) * row); }
        postMessage({ id, width: s.width, height: s.height, count: s.count, across, down, data }, [data.buffer]);
    } catch (e) { postMessage({ id, error: String(e.message ?? e) }); }
};
