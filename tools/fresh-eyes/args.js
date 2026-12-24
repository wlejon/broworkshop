/** The word after `name` among the app's arguments, or ''. */
export function argument(name) {
    const i = bro.app.argv.indexOf(name);
    return i < 0 ? '' : bro.app.argv[i + 1] || '';
}
