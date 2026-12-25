// apps/site/templates.js: sites to begin with, made of a name, a sentence and an address for mail.

const two = (n) => String(n).padStart(2, '0'), day = (ahead = 0) => { const d = new Date(Date.now() + ahead * 864e5); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`; };
const line = (s) => JSON.stringify(s), page = (title, description, body) => `---\ntitle: ${line(title)}\ndescription: ${line(description)}\n---\n\n${body}\n`;
const contact = (mail, title = 'Write to us') => `::: contact\ntitle: ${title}\naction: mailto:${mail}\n:::`;
const hero = (name, about, buttons, more = '') => `::: hero\ntitle: ${name}\n${more}${about}\n${buttons}\n:::`;
const print = (a, b, c, shape) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600"><rect width="800" height="600" fill="${a}"/>${shape(b, c)}</svg>`;

/** Each gives `{ options, files }` for `{ name, about, mail }`. */
const KINDS = {
    Business: ({ name, about, mail }) => ({
        options: { design: { look: 'crisp' }, menu: [['Prices', '/prices/']], action: ['Contact', '/contact/'] },
        files: [
            ['index.md', page(name, about, `${hero(name, about, '[Get in touch](/contact/)\n[See prices](/prices/)')}\n\n::: features\ntitle: What we do\n### First service\nWhat it is, and who it is for.\n### Second service\nWhat it is, and who it is for.\n### Third service\nWhat it is, and who it is for.\n:::\n\n::: questions\ntitle: Good to know\n### How soon can you start?\nSay it here in a sentence or two.\n### Where do you work?\nName the places you go to.\n:::`)],
            ['prices.md', page('Prices', `What ${name} costs, and what is in it.`, '::: prices\ntitle: What it costs\n### Small\nprice: 20\nper: an hour\n- One thing that is in it\n- Another\n[Ask for it](/contact/)\n### Large\nprice: 140\nper: a day\n- Everything in Small\n- And more\n[Ask for it](/contact/)\n:::')],
            ['contact.md', page('Contact', `Write to ${name}, or come by.`, `::: facts\ntitle: When and where\n### Open\n- Monday to Friday: 9 to 17\n- Saturday: 10 to 13\n### Where\nStreet and number, town\n:::\n\n${contact(mail)}`)],
        ],
    }),
    'Club or event': ({ name, about, mail }) => ({
        options: { design: { look: 'warm' }, menu: [['Dates', '/dates/']], action: ['Join us', '/join/'], collections: { dates: { title: 'Dates', description: `When ${name} meets, and where.`, layout: 'event' } } },
        files: [
            ['index.md', page(name, about, `${hero(name, about, '[Join us](/join/)\n[All dates](/dates/)')}\n\n::: dates\ntitle: What is next\nfrom: dates\ncount: 4\n:::\n\n::: features\ntitle: Come along\n### For beginners\nWhat somebody new needs to know.\n### For old hands\nWhat there is for those who know how.\n:::`)],
            ['join.md', page('Join us', `How to become part of ${name}.`, `::: facts\ntitle: How it works\n### When we meet\n- Thursdays: 19:00 to 21:00\n### Where\nThe hall, town\n### What it costs\nNothing the first time.\n:::\n\n${contact(mail)}`)],
            ['dates/first-evening.md', `---\ntitle: First evening\ndescription: Come and have a look. Nothing to bring.\nstart: ${day(14)}T19:00\nend: ${day(14)}T21:00\nplace: The hall\n---\n\nEverybody is welcome, also just to look.\n`],
            ['dates/yearly-meeting.md', `---\ntitle: Yearly meeting\ndescription: What was, what comes, and something to eat.\nstart: ${day(45)}T18:00\nend: ${day(45)}T20:00\nplace: The hall\n---\n\nWe look back, plan the year and eat together.\n`],
        ],
    }),
    Journal: ({ name, about, mail }) => ({
        options: { design: { look: 'paper' }, menu: [['Posts', '/posts/'], ['About', '/about/']], collections: { posts: { title: 'Posts', description: `All that was written in ${name}, the newest first.`, feed: true } } },
        files: [
            ['index.md', page(name, about, `${hero(name, about, '[Read the posts](/posts/)')}\n\n::: listing\ntitle: Lately\nfrom: posts\ncount: 3\n:::`)],
            ['about.md', page('About', `Who writes ${name}, and why.`, `Say here who you are and what you write about.\n\n## Write to me\n\nAt [${mail}](mailto:${mail}).`)],
            [`posts/${day()}-the-first-post.md`, page('The first post', 'How it begins.', 'Write here what there is to say.')],
        ],
    }),
    Portfolio: ({ name, about, mail }) => ({
        options: { design: { look: 'plain' }, menu: [['Work', '/work/']], action: ['Contact', '/contact/'] },
        files: [
            ['index.md', page(name, about, `${hero(name, about, '[See the work](/work/)\n[Write to me](/contact/)', 'picture: one\nalt: A red disc over blue hills\n')}\n\n::: quotes\ntitle: What people say\n### Their name\nA sentence somebody said about the work.\n:::`)],
            ['work.md', page('Work', `Some of what ${name} made.`, '::: gallery\ntitle: Work\n### The first piece\npicture: one\nalt: A red disc over blue hills\n### The second piece\npicture: two\nalt: Three green leaves\n### The third piece\npicture: three\nalt: Yellow steps going up\n:::')],
            ['contact.md', page('Contact', `Write to ${name}.`, contact(mail, 'Write to me'))],
            ['images/one.svg', print('#f3e6d3', '#c9492f', '#2f4d73', (b, c) => `<circle cx="520" cy="230" r="120" fill="${b}"/><path d="M0 420Q200 300 400 400T800 360V600H0Z" fill="${c}"/>`)],
            ['images/two.svg', print('#e4ecdd', '#3f7a4f', '#28523a', (b, c) => `<path d="M400 540Q250 330 400 90Q550 330 400 540Z" fill="${b}"/><path d="M400 540Q190 470 130 260Q330 310 400 540Z" fill="${c}"/><path d="M400 540Q610 470 670 260Q470 310 400 540Z" fill="${c}"/>`)],
            ['images/three.svg', print('#26324a', '#e8b83a', '#c98f1e', (b, c) => [0, 1, 2, 3].map((n) => `<path d="M${120 + n * 145} ${480 - n * 100}h145v${120 + n * 100}h-145z" fill="${n % 2 ? c : b}"/>`).join(''))],
        ],
    }),
    'One page': ({ name, about, mail }) => ({ options: { design: { look: 'plain' } }, files: [['index.md', page(name, about, `${hero(name, about, `[Write to us](mailto:${mail})`)}\n\nSay here what there is to say.`)]] }),
};
export const TEMPLATES = Object.keys(KINDS);

/** A new site as files, for a kind and `{ name, about, mail }`. */
export function begin(kind, given) {
    const flat = (s) => String(s || '').replace(/\s+/g, ' ').trim(), name = flat(given.name) || 'My site', about = flat(given.about) || 'A sentence that says what this is.', mail = flat(given.mail) || 'you@example.org';
    const host = name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '') || 'site', { options, files } = KINDS[kind]({ name, about, mail });
    return new Map([['site.json', `${JSON.stringify({ name, url: `https://${host}.example`, description: about, ...options, footer: { last: name } }, null, 2)}\n`], ...files]);
}
