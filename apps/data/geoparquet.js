// apps/data/geoparquet.js — the shapes of a GeoParquet file: its column of WKB
// as a type, a longitude and a latitude (the middle of each shape's box).

import { Column } from '/lib/frame/index.js';
import { parquetBytes, parquetSchema } from '/lib/frame/parquet.js';

const SHAPES = ['Geometry', 'Point', 'LineString', 'Polygon', 'MultiPoint', 'MultiLineString', 'MultiPolygon', 'GeometryCollection'];
const text = new TextDecoder();

/** `{ column, crs, names, ...parquetSchema() }` of a file with shapes in it, else null. */
export function geoSchema(read, size) {
    const s = parquetSchema(read, size), pair = (s.meta[5] || []).find((p) => p[1] && text.decode(p[1]) === 'geo'), names = s.leaves.filter((l) => !l.repeats).map((l) => l.name);
    // Files of Parquet's own geometry type may have no "geo" beside it.
    const own = s.leaves.find((l) => l.e[10] && (l.e[10][17] || l.e[10][18]));
    if (!pair && !own) return null;
    let geo = null;
    try { geo = pair ? JSON.parse(text.decode(pair[2])) : null; } catch { geo = null; }
    const column = geo ? geo.primary_column : own ? own.name : 'geometry', about = (geo && geo.columns && geo.columns[column]) || {}, id = about.crs && about.crs.id;
    return { ...s, names, column, encoding: about.encoding || 'WKB', crs: id ? `${id.authority}:${id.code}` : 'OGC:CRS84', shapes: Object.keys((geo && geo.columns) || { [column]: 1 }) };
}
export const isDegrees = (crs) => /^(OGC:CRS84h?|EPSG:4326|EPSG:4979)$/i.test(crs);

/** One WKB shape's type and box, into `box` [x0, y0, x1, y1]. */
export function boxOf(v, p, box) {
    const walk = (q) => {
        const little = v.getUint8(q) === 1, code = v.getUint32(q + 1, little);
        let kind = code & 0x0fffffff, size = 2;
        q += 5;
        // The Z and M of ISO are thousands, those of EWKB high bits.
        if (code & 0x80000000) size++; if (code & 0x40000000) size++; if (code & 0x20000000) q += 4;
        if (kind >= 3000) size += 2; else if (kind >= 1000) size++;
        kind %= 1000;
        const points = (n) => { for (let i = 0; i < n; i++, q += 8 * size) { const x = v.getFloat64(q, little), y = v.getFloat64(q + 8, little); if (x < box[0]) box[0] = x; if (y < box[1]) box[1] = y; if (x > box[2]) box[2] = x; if (y > box[3]) box[3] = y; } }, many = () => { const n = v.getUint32(q, little); q += 4; return n; };
        if (kind === 1) points(1); else if (kind === 2) points(many()); else if (kind === 3) for (let n = many(); n > 0; n--) points(many()); else for (let n = many(); n > 0; n--) q = walk(q)[1];
        return [kind, q];
    };
    box[0] = box[1] = Infinity; box[2] = box[3] = -Infinity;
    return walk(p)[0];
}

/** `{ type, x, y }` as columns, of a file's shapes. */
export function readCentres(read, schema) {
    const n = schema.rows, x = new Float64Array(n).fill(NaN), y = new Float64Array(n).fill(NaN), type = new Int32Array(n).fill(-1), box = [0, 0, 0, 0];
    let view = null;
    parquetBytes(read, schema.column, { schema }).forEach((b, row) => {
        if (!b) return;
        // The shapes of a page lie in one buffer.
        if (!view || view.buffer !== b.buffer) view = new DataView(b.buffer);
        type[row] = boxOf(view, b.byteOffset, box);
        if (box[0] <= box[2]) { x[row] = (box[0] + box[2]) / 2; y[row] = (box[1] + box[3]) / 2; }
    });
    return { type: new Column('string', type, { dict: [...SHAPES] }).compact(), x: new Column('f64', x), y: new Column('f64', y) };
}
