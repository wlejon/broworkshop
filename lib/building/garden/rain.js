// rain.js: how large a rain garden has to be for the roof that runs into it.

/** Rain (mm) that falls within so many minutes about once in five years, rounded, for the middle of Europe. */
export const STORMS = [[15, 17], [60, 28], [180, 36], [360, 43], [720, 50], [1440, 59]];
/** How fast water goes into a soil, in metres a second. */
export const SOILS = { sand: 5e-5, loam: 1e-5, clay: 1e-6 };

/**
 * The ground a rain garden needs: { area, volume, hours, minutes }: m2 of its floor, m3 it holds when full, the hours
 * until it is empty again and the length of the storm that fills it. Water stands no deeper than `depth`; half the
 * soil's rate is reckoned with, for not all of it is ever wet through, and a tenth of the roof's rain is lost.
 */
export function rainGardenFor(roof, { soil = 'loam', depth = 0.2, storms = STORMS } = {}) {
    const rate = typeof soil === 'number' ? soil : SOILS[soil];
    if (!rate) throw new RangeError(`building: '${soil}' is not a soil: ${Object.keys(SOILS).join(', ')}`);
    let area = 0, minutes = storms[0][0];
    // What falls on the roof and into it, less what soaks away meanwhile, has to have room in it.
    for (const [m, mm] of storms) { const room = depth + rate / 2 * m * 60 - mm / 1000, a = room > 0 ? roof * 0.9 * mm / 1000 / room : Infinity; if (a > area) { area = a; minutes = m; } }
    return { area, volume: area * depth, hours: depth / (rate / 2) / 3600, minutes };
}
