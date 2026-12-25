// Tests for lib/kit/gauges.js.
//
// Run: scripts/validate.sh lib-tests/test_gauges.js

import { fitCanvas } from "/lib/kit/gauges.js";

function eq(a, b, what) { if (a !== b) throw new Error(`${what}: ${a}, not ${b}`); }

setDeviceScaleFactor(2);
flush();
const canvas = document.createElement('canvas');
canvas.style.cssText = 'display: block; width: 240px; height: 80px';
document.body.append(canvas);

fitCanvas(canvas);
eq(canvas.width, 480, 'two device pixels to one of CSS');
canvas.style.display = 'none';
for (let i = 0; i < 4; i++) eq(fitCanvas(canvas).w, 240, 'hidden it stays as wide as it was');
eq(canvas.width, 480, 'and is not made anew');
canvas.style.display = 'block';
canvas.style.width = '300px';
eq(fitCanvas(canvas).w, 300, 'shown again it takes its box');

// One that has never been shown goes by its own width, once.
const unseen = document.createElement('canvas');
unseen.width = 100;
for (let i = 0; i < 4; i++) eq(fitCanvas(unseen).w, 100, 'never shown');
eq(unseen.width, 200, 'never shown, in device pixels');
console.log('gauges: ok');
