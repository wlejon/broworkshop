// bakery.js — the site of a small bakery: what there is and when, each bread on
// a page of its own, orders by a form, and what people ask.

import { call, contact, facts, features, hero, listing, questions, site, text } from '../index.js';

const CRUST = { rye: ['#5b3521', '#7c4a2c', '#d9b48a'], white: ['#b26a2c', '#d08a42', '#f6dfb8'], seed: ['#7d4c25', '#a0662f', '#ead09c'], sweet: ['#c07a2f', '#e2a24e', '#fbe7bd'] };

/** A bread on a cloth, seen from above: `round`, `long`, `tin` or `knot`. */
function drawing(shape, crust, ground) {
    const [dark, mid, pale] = CRUST[crust], cut = (d) => `<path d="${d}" fill="none" stroke="${pale}" stroke-width="13" stroke-linecap="round"/>`;
    const body = {
        round: `<circle cx="300" cy="225" r="150" fill="${dark}"/><circle cx="300" cy="217" r="138" fill="${mid}"/>${cut('M215 165Q300 215 385 165')}${cut('M200 225Q300 275 400 225')}${cut('M220 285Q300 325 380 285')}`,
        long: `<g transform="rotate(-18 300 225)"><rect x="70" y="165" width="460" height="122" rx="61" fill="${dark}"/><rect x="78" y="165" width="444" height="108" rx="54" fill="${mid}"/>${[150, 230, 310, 390].map((x) => cut(`M${x} 243Q${x + 22} 208 ${x + 58} 194`)).join('')}</g>`,
        tin: `<rect x="130" y="120" width="340" height="215" rx="34" fill="${dark}"/><rect x="138" y="116" width="324" height="204" rx="30" fill="${mid}"/>${cut('M175 218H425')}`,
        knot: `<g fill="none" stroke-linecap="round"><path d="M190 270C130 150 270 110 300 210S470 330 415 190" stroke="${dark}" stroke-width="82"/><path d="M190 264C130 144 270 104 300 204S470 324 415 184" stroke="${mid}" stroke-width="64"/><path d="M196 236C166 158 262 138 292 208" stroke="${pale}" stroke-width="9"/><path d="M330 262C372 296 440 262 420 200" stroke="${pale}" stroke-width="9"/></g>`,
    }[shape];
    const seeds = crust === 'seed' ? Array.from({ length: 44 }, (_, i) => { const a = i * 2.39996, r = 19 * Math.sqrt(i); return `<ellipse cx="${(300 + r * Math.cos(a)).toFixed(1)}" cy="${(217 + r * 0.8 * Math.sin(a)).toFixed(1)}" rx="6" ry="3" fill="${pale}" transform="rotate(${(i * 47) % 180} ${(300 + r * Math.cos(a)).toFixed(1)} ${(217 + r * 0.8 * Math.sin(a)).toFixed(1)})"/>`; }).join('') : '';
    return `<svg viewBox="0 0 600 450" width="600" height="450"><rect width="600" height="450" fill="${ground}"/><ellipse cx="308" cy="258" rx="205" ry="140" fill="#000" opacity="0.1"/>${body}${seeds}</svg>`;
}

/** The picture at the top: loaves on a shelf by a window at first light. */
function shelf(g, w, h) {
    const wall = g.createLinearGradient(0, 0, w, h);
    wall.addColorStop(0, '#f3d9ae'); wall.addColorStop(0.55, '#d9a873'); wall.addColorStop(1, '#8a5a3a');
    g.fillStyle = wall; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255, 246, 222, 0.5)';
    for (const x of [0.06, 0.24]) { g.beginPath(); g.moveTo(w * x, 0); g.lineTo(w * (x + 0.14), 0); g.lineTo(w * (x + 0.44), h); g.lineTo(w * (x + 0.24), h); g.fill(); }
    for (const [row, y] of [0.47, 0.88].entries()) {
        g.fillStyle = '#5a3823'; g.fillRect(0, h * y, w, h * 0.035);
        g.fillStyle = 'rgba(40, 20, 8, 0.28)'; g.fillRect(0, h * (y + 0.035), w, h * 0.022);
        for (let i = 0; i < 4; i++) {
            const cx = w * (0.14 + i * 0.245), rx = w * (0.102 + 0.008 * ((i + row) % 2)), ry = h * (0.15 + 0.03 * ((i * 2 + row) % 3)), base = h * y, tone = g.createRadialGradient(cx - rx * 0.4, base - ry * 1.05, rx * 0.1, cx, base - ry * 0.4, rx * 1.35);
            const [dark, mid, pale] = Object.values(CRUST)[(i + row * 2) % 4];
            tone.addColorStop(0, pale); tone.addColorStop(0.3, mid); tone.addColorStop(1, dark);
            g.fillStyle = tone;
            g.beginPath(); g.moveTo(cx - rx, base); g.bezierCurveTo(cx - rx * 1.15, base - ry * 1.6, cx + rx * 1.15, base - ry * 1.6, cx + rx, base); g.fill();
            g.strokeStyle = pale; g.lineWidth = w * 0.007; g.lineCap = 'round';
            for (let k = -1; k <= 1; k++) { g.beginPath(); g.moveTo(cx + rx * (k * 0.42 - 0.12), base - ry * 0.55); g.quadraticCurveTo(cx + rx * k * 0.42, base - ry * 0.85, cx + rx * (k * 0.42 + 0.16), base - ry * 0.98); g.stroke(); }
        }
    }
}

const BREADS = [
    { title: 'Harbour rye', picture: 'rye', alt: 'A round dark loaf with three cuts across it', price: '6.40', amount: 6.4, days: 'Tuesday to Saturday', weight: '1 kg',
        description: 'Whole rye and a sourdough that is fed twice a day. Dense, sour, and better on its second day.',
        markdown: 'Rye has hardly any gluten to hold it up, so this loaf stands by its acid and its starch. The dough is more a paste than a dough: it is shaped with wet hands, rests for ninety minutes and goes into a hot oven that is let fall by 40 degrees.\n\nWe sell it **from the day after it is baked**. Cut on the first day, it sticks to the knife.\n\n- Whole rye flour, water, salt\n- Contains gluten\n- Keeps for a week in a cloth, and need not be frozen' },
    { title: 'Mill white', picture: 'white', alt: 'A long pale loaf with four slanting cuts', price: '4.80', amount: 4.8, days: 'Every day we are open', weight: '750 g',
        description: 'A wheat loaf with a thin crust and an open crumb, made with a dough that rests overnight in the cold.',
        markdown: 'Sixteen hours at 5 degrees do for the flavour what more yeast cannot: there is only a gram of it for each kilo of flour. The loaf is baked dark, because most of the taste of a white bread is in its crust.\n\n- Wheat flour, water, salt, yeast\n- Contains gluten\n- Best on its day; on the second, toast it' },
    { title: 'Five seed tin', picture: 'seed', alt: 'A square loaf from a tin, covered with seeds', price: '5.60', amount: 5.6, days: 'Tuesday, Thursday and Saturday', weight: '800 g',
        description: 'Sunflower, pumpkin, linseed, sesame and poppy, soaked first so that they stay soft.',
        markdown: 'Dry seeds drink the water of a dough while it bakes, and the bread is stale by evening. Ours lie in boiling water overnight, and go into the dough with what is left of it.\n\n- Wheat and spelt flour, water, seeds (18%), salt, yeast\n- Contains gluten and sesame\n- Keeps for four days, and cuts thin enough for a lunch box' },
    { title: 'Saturday knot', picture: 'sweet', alt: 'A golden loaf tied in a knot', price: '7.20', amount: 7.2, days: 'Saturday', weight: '500 g',
        description: 'A soft plaited loaf with butter, eggs and a little honey, for the weekend.',
        markdown: 'The butter goes in last, cold and in pieces, when the dough can hold it. That takes twenty minutes in the mixer, and it is why we make it once a week.\n\n- Wheat flour, milk, eggs, butter, honey, salt, yeast\n- Contains gluten, milk and egg\n- There are forty of them; [order by Thursday](/orders/) if one has to be yours' },
];

export const bakery = (more = {}) => site({
    name: 'Tidemill Bakery', url: 'https://tidemill.example', lang: 'en', currency: 'EUR',
    description: 'Sourdough rye, slow white bread and a sweet loaf on Saturdays, baked by three people in an old tide mill.',
    design: { look: 'warm' },
    organization: { '@type': 'Bakery', telephone: '+44 1632 960144', address: { '@type': 'PostalAddress', streetAddress: '3 Sluice Lane', addressLocality: 'Saltby', postalCode: 'SB4 2QT' }, openingHours: ['Tu-Fr 07:00-14:00', 'Sa 07:00-12:00'] },
    logo: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="15" fill="#a4531f"/><path d="M7 19C7 8 25 8 25 19Z" fill="#f8e3bd"/><path d="M12 16.5L14 12.5M16 16.5L18 12.5M20 16.5L21.5 13.5" stroke="#a4531f" stroke-width="1.6"/></svg>',
    menu: [['Breads', '/breads/'], ['The mill', '/mill/']], action: ['Order', '/orders/'],
    picture: 'shelf', alt: 'Loaves on two shelves in the first light',
    images: { shelf: { width: 1600, height: 1200, draw: shelf }, rye: drawing('round', 'rye', '#e8dcc6'), white: drawing('long', 'white', '#dfe4dc'), seed: drawing('tin', 'seed', '#ead9cf'), sweet: drawing('knot', 'sweet', '#dbe2e8') },
    collections: { breads: { path: '/breads/', title: 'Breads', description: 'Four breads, each on the days when it is at its best.', layout: 'product', order: 'given', items: BREADS.map((b) => ({ ...b, per: `for ${b.weight}`, price: `\u20ac${b.price}`, button: ['Order this bread', '/orders/'], markdown: `${b.markdown}\n\n**Baked:** ${b.days}` })) } },
    redirects: { '/shop/': '/breads/' },
    pages: {
        '/': {
            title: 'Bread from an old tide mill', description: 'Sourdough rye, slow white bread and a sweet loaf on Saturdays. Open Tuesday to Saturday from seven, at 3 Sluice Lane, Saltby.',
            sections: [
                hero({ title: 'Bread that took its time', text: 'Four breads, three bakers, one oven. The dough for tomorrow is already resting.', picture: 'shelf', alt: 'Loaves on two shelves in the first light', buttons: [['See the breads', '/breads/'], ['Order for a day', '/orders/']] }),
                listing({ title: 'What there is', text: 'We bake few breads, so that each can be right.', from: 'breads', count: 4, columns: 4, soft: true }),
                features({ title: 'How we work', plain: true, items: [
                    { title: 'A day ahead', text: 'Every dough rests overnight. It makes the bread easier to digest, and the flavour is not to be had faster.' },
                    { title: 'Flour with an address', text: 'The rye grows nine miles away. The wheat is milled every second week, and we say on the board whose it is.' },
                    { title: 'Nothing thrown away', text: 'What is left at closing goes to the kitchen of St Anne\u2019s, and on Wednesdays into breadcrumbs.' },
                ] }),
                facts({ title: 'When and where', items: [
                    { title: 'Open', rows: [['Tuesday to Friday', '7:00 to 14:00'], ['Saturday', '7:00 to 12:00'], ['Sunday, Monday', 'closed']] },
                    { title: 'Find us', address: ['3 Sluice Lane', 'Saltby SB4 2QT', 'Beside the footbridge; bicycles can stand in the yard.'] },
                    { title: 'Ask us', address: ['[01632 960144](tel:+441632960144)', 'We hear the phone best after ten.'] },
                ] }),
                questions({ title: 'What people ask', items: [
                    ['Is the rye free of wheat?', 'The dough is, but the bakery is not: wheat flour is in the air all day. If wheat makes you ill, please do not eat our bread.'],
                    ['Can I freeze it?', 'Yes, all but the rye, which has no need of it. Slice it first, freeze it on the day, and toast it straight from the frost.'],
                    ['Do you deliver?', 'To cafes and schools within five miles, on weekdays before eight. For a household we keep the bread at the counter until closing.'],
                    ['Why are you sold out at eleven?', 'Because we bake what we can shape by hand. [An order](/orders/) made by noon the day before is always kept for you.'],
                ] }),
            ],
        },
        '/mill/': {
            title: 'The mill', description: 'A tide mill from 1791, thirty years of standing empty, and an oven that came in through the roof.',
            sections: [
                text(`A tide mill works like a watermill that has its river only twice a day. The rising sea fills a pond through a gate; at high water the gate falls shut, and as the tide goes out the pond is let go under the wheel. The miller worked by the moon, about fifty minutes later each day, and slept when he could.

## What stands here

The mill at Saltby was built in 1791 and ground barley until 1938. The wheel is gone. The pond is there, and so is the lower pair of stones, which is now the step at our door.

## The oven

We came in 2014 with a borrowed mixer. The oven weighs four tonnes and went through no door, so for two days in March the mill had no roof. It has been hot ever since, but for two weeks each August.

## Who bakes

| | Begins at | Is known for |
|---|---:|---|
| Marta | 2:00 | The rye, and singing at it |
| Joel | 3:30 | Everything that is plaited |
| Priya | 5:00 | The counter, the orders, the last word |`),
                call({ title: 'Come and look', text: 'On the first Saturday of the month we show the pond and the bakehouse at half past twelve. It takes forty minutes and is free.', buttons: [['Tell us you are coming', '/orders/']] }),
            ],
        },
        '/orders/': {
            title: 'Order bread', description: 'Order by noon and your bread waits at the counter the next day that we bake it. You pay when you fetch it.',
            sections: [contact({ title: 'What should we keep for you?', text: 'You get an answer the same day. Pay when you come.', action: 'https://forms.tidemill.example/orders', button: 'Send the order', fields: [
                { name: 'name', label: 'Your name' }, { name: 'email', label: 'Your email', type: 'email', hint: 'Only to tell you that it is kept.' },
                { name: 'bread', label: 'Bread', type: 'select', options: BREADS.map((b) => `${b.title} (${b.days})`) }, { name: 'day', label: 'Day', type: 'date' },
                { name: 'more', label: 'Anything else', type: 'textarea', optional: true }, { name: 'sliced', label: 'Slice it for me', type: 'check', optional: true },
            ] })],
        },
    },
    footer: { parts: [{ title: 'Open', text: 'Tuesday to Friday 7 to 14, Saturday 7 to 12' }, { title: 'Where', text: '3 Sluice Lane, Saltby SB4 2QT' }, { title: 'More', links: [['Breads', '/breads/'], ['The mill', '/mill/'], ['Order bread', '/orders/']] }], last: '\u00a9 Tidemill Bakery. There are no cookies here but the ones on the counter.' },
    ...more,
});
