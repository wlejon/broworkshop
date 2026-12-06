// One-time export of krea-research's Krea 2 axis bank to bro's BCD1 control-
// dictionary format (see brodiffusion/include/brodiffusion/cond_control.h).
//
// Usage: bronze run demos/krea2-lab/tools/export_axes.js -- [srcDir] [outDir]

function utf8Encode(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let cp = str.codePointAt(i);
    if (cp > 0xffff) i++;
    if (cp < 0x80) bytes.push(cp);
    else if (cp < 0x800) bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    else if (cp < 0x10000) bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    else bytes.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3f), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
  }
  return new Uint8Array(bytes);
}

function parseNpy(bytes, label) {
  const magic = [0x93, 0x4e, 0x55, 0x4d, 0x50, 0x59];
  if (bytes.length < 10 || magic.some((b, i) => bytes[i] !== b)) {
    throw new Error(`${label}: invalid .npy magic header`);
  }
  const major = bytes[6];
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let headerLen, dataOffset;
  if (major === 1) { headerLen = dv.getUint16(8, true); dataOffset = 10 + headerLen; }
  else if (major === 2 || major === 3) { headerLen = dv.getUint32(8, true); dataOffset = 12 + headerLen; }
  else throw new Error(`${label}: unsupported .npy version ${major}.${bytes[7]}`);

  let header = '';
  for (let i = dataOffset - headerLen; i < dataOffset; i++) header += String.fromCharCode(bytes[i]);
  const descrM = /['"]descr['"]\s*:\s*['"]([^'"]+)['"]/.exec(header);
  const shapeM = /['"]shape['"]\s*:\s*\(([^)]*)\)/.exec(header);
  if (!descrM || !shapeM) throw new Error(`${label}: malformed .npy header`);

  const descr = descrM[1];
  const le = descr[0] !== '>';
  const kind = descr.replace(/^[<>|=]/, '');
  if (kind !== 'f4' && kind !== 'f8') throw new Error(`${label}: unsupported dtype '${descr}'`);

  const shape = shapeM[1].split(',').map((s) => s.trim()).filter(Boolean).map(Number);
  const count = shape.reduce((a, b) => a * b, 1);
  const stride = kind === 'f4' ? 4 : 8;
  if (dataOffset + count * stride > bytes.length) throw new Error(`${label}: truncated .npy payload`);

  const values = new Float32Array(count);
  let scalar = 0;
  for (let i = 0; i < count; i++) {
    const off = dataOffset + i * stride;
    const v = kind === 'f4' ? dv.getFloat32(off, le) : dv.getFloat64(off, le);
    if (i === 0) scalar = v;
    values[i] = v;
  }
  return { shape, values, scalar };
}

function resolveLabDir() {
  const cwd = Bronze.path.resolve(Bronze.cwd());
  for (const dir of [cwd, Bronze.path.join(cwd, 'demos', 'krea2-lab'), Bronze.path.resolve(cwd, '..')]) {
    if (Bronze.fs.isDir(Bronze.path.join(dir, 'tools')) && Bronze.fs.isDir(Bronze.path.join(dir, 'assets'))) {
      return dir;
    }
  }
  return cwd;
}

function main() {
  if (Bronze.args.includes('-h') || Bronze.args.includes('--help')) {
    console.log('Usage: bronze run demos/krea2-lab/tools/export_axes.js -- [srcDir] [outDir]');
    console.log('Exports krea-research axes_turbo/{axes.npz,axes_meta.json} to assets/{axes_turbo.bcd1,axes_meta.json}.');
    return;
  }

  const labDir = resolveLabDir();
  const srcDir = Bronze.args[0] || Bronze.path.resolve(labDir, '..', '..', '..', 'krea-research', 'runs', 'axes_turbo');
  const outDir = Bronze.args[1] || Bronze.path.join(labDir, 'assets');
  const npzPath = Bronze.path.join(srcDir, 'axes.npz');
  const metaPath = Bronze.path.join(srcDir, 'axes_meta.json');
  if (!Bronze.fs.exists(npzPath) || !Bronze.fs.exists(metaPath)) {
    console.error(`missing ${npzPath} or ${metaPath}`);
    Bronze.exit(1);
  }

  const tmp = Bronze.path.join(Bronze.fs.tempDir(), `export_axes_${Date.now()}_${Math.floor(Math.random() * 1e6)}`);
  Bronze.fs.mkdir(tmp);
  try {
    const res = Bronze.exec(['unzip', '-q', npzPath, '-d', tmp]);
    if (res.status !== 0) {
      console.error(`unzip failed (status ${res.status}): ${res.stderr || res.stdout}`);
      Bronze.exit(1);
    }

    const meta = JSON.parse(Bronze.fs.readText(metaPath));
    const arrays = new Map();
    for (const f of Bronze.fs.listDir(tmp).filter((x) => x.endsWith('.npy'))) {
      arrays.set(f.slice(0, -4), parseNpy(Bronze.fs.readBytes(Bronze.path.join(tmp, f)), f));
    }
    if (!arrays.has('scale')) { console.error('axes.npz missing scale.npy'); Bronze.exit(1); }

    const scale = arrays.get('scale').scalar;
    const names = [...arrays.keys()].filter((k) => k !== 'scale').sort((a, b) => meta[a].order - meta[b].order);
    const dim = arrays.get(names[0]).shape[0];
    for (const n of names) {
      const s = arrays.get(n).shape;
      if (s.length !== 1 || s[0] !== dim) {
        console.error(`axis ${n}: expected shape (${dim},), got (${s.join(', ')})`);
        Bronze.exit(1);
      }
    }

    const encodedNames = names.map(utf8Encode);
    const totalBytes = 12 + encodedNames.reduce((acc, nb) => acc + 4 + nb.length + 4 + dim * 4, 0);
    const buf = new ArrayBuffer(totalBytes);
    const u8 = new Uint8Array(buf);
    const dv = new DataView(buf);
    u8.set([0x42, 0x43, 0x44, 0x31], 0); // "BCD1"
    dv.setInt32(4, names.length, true);
    dv.setInt32(8, dim, true);

    let off = 12;
    for (let i = 0; i < names.length; i++) {
      const nb = encodedNames[i];
      dv.setInt32(off, nb.length, true); off += 4;
      u8.set(nb, off); off += nb.length;
      dv.setFloat32(off, scale, true); off += 4;
      const vals = arrays.get(names[i]).values;
      for (let j = 0; j < dim; j++) { dv.setFloat32(off, vals[j], true); off += 4; }
    }

    Bronze.fs.mkdir(outDir);
    const bcd1Path = Bronze.path.join(outDir, 'axes_turbo.bcd1');
    Bronze.fs.writeBytes(bcd1Path, u8);

    const uiMeta = {};
    for (const n of names) {
      uiMeta[n] = { category: meta[n].category, label: meta[n].label, order: meta[n].order };
    }
    const metaOutPath = Bronze.path.join(outDir, 'axes_meta.json');
    Bronze.fs.writeText(metaOutPath, JSON.stringify(uiMeta, null, 1));

    console.log(`wrote ${bcd1Path} (${names.length} axes, dim=${dim}, scale=${scale})`);
    console.log(`wrote ${metaOutPath}`);
  } finally {
    Bronze.fs.rm(tmp);
  }
}

main();
