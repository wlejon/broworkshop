// air.js — the dust in the room: as a haze in the sun's way (air.bk), and
// speck by speck (mote.bk).
import { hook, program, Rows } from "/lib/nature/build.js";
import { random } from "/lib/nature/noise.js";
import { ROOM } from "/app/shell.js";

const LOW = [-ROOM.x, 0, ROOM.front], HIGH = [ROOM.x, ROOM.high, ROOM.back], MOTES = 4200;

/** `sunny` is light.js's share of the sun; `lamp`, the bench's light. */
export async function createAir(scene, { sunny, lamp }) {
    const haze = scene.createVolume({ name: 'dust', ...await program('air', { low: LOW, high: HIGH, dust: 0.035, sunny, round: [0, 0, 0] }) });
    const rnd = random(77), rows = new Rows();
    for (let i = 0; i < MOTES; i++) rows.add(0, 0, 0, 1, 0, 0, 0, rnd(), rnd(), rnd(), (i + 0.5) / MOTES);
    const mesh = new Mesh({
        positions: new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]),
        uvs: new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), indices: new Uint32Array([0, 1, 2, 2, 1, 3]),
    });
    const motes = scene.createInstancedMesh({ name: 'motes', mesh, capacity: MOTES, instances: rows.data, color: [0.5, 0.5, 0.5, 0.5], doubleSided: true, castsShadow: false, fleeting: true });
    motes.cullMargin = 6;
    await hook(motes, 'mote', { low: LOW, high: HIGH, sunny, lamp: [0, 0, 0, 0], round: [0, 0, 0] });
    return {
        haze, motes,
        update(eye, day) {
            motes.position = eye;
            const round = [...day.round];
            motes.setShaderUniform('lamp', [...lamp.node.position, lamp.node.intensity]);
            motes.setShaderUniform('round', round);
            haze.setShaderUniform('round', round);
            for (const n of [motes, haze]) n.setShaderUniform('sunny', day.sunny);
        },
    };
}
