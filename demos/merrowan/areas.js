// What is known by a wide name: the country, its sea and bays, ranges, woods, isles. Placed by hand, looking at the map.
const SEA = '#3a6f8c', HILL = '#7a5a44', WOOD = '#4c6b3a', wide = (text, at, px, o = {}) => ({ text, at, px, ...o }), along = (text, line, px, o = {}) => ({ text, line, px, every: 1e9, ...o });
export const areas = [
    wide('MERROWAN', [103, 95], 40, { space: 26, fill: 'rgba(92,62,52,0.62)', until: 13, rank: 120, weight: 400 }),
    wide('THE\nWESTERN\nSEA', [13, 26], 24, { space: 7, slant: true, fill: SEA, until: 40, rank: 110 }),
    wide('Keld Bay', [38, 113], 15, { space: 2, slant: true, fill: SEA, until: 120 }), wide('Arren\nSound', [134.5, 146], 15, { space: 1.5, slant: true, fill: SEA, until: 120 }),
    wide('Skerrin\nSound', [36, 62], 14, { space: 1.5, slant: true, fill: SEA, until: 120 }), wide('Sennmouth Roads', [38, 22], 13, { space: 1, slant: true, fill: SEA, least: 9, until: 160 }), wide('The Shoals', [96, 162], 13, { space: 2, slant: true, fill: SEA, least: 8, until: 160 }),
    along('THE HIGH HARROWS', [[190, 44], [180, 62], [176, 76], [179, 92], [186, 108], [198, 124]], 21, { space: 11, fill: HILL, until: 26, rank: 105, off: -26, halo: 'rgba(247,240,228,0.45)' }),
    along('CARROW FELLS', [[112, 14], [132, 22], [148, 31], [166, 42]], 15, { space: 6, fill: HILL, until: 44, rank: 86, halo: 'rgba(247,240,228,0.55)' }),
    along('THE OLD DOWNS', [[64, 106], [84, 118], [102, 131], [112, 143]], 15, { space: 6, fill: HILL, until: 44, rank: 86, halo: 'rgba(247,240,228,0.55)' }),
    along('SORREL HEIGHTS', [[196, 34], [210, 22], [228, 9]], 14, { space: 5, fill: HILL, until: 44, rank: 85, halo: 'rgba(247,240,228,0.55)' }),
    ...[['Carrow Forest', 147, 31], ['Glas Forest', 139, 92], ['Hollin Chase', 62, 102], ['Merle Wood', 117, 151], ['Tamsel Wood', 151, 78], ['Whinney Wood', 36, 91]].map(([t, x, y]) => wide(t, [x, y], 13, { slant: true, space: 1, fill: WOOD, least: 13, until: 130, rank: 58, halo: 'rgba(226,236,208,0.6)' })),
    ...[['GREAT\nSKERRIN', 18, 59, 12], ['Little Holm', 19, 124, 12], ['ULLINAY', 29.5, 145, 12], ['Merrow Holm', 139.7, 167, 12]].map(([t, x, y, px]) => wide(t, [x, y], px, { space: 1, fill: '#4b4038', until: 90, rank: 84 })),
];
