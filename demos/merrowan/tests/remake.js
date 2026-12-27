// remake.js — makes the land and its roads anew and puts them in made/, to go with the app; what was there of older sources goes.
//
// Run: bro-headless --grant files,declared demos/merrowan demos/merrowan/tests/remake.js
import { pack, unpack, version } from '../keep.js';
import { raise, settle } from '../make.js';
const fs = require('fs'), zlib = require('zlib'), dir = `${bro.app.dir}/made`, of = await version();
fs.mkdirSync(dir, { recursive: true }); for (const f of fs.readdirSync(dir)) fs.unlinkSync(`${dir}/${f}`);
const keep = (name, fresh) => { const file = pack(fresh()); fs.writeFileSync(`${dir}/${name}-${of}.gz`, zlib.gzipSync(file, { level: 9 })); console.log('RESULT', name, of, file.length); return unpack(file); };
await settle(await raise({ keep }), { keep });
