// stand.js — whether a laid fire stands: the teepee (with its kindling, or
// without: kindling=0) in bro.dynamics alone, and how high its sticks' tops
// stand as it settles.
//   bro-headless demos/bonfire demos/bonfire/tests/stand.js -- [kindling=1] [friction=0.85] [s=10]
import { teepee, woodpile } from "/app/pile.js";

const args = Object.fromEntries((globalThis.scriptArgs ?? []).map((a) => a.split('=')));
const friction = Number(args.friction ?? 0.85), seconds = Number(args.s ?? 10), kindling = args.kindling !== '0';
const world = bro.dynamics.createWorld();
// (ground=: the ground's half width, m.)
const ground = Number(args.ground ?? 5);
world.addBox({ position: [0, -1, 0], half: [ground, 1, ground], mass: 0, friction: 0.9 });
// (As the app lays it, with: pile=1 the heap beside it, material=1 the bodies' sound.)
const laid = teepee([0, 0, 0]).filter((p) => kindling || p.radius > 0.012);
const extra = args.pile ? woodpile([1.6, 0, 0.9]) : [];
const add = ({ length, radius, pose }) => world.addCylinder({
    position: pose.slice(0, 3), rotation: pose.slice(3), radius, halfHeight: length / 2,
    mass: 500 * Math.PI * radius * radius * length, friction, angularDamping: 0.3, linearDamping: 0.1, ...(args.material ? { material: 'wood' } : {}),
});
const bodies = laid.map(add);
extra.forEach(add);
const tops = () => laid.map((p, i) => {
    const q = world.pose(bodies[i]);
    if (p.radius < 0.012) return null;
    const [x, y, z, w] = [q[3], q[4], q[5], q[6]], up = [2 * (x * y - w * z), 1 - 2 * (x * x + z * z), 2 * (y * z + w * x)];
    return q[1] + Math.abs(up[1]) * p.length / 2;
}).filter((v) => v !== null);
const say = (t) => console.log(`t ${t.toFixed(2)} s: tops ${tops().map((v) => v.toFixed(3)).join(' ')}`);
say(0);
// (dt=: a frame's step, s, as an app's frames might come.)
const dt = Number(args.dt ?? 1 / 60);
for (let i = 1; i <= seconds * 60; i++) {
    if (Math.floor(i * dt * 60) !== Math.floor((i - 1) * dt * 60) || dt <= 1 / 60) world.step(dt, 4);
    if ([6, 15, 30, 60, 120, 300, 600].includes(i) || i === seconds * 60) say(i / 60);
}
