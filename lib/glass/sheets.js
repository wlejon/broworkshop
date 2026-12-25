/**
 * The glasses. Each is what it lets through at 3 mm (linear red, green, blue), and what makes it glass and not a filter:
 *
 *   to       the colour it runs into in streaks (default its own, as thicker and thinner metal gives it)
 *   streak   how unevenly it is coloured (0 to 1): pot metal 0.3, a flashed ruby more
 *   ream     how wavy its faces are: what is behind it wanders, and its light on the floor has veins
 *   haze     how much of the light it scatters, so that it glows by itself (0 clear, 1 opal)
 *   seed     bubbles to the square centimetre
 */
export const SHEETS = {
    clear: { t: [0.86, 0.90, 0.87], streak: 0.1, ream: 1.2, haze: 0.05, seed: 0.5 },
    pale: { t: [0.74, 0.82, 0.66], to: [0.80, 0.80, 0.62], streak: 0.5, ream: 1.2, haze: 0.2, seed: 0.7 },
    white: { t: [0.86, 0.85, 0.76], streak: 0.25, ream: 0.8, haze: 0.45, seed: 0.2 },
    silver: { t: [0.66, 0.76, 0.80], to: [0.80, 0.82, 0.78], streak: 0.7, ream: 1, haze: 0.35, seed: 0.3 },
    ruby: { t: [0.62, 0.008, 0.012], to: [0.86, 0.10, 0.02], streak: 0.8, ream: 0.8, haze: 0.08, seed: 0.4 },
    rose: { t: [0.78, 0.26, 0.27], to: [0.86, 0.42, 0.30], streak: 0.7, ream: 0.9, haze: 0.15, seed: 0.3 },
    plum: { t: [0.22, 0.022, 0.10], to: [0.32, 0.03, 0.08], streak: 0.6, ream: 0.9, haze: 0.08, seed: 0.4 },
    violet: { t: [0.24, 0.07, 0.42], to: [0.40, 0.09, 0.36], streak: 0.7, ream: 0.9, haze: 0.08, seed: 0.4 },
    orange: { t: [0.90, 0.24, 0.012], to: [0.94, 0.44, 0.03], streak: 0.8, ream: 0.8, haze: 0.12, seed: 0.3 },
    amber: { t: [0.88, 0.42, 0.03], to: [0.76, 0.24, 0.01], streak: 0.6, ream: 0.9, haze: 0.08, seed: 0.5 },
    gold: { t: [0.94, 0.60, 0.05], to: [0.96, 0.72, 0.14], streak: 0.7, ream: 0.9, haze: 0.12, seed: 0.4 },
    'pale gold': { t: [0.93, 0.76, 0.34], to: [0.92, 0.80, 0.50], streak: 0.7, ream: 1, haze: 0.15, seed: 0.5 },
    buff: { t: [0.80, 0.55, 0.28], to: [0.84, 0.66, 0.40], streak: 0.6, ream: 0.8, haze: 0.3, seed: 0.3 },
    tawny: { t: [0.46, 0.17, 0.035], to: [0.62, 0.27, 0.05], streak: 0.8, ream: 0.9, haze: 0.12, seed: 0.4 },
    brown: { t: [0.20, 0.062, 0.018], to: [0.30, 0.10, 0.025], streak: 0.7, ream: 0.9, haze: 0.08, seed: 0.4 },
    olive: { t: [0.24, 0.24, 0.04], to: [0.34, 0.27, 0.05], streak: 0.6, ream: 0.9, haze: 0.08, seed: 0.4 },
    reed: { t: [0.46, 0.52, 0.06], to: [0.60, 0.58, 0.10], streak: 0.7, ream: 0.9, haze: 0.1, seed: 0.4 },
    willow: { t: [0.22, 0.42, 0.10], to: [0.38, 0.52, 0.14], streak: 0.8, ream: 0.9, haze: 0.1, seed: 0.4 },
    grass: { t: [0.24, 0.52, 0.07], to: [0.38, 0.58, 0.10], streak: 0.7, ream: 0.9, haze: 0.1, seed: 0.4 },
    green: { t: [0.05, 0.36, 0.09], to: [0.12, 0.46, 0.10], streak: 0.7, ream: 0.9, haze: 0.08, seed: 0.4 },
    'deep green': { t: [0.018, 0.12, 0.055], to: [0.03, 0.18, 0.06], streak: 0.6, ream: 0.9, haze: 0.06, seed: 0.4 },
    aqua: { t: [0.34, 0.72, 0.68], to: [0.50, 0.78, 0.70], streak: 0.7, ream: 1.3, haze: 0.1, seed: 0.6 },
    river: { t: [0.08, 0.42, 0.66], to: [0.14, 0.54, 0.66], streak: 0.8, ream: 1.3, haze: 0.08, seed: 0.5 },
    steel: { t: [0.26, 0.42, 0.58], to: [0.36, 0.50, 0.58], streak: 0.7, ream: 1.2, haze: 0.12, seed: 0.4 },
    heron: { t: [0.24, 0.34, 0.54], to: [0.36, 0.46, 0.60], streak: 0.9, ream: 0.9, haze: 0.2, seed: 0.3 },
    slate: { t: [0.095, 0.15, 0.24], to: [0.14, 0.20, 0.28], streak: 0.7, ream: 1, haze: 0.08, seed: 0.4 },
    sky: { t: [0.46, 0.70, 0.86], to: [0.62, 0.80, 0.86], streak: 0.8, ream: 1, haze: 0.18, seed: 0.5 },
    blue: { t: [0.030, 0.17, 0.62], to: [0.06, 0.26, 0.68], streak: 0.7, ream: 1, haze: 0.06, seed: 0.5 },
    cobalt: { t: [0.026, 0.095, 0.62], to: [0.05, 0.16, 0.70], streak: 0.7, ream: 0.9, haze: 0.07, seed: 0.5 },
    'deep blue': { t: [0.010, 0.040, 0.38], to: [0.02, 0.07, 0.48], streak: 0.7, ream: 0.9, haze: 0.05, seed: 0.5 },
    midnight: { t: [0.006, 0.008, 0.045], to: [0.012, 0.016, 0.075], streak: 0.6, ream: 0.9, haze: 0.04, seed: 0.4 },
    'night violet': { t: [0.045, 0.018, 0.19], to: [0.08, 0.025, 0.22], streak: 0.7, ream: 0.9, haze: 0.06, seed: 0.4 },
    'hill blue': { t: [0.15, 0.27, 0.62], to: [0.24, 0.38, 0.66], streak: 0.8, ream: 0.9, haze: 0.14, seed: 0.4 },
    bottle: { t: [0.012, 0.20, 0.12], to: [0.03, 0.27, 0.14], streak: 0.6, ream: 1.1, haze: 0.06, seed: 0.8 },
    bark: { t: [0.085, 0.036, 0.022], to: [0.14, 0.06, 0.03], streak: 0.8, ream: 0.9, haze: 0.08, seed: 0.3 },
    moon: { t: [0.90, 0.87, 0.66], to: [0.84, 0.86, 0.76], streak: 0.6, ream: 0.7, haze: 0.5, seed: 0.3 },
    sun: { t: [0.97, 0.82, 0.24], to: [0.97, 0.88, 0.42], streak: 0.6, ream: 0.8, haze: 0.4, seed: 0.3 },
    'rose water': { t: [0.66, 0.36, 0.48], to: [0.78, 0.50, 0.50], streak: 0.8, ream: 1.3, haze: 0.12, seed: 0.5 },
    'gold water': { t: [0.90, 0.58, 0.14], to: [0.92, 0.68, 0.28], streak: 0.8, ream: 1.3, haze: 0.1, seed: 0.5 },
    night: { t: [0.006, 0.012, 0.17], to: [0.012, 0.022, 0.24], streak: 0.6, ream: 0.9, haze: 0.04, seed: 0.5 },
};

/** The glass of that name; one of your own, `{ t, ... }`, is taken as it is. */
export function sheet(name) {
    const s = typeof name === 'string' ? SHEETS[name] : name; if (!s?.t) throw new Error(`no glass '${typeof name === 'string' ? name : JSON.stringify(name)}': ${Object.keys(SHEETS).join(', ')}`);
    return { to: s.t, streak: 0.3, ream: 1, haze: 0.1, seed: 0.4, ...s };
}
