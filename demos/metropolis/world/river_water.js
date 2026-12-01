// Curved optical river ribbon along the river's centreline (terrain_field.js,
// its own frame) at WATER_Y, from one edge of the world to the other (its
// centreline inside the world's square; the land ends there).

import { WORLD_HALF, WATER_Y, riverCenterV, riverHalfWidth, fromRiver } from "/app/world/terrain_field.js";

const fs = require('fs');

export function createRiverWater(scene) {
    const segsU = 320;
    const reach = WORLD_HALF * 1.45;   // the world's diagonal, whatever the heading
    const extraW = 22.0; // extend slightly under carved banks so shorelines never gap
    const pos = [], nrm = [], uvs = [], idx = [];
    let n = 0;
    for (let i = 0; i <= segsU; i++) {
        const u = -reach + (i / segsU) * (reach * 2);
        const cv = riverCenterV(u);
        const [cx, cz] = fromRiver(u, cv);
        if (Math.abs(cx) > WORLD_HALF || Math.abs(cz) > WORLD_HALF) continue;
        const hw = riverHalfWidth(u) + extraW;
        const [ax, az] = fromRiver(u, cv - hw), [bx, bz] = fromRiver(u, cv + hw);
        pos.push(ax, WATER_Y, az, bx, WATER_Y, bz);
        nrm.push(0, 1, 0, 0, 1, 0);
        uvs.push(0, i / 12, 1, i / 12);
        if (n > 0) {
            const b = (n - 1) * 2;
            idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
        }
        n++;
    }
    const mesh = new Mesh({
        positions: new Float32Array(pos),
        normals: new Float32Array(nrm),
        uvs: new Float32Array(uvs),
        indices: new Uint32Array(idx),
    });
    const node = scene.createMesh({
        name: 'river_water',
        data: mesh,
        color: [1, 1, 1],
        castsShadow: false,
        receivesShadow: true,
    });
    const src = fs.readFileSync(bro.resolvePath('/app/shaders/river_water.bk'), 'utf-8');
    node.setShader({
        module: src,
        file: 'shaders/river_water.bk',
        uniforms: { time: [0, 0, 0, 0] },
    });
    return {
        node,
        update(timeSec) { node.setShaderUniform('time', [timeSec, 0, 0, 0]); },
        destroy() { node.destroy(); },
    };
}
