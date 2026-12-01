// lib/mech/materials.js — SI material grades, PBR shader material IDs, and faction liveries.
// Pure data + linear sRGB conversion helpers shared across Designer, Renderer, and Sim.

export const M = {
    STEEL: 0,       // machined steel / gun barrels / structural joints
    PAINT: 1,       // painted armor plating with procedural micro-peel + edge wear
    CAST: 2,        // dark oxide / cast alloy frame & housings
    CARBON: 3,      // woven carbon-fiber composite
    TITANIUM: 4,    // brushed aerospace titanium
    RUBBER: 5,      // lugged tires, tracks, seals, shock pads
    ALU: 6,         // bead-blasted aluminum ducts & baffles
    GLOW: 7,        // emissive visors, thrusters, reactor vents, thermal fins
    CHROME: 8,      // hard-chromed hydraulic piston rods
    CANOPY: 9,      // dark tinted cockpit canopy glass
};

export const MATERIAL_GRADES = {
    carbon_composite: {
        id: 'carbon_composite',
        label: 'Carbon Composite',
        short: 'CFRP',
        densityKgM3: 1650,
        armorFactor: 0.65,
        dragFactor: 0.90,
        heatCapacity: 0.75,
        shaderMat: M.CARBON,
        tint: [0.16, 0.17, 0.19],
        costPerKg: 55,
    },
    aero_titanium: {
        id: 'aero_titanium',
        label: 'Aero Titanium',
        short: 'Ti-6Al',
        densityKgM3: 4430,
        armorFactor: 1.05,
        dragFactor: 0.95,
        heatCapacity: 1.05,
        shaderMat: M.TITANIUM,
        tint: [0.56, 0.58, 0.62],
        costPerKg: 38,
    },
    rha_steel: {
        id: 'rha_steel',
        label: 'RHA Combat Steel',
        short: 'RHA',
        densityKgM3: 7850,
        armorFactor: 1.40,
        dragFactor: 1.0,
        heatCapacity: 1.25,
        shaderMat: M.PAINT,
        tint: [0.42, 0.45, 0.48],
        costPerKg: 6,
    },
    tungsten_plate: {
        id: 'tungsten_plate',
        label: 'Tungsten-Carbide Plate',
        short: 'W-Carb',
        densityKgM3: 14500,
        armorFactor: 2.35,
        dragFactor: 1.05,
        heatCapacity: 1.60,
        shaderMat: M.CAST,
        tint: [0.22, 0.23, 0.26],
        costPerKg: 26,
    },
    reactive_ceramic: {
        id: 'reactive_ceramic',
        label: 'Reactive Ceramic Composite',
        short: 'ERA-C',
        densityKgM3: 3950,
        armorFactor: 1.55,
        dragFactor: 1.02,
        heatCapacity: 1.40,
        shaderMat: M.PAINT,
        tint: [0.46, 0.47, 0.44],
        costPerKg: 18,
    },
};

export const MATERIAL_LIST = Object.values(MATERIAL_GRADES);

export function getMaterialGrade(id) {
    return MATERIAL_GRADES[id] || MATERIAL_GRADES.aero_titanium;
}

export const LIVERIES = {
    vanguard: {
        id: 'vanguard',
        name: 'Vanguard Gunmetal',
        primary: '#465260',
        secondary: '#2b323b',
        frame: '#20242a',
        accent: '#e8902a',
        glow: '#3ce0ff',
    },
    mosquito: {
        id: 'mosquito',
        name: 'Interceptor Crimson',
        primary: '#d8dce2',
        secondary: '#262b33',
        frame: '#1d2026',
        accent: '#d93829',
        glow: '#ff702e',
    },
    siege: {
        id: 'siege',
        name: 'Siege Olive & Hazard',
        primary: '#4d5841',
        secondary: '#333a2c',
        frame: '#222421',
        accent: '#e0a826',
        glow: '#ff9632',
    },
    obsidian: {
        id: 'obsidian',
        name: 'Obsidian Phantom',
        primary: '#1f232b',
        secondary: '#2e3440',
        frame: '#161920',
        accent: '#30c9e8',
        glow: '#26f0ff',
    },
    solaris: {
        id: 'solaris',
        name: 'Solaris Industrial',
        primary: '#c97b22',
        secondary: '#3b4048',
        frame: '#23262b',
        accent: '#e8d7b8',
        glow: '#ffaa38',
    },
    arctic: {
        id: 'arctic',
        name: 'Arctic Lance',
        primary: '#c8d1dc',
        secondary: '#6a7a8c',
        frame: '#262d36',
        accent: '#2878d8',
        glow: '#62e4ff',
    },
};

export const LIVERY_LIST = Object.values(LIVERIES);

export function srgbToLin(c) {
    return [
        Math.pow(Math.max(0, Math.min(1, c[0])), 2.2),
        Math.pow(Math.max(0, Math.min(1, c[1])), 2.2),
        Math.pow(Math.max(0, Math.min(1, c[2])), 2.2),
    ];
}

export function hexToSrgb(hex) {
    if (Array.isArray(hex)) return [hex[0] ?? 0.5, hex[1] ?? 0.5, hex[2] ?? 0.5];
    const s = String(hex || '#66707a').replace('#', '').trim();
    if (s.length === 3) {
        return [
            parseInt(s[0] + s[0], 16) / 255,
            parseInt(s[1] + s[1], 16) / 255,
            parseInt(s[2] + s[2], 16) / 255,
        ];
    }
    const n = parseInt(s.slice(0, 6), 16);
    if (!Number.isFinite(n)) return [0.4, 0.45, 0.5];
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function hexToLin(hex) {
    return srgbToLin(hexToSrgb(hex));
}

export function linMix(a, b, t) {
    return [
        a[0] + (b[0] - a[0]) * t,
        a[1] + (b[1] - a[1]) * t,
        a[2] + (b[2] - a[2]) * t,
    ];
}

export function linScale(a, s) {
    return [a[0] * s, a[1] * s, a[2] * s];
}

/** Resolve a blueprint's livery object (preset id + overrides) into linear RGB slots. */
export function resolvePalette(livery) {
    const base = LIVERIES[(livery && livery.preset) || 'vanguard'] || LIVERIES.vanguard;
    const merged = {
        preset: base.id,
        primary: (livery && livery.primary) || base.primary,
        secondary: (livery && livery.secondary) || base.secondary,
        frame: (livery && livery.frame) || base.frame,
        accent: (livery && livery.accent) || base.accent,
        glow: (livery && livery.glow) || base.glow,
    };
    return {
        hex: merged,
        primary: hexToLin(merged.primary),
        secondary: hexToLin(merged.secondary),
        frame: hexToLin(merged.frame),
        accent: hexToLin(merged.accent),
        glow: hexToLin(merged.glow),
        steel: srgbToLin([0.64, 0.66, 0.7]),
        darkSteel: srgbToLin([0.3, 0.32, 0.35]),
        chrome: srgbToLin([0.84, 0.86, 0.89]),
        rubber: srgbToLin([0.11, 0.115, 0.125]),
        canopy: srgbToLin([0.07, 0.12, 0.18]),
        copper: srgbToLin([0.74, 0.44, 0.24]),
    };
}

/** Pick linear albedo + shader mat ID for a part's main armor surface. */
export function partPaint(palette, paintSlot, matGrade, customHex) {
    const grade = getMaterialGrade(matGrade);
    let col;
    if (paintSlot === 'custom' && customHex) col = hexToLin(customHex);
    else if (paintSlot && palette[paintSlot]) col = palette[paintSlot];
    else col = palette.primary;
    // Carbon & titanium show subtle material character unless painted with bright accent.
    const mat = paintSlot === 'frame'
        ? M.CAST
        : grade.id === 'carbon_composite' && paintSlot === 'secondary'
            ? M.CARBON
            : grade.id === 'tungsten_plate' && paintSlot === 'frame'
                ? M.CAST
                : grade.id === 'aero_titanium' && paintSlot === 'secondary'
                    ? M.TITANIUM
                    : M.PAINT;
    return { col, mat, grade };
}
