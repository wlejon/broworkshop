// shelf.js — every app there is to have, by its picture. One button gets it, and from then on opens it.
// `source` does the work, and all of it throws what a person can read (installed.js):
//   list() -> [{ id, name, about, facts, how, picture, size, version, installed, newer, needsNewer, offline, runs, asks }]
//   install(id, progress); play(id, progress), which brings a newer one first if there is one; remove(id);
//   tell(id, again, words) says whether they would play it again (2, 1, 0), or without `again` that they would rather not say
import { h, clear } from "/lib/kit/dom.js";

const megabytes = (n) => (n < 1e6 ? 'less than 1 MB' : Math.round(n / 1e6) + ' MB');

export function createShelf(source) {
    const mine = h('div.shelf-row'), more = h('div.shelf-row'), cards = new Map();
    const mineHead = h('h2', null, 'Yours'), moreHead = h('h2', null, 'More to try'), trouble = h('p.shelf-trouble', { role: 'status' });
    const el = h('div.shelf', null, trouble, mineHead, mine, moreHead, more);
    const heads = () => { mineHead.hidden = mine.hidden = !mine.childElementCount; moreHead.hidden = more.hidden = !more.childElementCount; };

    function card(app) {
        const main = h('button.primary'), aside = h('button.quiet'), state = h('span.state', { role: 'status' }), bar = h('div.fill');
        const picture = h('div.picture', null, h('img', { src: app.picture, alt: '' }), h('div.progress', null, bar));
        const facts = h('div.facts', null, ...(app.facts || []).map((f) => h('span', null, f)));
        const how = h('ol.how', null, ...(app.how || []).map((w) => h('li', null, w))), more = h('button.quiet.more', null, 'How it goes');
        how.hidden = true; more.hidden = !how.childElementCount;
        more.addEventListener('click', () => { how.hidden = !how.hidden; more.textContent = how.hidden ? 'How it goes' : 'Close'; });
        picture.append(how, more);
        const line = h('input', { type: 'text', maxLength: 2000, placeholder: 'Anything to say about it?', 'aria-label': 'Anything to say about it?' });
        const again = ['No', 'Maybe', 'Yes'].map((w, i) => h('button', { onclick: () => tell(i) }, w)).reverse();
        const asked = h('div.asked', null, h('strong', null, 'Would you play it again?'), line, h('div.row', null, ...again, h('button.quiet', { onclick: () => tell() }, 'Not now')));
        const box = h('article.app', null, picture, h('h3', null, app.name), h('p', null, app.about), facts, asked, h('div.do', null, main, state, aside));
        const progress = (part) => { bar.style.width = Math.round(part * 100) + '%'; };
        let busy = false, asking = false, words = '';

        /** What it says by itself, when nothing has just come of a button. */
        const says = () => {
            if (asking) return 'What you made in it stays.';
            if (app.runs) return 'It is open';
            if (app.needsNewer && (app.newer || !app.installed)) return 'Fresh Eyes needs to update first';
            return app.installed ? '' : megabytes(app.size);
        };
        function draw() {
            const here = !!app.installed;
            box.classList.toggle('busy', busy);
            box.classList.toggle('asking', asking);
            main.hidden = busy || app.runs || (!here && app.needsNewer);
            main.textContent = asking ? 'Remove it' : here ? 'Open' : 'Get it';
            aside.hidden = busy || !here || app.runs;
            aside.textContent = asking ? 'Keep it' : 'Remove';
            asked.hidden = busy || !app.asks;
            state.textContent = words || says();
        }
        /** Does it with the button away, then says what went wrong if something did. */
        async function during(doing, act) {
            asking = false; busy = true; words = doing; progress(0); draw();
            try { await act(); words = ''; } catch (e) { words = e.message; }
            busy = false; draw();
        }
        const get = () => during('Getting it', async () => { await source.install(app.id, progress); app.installed = app.version; });
        const open = () => during('Opening it', async () => { await source.play(app.id, progress); app.runs = true; });
        const tell = (i) => during('Sending it', async () => { await source.tell(app.id, i, line.value); app.asks = false; line.value = ''; if (i !== undefined) thanks(); });
        const thanks = () => setTimeout(() => { words = 'Thank you, that helps'; draw(); });
        const remove = () => during('Removing it', async () => {
            await source.remove(app.id);
            app.installed = ''; app.newer = false;
            if (app.offline || !app.version) { box.remove(); cards.delete(app.id); heads(); }
        });
        main.addEventListener('click', () => (asking ? remove() : app.installed ? open() : get()));
        aside.addEventListener('click', () => { asking = !asking; words = ''; draw(); });
        draw();
        return {
            box,
            /** What has become of it since, unless it is being seen to. */
            now(next) {
                if (busy) return;
                if (next.runs) { asking = false; words = ''; }
                Object.assign(app, next);
                draw();
            },
        };
    }
    async function ask() {
        let apps = [], away;
        try { apps = await source.list(); away = apps.some((a) => a.offline); } catch (e) { away = true; }
        trouble.textContent = !away ? '' : apps.length ? 'More apps cannot be reached just now. Yours still open.' : 'The apps cannot be reached just now.';
        return apps;
    }

    return {
        el,
        /** What is here goes first. Nothing changes its place while one looks: only when the shelf is opened again. */
        async open() {
            const apps = await ask();
            clear(mine); clear(more); cards.clear();
            for (const app of apps) { const c = card(app); cards.set(app.id, c); (app.installed ? mine : more).appendChild(c.box); }
            heads();
        },
        /** Says of each what is so now: whether it is open, and what there is newer. */
        async look() { for (const app of await ask()) cards.get(app.id)?.now(app); },
    };
}
