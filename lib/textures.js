// textures.js — the workshop's photoscanned textures: PBR sets from
// ambientCG (Lennart Demes, CC0 1.0, public domain) at 1K PNG, each a folder
// `textures/<id>` that bro.models installs from the wlejon/bro-assets dataset
// into the per-user models directory, where every app finds it. Nothing is
// fetched unasked: a page that needs a set not yet there throws
// MissingTextures, and offers fetchTextures (the cover does: loading.js).
// Main realm only, as bro.models is.

/** Every set the workshop reads: ground, rock, moss and snow; barks, grass and a leaf atlas. */
export const TEXTURES = [
    'Gravel022', 'Ground037', 'Ground054', 'Ground055S', 'Ground068', 'Ground093C', 'Lava004',
    'Moss002', 'Rock030', 'Rock035', 'Rock050', 'Rock051', 'Rock061', 'Snow006',
    'Bark001', 'Bark006', 'Bark012', 'Grass004', 'LeafSet013',
];

const folder = (id) => `textures/${id}`;

/** Sets named but not on this machine. */
export class MissingTextures extends Error {
    constructor(ids) {
        super(`the textures ${ids.join(', ')} are not on this machine (bro.models.dirs: ${bro.models.dirs.join(', ')})`);
        this.name = 'MissingTextures';
        this.ids = ids;
    }
}

/** Of `ids` (all of them by default), those not installed. */
export const missingTextures = (ids = TEXTURES) => ids.filter((id) => !bro.models.find(folder(id)));

/** The path of set `id`'s `map` ('Color', 'Displacement', 'NormalGL', 'Roughness', 'Opacity'); throws MissingTextures if the set is not installed. */
export function texturePath(id, map) {
    const dir = bro.models.find(folder(id));
    if (!dir) throw new MissingTextures([id]);
    return `${dir.replace(/\\/g, '/')}/${id}_1K-PNG_${map}.png`;
}

/**
 * Install `ids` (by default every set missing), one after another; onProgress
 * gets { sets, of, id, done, total } (the set under way, its bytes). Rejects as
 * bro.models.fetch does (code 'network', 'permission', ...: the app needs `net`).
 */
export async function fetchTextures({ ids = missingTextures(), onProgress, signal } = {}) {
    for (let i = 0; i < ids.length; i++) {
        await bro.models.fetch(folder(ids[i]), {
            signal,
            onProgress: ({ done, total }) => onProgress?.({ sets: i, of: ids.length, id: ids[i], done, total }),
        });
    }
}
