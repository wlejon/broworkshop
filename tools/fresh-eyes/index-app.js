// Lists an app that pack-app.sh has just put into the folder to serve:
//   bro-headless --grant files tools/fresh-eyes tools/fresh-eyes/index-app.js -- <its bro.json> <folder> <version's number> <engine it was packed with>
const fs = require('fs');
const [manifest, to, number, engine] = bro.app.argv.slice(-4);
const app = JSON.parse(fs.readFileSync(manifest, 'utf8')), dir = to + '/' + app.id, index = to + '/index.json';
const size = fs.readdirSync(dir + '/files').reduce((n, f) => n + fs.statSync(dir + '/files/' + f).size, 0);
const all = (fs.existsSync(index) ? JSON.parse(fs.readFileSync(index, 'utf8')) : []).filter((a) => a.id !== app.id);
all.push({ id: app.id, name: app.name || app.title, about: app.description || '', facts: app.shelf?.facts || [], how: app.shelf?.how || [], size, version: app.version || '', number: +number, engine: +engine });
fs.writeFileSync(index + '.new', JSON.stringify(all, null, 1));
fs.renameSync(index + '.new', index);
console.log(app.id + ': version ' + number + ', ' + size + ' bytes');
