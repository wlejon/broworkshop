// Terrain parameters: the defaults, the presets, the material palette, and
// the scene.createTerrain options they make.

export const MESH_MODES = { 0: 'smooth', 1: 'flat-shaded', 2: 'terraced', 3: 'blocky' };

// Material colours as the pickers show them (sRGB hex); id 0 is air.
export const MATERIALS = ['grass', 'dirt', 'stone', 'bedrock', 'sand'];
export const DEFAULT_COLORS = { grass: '#4c7a31', dirt: '#73563a', stone: '#7d7a76', bedrock: '#2e2e33', sand: '#c9b483' };

// Continents scale the hills' amplitude between these, region by region; the
// mountain ridges rise only where continents are high.
const CONTINENT_MIN = 0.3, CONTINENT_MAX = 1.5;

// Frequencies are per cell: 0.008 puts a hill every ~125 cells.
const BASE = {
    frequency: 0.008, octaves: 6, gain: 0.48, lacunarity: 2.0,
    baseHeight: 22, heightAmplitude: 18, seaLevel: 15, cellSize: 1.0,
    continentFrequency: 0, mountainFrequency: 0, mountainAmplitude: 0,
    chunkSizeX: 64, chunkSizeY: 48, chunkSizeZ: 64,
    loadRadius: 5, unloadRadius: 7, maxLoadsPerUpdate: 2,
    meshMode: 0, terraceStep: 1.0,
};

export const PRESETS = {
    default:   { label: 'Rolling' },
    lowpoly:   { label: 'Low-Poly', frequency: 0.006, octaves: 4, cellSize: 2.0, heightAmplitude: 16,
                 chunkSizeX: 32, chunkSizeZ: 32, loadRadius: 7, unloadRadius: 9, meshMode: 1 },
    terraced:  { label: 'Terraced', frequency: 0.007, octaves: 5, heightAmplitude: 22, seaLevel: 10,
                 meshMode: 2, terraceStep: 2.0 },
    blocky:    { label: 'Blocky', octaves: 5, meshMode: 3 },
    mountains: { label: 'Mountains', frequency: 0.006, octaves: 7, gain: 0.5,
                 baseHeight: 24, heightAmplitude: 16, seaLevel: 18,
                 continentFrequency: 0.0015, mountainFrequency: 0.004, mountainAmplitude: 60 },
    islands:   { label: 'Islands', frequency: 0.012, octaves: 5, gain: 0.45,
                 baseHeight: 14, heightAmplitude: 14, seaLevel: 17 },
    flat:      { label: 'Plains', frequency: 0.004, octaves: 4, gain: 0.4, heightAmplitude: 4, seaLevel: 17 },
    alien:     { label: 'Alien', frequency: 0.02, octaves: 6, gain: 0.65, lacunarity: 2.6,
                 heightAmplitude: 20, seaLevel: 6 },
};

/** A preset's full parameter set (every preset is BASE plus its changes). */
export function presetValues(name) {
    const p = Object.assign({}, BASE, PRESETS[name]);
    delete p.label;
    return p;
}

/** The live configuration: parameters, seed and the palette's colours. */
export function defaultConfig() {
    return Object.assign(presetValues('default'), { seed: 1337 }, DEFAULT_COLORS);
}

// The PBR shader wants linear base colours; the pickers are sRGB.
const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

function linearPalette(cfg) {
    const pal = [0, 0, 0, 0];
    for (const m of MATERIALS) {
        const v = parseInt(cfg[m].slice(1), 16);
        pal.push(toLinear((v >> 16 & 255) / 255), toLinear((v >> 8 & 255) / 255), toLinear((v & 255) / 255), 1);
    }
    return pal;
}

/** scene.createTerrain / terrain.configure options for a config. */
export function terrainOptions(cfg) {
    // Columns span baseHeight +/- heightAmplitude cells (times up to
    // continentMax where continents modulate it) plus the mountain ridges;
    // grow the chunk's height so peaks never clip at its top.
    const ampScale = cfg.continentFrequency > 0 ? CONTINENT_MAX : 1;
    const mountains = cfg.mountainFrequency > 0 ? cfg.mountainAmplitude : 0;
    const chunkY = Math.max(cfg.chunkSizeY,
        Math.ceil(cfg.baseHeight + cfg.heightAmplitude * ampScale + mountains + 2));
    return {
        chunkSize: [cfg.chunkSizeX, chunkY, cfg.chunkSizeZ],
        cellSize: cfg.cellSize,
        loadRadius: cfg.loadRadius,
        unloadRadius: cfg.unloadRadius,
        maxLoadsPerUpdate: cfg.maxLoadsPerUpdate,
        seed: cfg.seed,
        noise: { frequency: cfg.frequency, octaves: cfg.octaves, gain: cfg.gain, lacunarity: cfg.lacunarity },
        baseHeight: cfg.baseHeight,
        heightAmplitude: cfg.heightAmplitude,
        seaLevel: cfg.seaLevel,
        continentFrequency: cfg.continentFrequency,
        continentMin: CONTINENT_MIN, continentMax: CONTINENT_MAX,
        mountainFrequency: cfg.mountainFrequency,
        mountainAmplitude: cfg.mountainAmplitude,
        meshMode: cfg.meshMode,
        terraceStep: cfg.terraceStep,
        // Rings of coarser chunks (each 4x the cell) carry the land out to
        // the horizon at a fraction of the triangles.
        lodLevels: 3, lodScaleFactor: 4,
        palette: linearPalette(cfg),
    };
}
