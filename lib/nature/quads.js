// quads.js — a square of the world in square tiles, finer the nearer the eye:
// what the ground (terrain.js) and the sea (sea.js) are drawn in.

/** A tile of side T gives way to coarser ones past this many T (tile.bk's and sea.bk's too). */
const REACHES = 6;

/**
 * The tiles of the land `reach` m each way about the origin for an eye at
 * `eye`, `over` m over it, in `levels` sizes, each twice the last:
 * each(level, i, j, side, x0, z0), its place in its own widths and where it
 * starts (m). wants(x0, z0, side) says whether any of one is wanted.
 */
export function quadsAbout(eye, over, { reach, levels, wants = () => true }, each) {
    const least = 2 * reach / 2 ** (levels - 1);
    const visit = (level, i, j) => {
        const side = least * 2 ** level, x0 = i * side - reach, z0 = j * side - reach;
        if (!wants(x0, z0, side)) return;
        const d = Math.hypot(Math.max(0, x0 - eye[0], eye[0] - x0 - side), Math.max(0, z0 - eye[2], eye[2] - z0 - side), over);
        if (level && d < REACHES * side / 2) for (let k = 0; k < 4; k++) visit(level - 1, 2 * i + (k & 1), 2 * j + (k >> 1));
        else each(level, i, j, side, x0, z0);
    };
    visit(levels - 1, 0, 0);
}
