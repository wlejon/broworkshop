// Studies and answers on disk, under the app's own data folder (or the one after --data):
//   studies/<name>/study.json   and the clips it names
//   answers/<name>/<person>.jsonl   one answer a line, only ever added to
const fs = require('fs');

/** The word after `name` on the command line. */
export function argument(name) {
    const i = bro.app.argv.indexOf(name);
    return i < 0 ? '' : bro.app.argv[i + 1] || '';
}

const readable = (s) => s.trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');

export function openStore(root = argument('--data') || bro.app.dataDir) {
    root = root.replace(/\\/g, '/');
    for (const d of ['/studies', '/answers']) fs.mkdirSync(root + d, { recursive: true });
    return {
        root,
        studies() {
            const out = [];
            for (const name of fs.readdirSync(root + '/studies').sort()) {
                const file = root + '/studies/' + name + '/study.json';
                if (fs.existsSync(file)) out.push({ name, ...JSON.parse(fs.readFileSync(file, 'utf8')) });
            }
            return out;
        },
        clipPath: (study, clip) => root + '/studies/' + study.name + '/' + clip.file,
        answers(study) {
            const dir = root + '/answers/' + study.name, out = [];
            if (!fs.existsSync(dir)) return out;
            for (const f of fs.readdirSync(dir).sort()) {
                if (!f.endsWith('.jsonl')) continue;
                for (const line of fs.readFileSync(dir + '/' + f, 'utf8').split('\n')) if (line.trim()) out.push(JSON.parse(line));
            }
            return out;
        },
        add(study, answer) {
            const dir = root + '/answers/' + study.name;
            fs.mkdirSync(dir, { recursive: true });
            fs.appendFileSync(dir + '/' + readable(answer.person) + '.jsonl', JSON.stringify(answer) + '\n');
        },
        people() {
            const names = new Set();
            for (const s of this.studies()) for (const a of this.answers(s)) names.add(a.person);
            return [...names].sort();
        },
    };
}
