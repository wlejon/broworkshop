// glow.js — the light hot soot gives, by its heat: Planck's law over the
// eye's colour matching (CIE 1931, as Wyman, Sloan and Shirley fit it),
// with soot's emissivity, which falls as 1/λ (Dalzell and Sarofim), made
// linear sRGB in cd/m2. The flame's shader (flame.bk) reads it as a
// texture over heat.

/** The table's heats, K: its first entry's, its last's, and how many it has. */
export const GLOW_FROM = 500, GLOW_TO = 2500, GLOW_N = 128;

/** Soot's absorption per its volume fraction at 550 nm (1/m): 6.3 / λ. */
export const SOOT_KAPPA_550 = 6.3 / 550e-9;

const lobe = (l, mu, s1, s2) => { const t = (l - mu) / (l < mu ? s1 : s2); return Math.exp(-0.5 * t * t); };
const xBar = (l) => 1.056 * lobe(l, 599.8, 37.9, 31.0) + 0.362 * lobe(l, 442.0, 16.0, 26.7) - 0.065 * lobe(l, 501.1, 20.4, 26.2);
const yBar = (l) => 0.821 * lobe(l, 568.8, 46.9, 40.5) + 0.286 * lobe(l, 530.9, 16.3, 31.1);
const zBar = (l) => 1.217 * lobe(l, 437.0, 11.8, 36.0) + 0.681 * lobe(l, 459.0, 26.0, 13.8);

/** A black body's spectral radiance at λ m and T K, W/(m2 sr m). */
export function planck(lambda, T) {
    return 1.191042953e-16 / lambda ** 5 / Math.expm1(0.0143877735 / (lambda * T));
}

/**
 * The light of soot at T K, linear sRGB cd/m2 per unit of its optical depth
 * at 550 nm (its absorption there times the path): thin, so that a path of
 * optical depth d glows d times it.
 */
export function sootGlow(T) {
    let X = 0, Y = 0, Z = 0;
    for (let nm = 380; nm <= 780; nm += 5) {
        const b = planck(nm * 1e-9, T) * (550 / nm) * 5e-9;
        X += b * xBar(nm); Y += b * yBar(nm); Z += b * zBar(nm);
    }
    X *= 683; Y *= 683; Z *= 683;
    return [3.2406 * X - 1.5372 * Y - 0.4986 * Z, -0.9689 * X + 1.8758 * Y + 0.0415 * Z, 0.0557 * X - 0.2040 * Y + 1.0570 * Z].map((v) => Math.max(v, 0));
}

/**
 * The soot in a flame's sheet, finer than a fire's cells, is as hot as the
 * flame (K), hotter than any cell's mean: where gas burns it sends out at
 * least FLAMELET_SHARE of the heat it gives as light at that heat (as fire
 * codes radiate a share of the heat where it burns, FDS's).
 */
export const FLAMELET_HEAT = 1600, FLAMELET_SHARE = 0.3;

/** The light of a watt soot radiates at T K: candela, linear sRGB and their luminance. */
export function sootLightPerWatt(T) {
    const c = sootGlow(T), watts = 4 * 1862 * T * 5.670374e-8 * T ** 4 / SOOT_KAPPA_550;
    return [...c, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]].map((v) => v / watts);
}

/**
 * The table, as setShaderTexture takes it: row 0, GLOW_N heats, rgb and their
 * luminance (sootGlow); row 1, the light a watt of a flame's sheet gives
 * (sootLightPerWatt at FLAMELET_HEAT), the same along it.
 */
export function glowTexture() {
    const data = new Float32Array(GLOW_N * 8), sheet = sootLightPerWatt(FLAMELET_HEAT);
    for (let i = 0; i < GLOW_N; i++) {
        const T = GLOW_FROM + (GLOW_TO - GLOW_FROM) * i / (GLOW_N - 1), c = sootGlow(T);
        data.set([...c, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]], 4 * i);
        data.set(sheet, 4 * (GLOW_N + i));
    }
    return { data, width: GLOW_N, height: 2, channels: 4, format: 'float32' };
}
