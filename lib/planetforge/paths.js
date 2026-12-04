// Where PlanetForge reads and writes, relative to this checkout.
// DATA_ROOT is the bro-data checkout beside broworkshop (DEMs, the GeoSim corpus).
// ART_DIR receives training/eval images; set PLANETFORGE_ART to put them elsewhere.

const DATA_ROOT = `${__dirname}/../../../bro-data`;
const MODEL_DIR = `${__dirname}/../models/planetforge`;
const ART_DIR = (globalThis.process && process.env && process.env.PLANETFORGE_ART) || `${DATA_ROOT}/planetforge-art`;

module.exports = { DATA_ROOT, MODEL_DIR, ART_DIR };
