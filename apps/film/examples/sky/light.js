// light.js — how much of a colour is scattered by air, and what comes through: Rayleigh's law, by which "Why the sky is blue" is drawn.
// Wavelengths are in nanometres.

export const RED = 700, BLUE = 450;
/** How strongly a wavelength is scattered, red being 1: by the inverse fourth power. */
export const scattered = (nm) => (RED / nm) ** 4;
/** What part of a colour is left after a way through air. `way` is 1 straight down; near the horizon it is some 38. The air over sea level takes about a tenth of green. */
export const left = (nm, way) => Math.exp(-0.098 * (550 / nm) ** 4 * way);

/** The colours that the drawing takes sunlight apart into. */
export const COLOURS = [[RED, '#d9402b'], [610, '#ee8a2c'], [575, '#e9bf2f'], [530, '#4fa660'], [BLUE, '#3f86dc'], [410, '#7d58c4']];
