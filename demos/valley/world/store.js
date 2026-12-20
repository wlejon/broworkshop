// store.js — where a world's record lies: one file, written beside itself and
// then put in its place, so that what is there is always a whole one.
const fs = require('fs'), path = require('path');

/** The record at `file`. */
export function fileStore(file) {
    return {
        file,
        read: () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null),
        write(text) {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(`${file}.tmp`, text);
            fs.renameSync(`${file}.tmp`, file);
        },
        /** Put what cannot be read out of the way, not away. */
        aside: () => fs.renameSync(file, `${file}.unread-${Date.now()}`),
    };
}

const textsOf = async (files) => Object.fromEntries(await Promise.all(Object.entries(files).map(async ([name, file]) => [name, await (await fetch(`/app/world/rules/${file}.js`)).text()])));
/** The text of each rule as it comes with the app. */
export const shippedRules = () => textsOf({ grass: 'grass', deer: 'deer', sky: 'sky' });
/** Those of the chamber (range.js). */
export const chamberRules = () => textsOf({ sky: 'roof' });
