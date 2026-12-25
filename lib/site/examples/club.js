// club.js — a rowing club in two languages: dates that come again, with their
// calendar, joining by a form of its own, notes as Atom, and a search field.

import { contact, dates, facts, find, hero, questions, site } from '../index.js';

const ZONE = 'Europe/Berlin';
const EIGHT = '<svg viewBox="0 0 900 480"><rect width="900" height="480" fill="#d7e6ea"/><path d="M0 250H900V480H0Z" fill="#3f7484"/><path d="M0 250Q220 190 420 236T900 214V250Z" fill="#6d8f6a"/><g stroke="#f3ead6" stroke-width="7" stroke-linecap="round"><path d="M250 318L170 392M370 318L290 392M490 318L410 392M610 318L530 392"/></g><path d="M90 312H790L740 338H150Z" fill="#a8472e"/><g fill="#20323a"><circle cx="262" cy="262" r="17"/><circle cx="382" cy="262" r="17"/><circle cx="502" cy="262" r="17"/><circle cx="622" cy="262" r="17"/><path d="M244 312L254 282H278L292 312ZM364 312L374 282H398L412 312ZM484 312L494 282H518L532 312ZM604 312L614 282H638L652 312Z"/></g><path d="M0 420Q75 404 150 420T300 420T450 420T600 420T750 420T900 420" fill="none" stroke="#8fb6c0" stroke-width="5"/></svg>';

/** The dates: what is the same in both languages stands once. */
const DATES = [
    { key: 'try', start: '2026-04-11T10:00', end: '2026-04-11T12:30', rule: 'FREQ=MONTHLY;BYDAY=2SA;UNTIL=20261031T000000Z', en: ['Try it', 'Two hours in a wide boat with somebody who knows how. No need to have rowed before.', 'Bring clothes that may get wet and a second pair of shoes. You must be able to swim. We have everything else.'], de: ['Schnupperrudern', 'Zwei Stunden im breiten Boot mit jemandem, der es kann. Vorkenntnisse braucht niemand.', 'Bringen Sie Kleidung mit, die nass werden darf, und ein zweites Paar Schuhe. Sie m\u00fcssen schwimmen k\u00f6nnen. Alles andere haben wir.'] },
    { key: 'evening', start: '2026-04-14T18:00', end: '2026-04-14T20:00', rule: 'FREQ=WEEKLY;BYDAY=TU;UNTIL=20260930T000000Z', except: ['2026-07-14T18:00'], en: ['Tuesday evening row', 'For members, in whatever boats are free.', 'We sort ourselves into crews at six and are on the water by twenty past. If it blows more than force five we mend things instead.'], de: ['Dienstagsrudern', 'F\u00fcr Mitglieder, in den Booten, die frei sind.', 'Um sechs teilen wir die Mannschaften ein, um zwanzig nach sind wir auf dem Wasser. Bei mehr als Windst\u00e4rke f\u00fcnf wird stattdessen repariert.'] },
    { key: 'regatta', start: '2026-06-20', end: '2026-06-22', en: ['Lake regatta', 'Two days, nine clubs, and cake from all of them.', 'The first start is at nine on both days. Whoever wants to help on the bank writes to us with the form.'], de: ['Seeregatta', 'Zwei Tage, neun Vereine und von jedem Kuchen.', 'Der erste Start ist an beiden Tagen um neun. Wer am Ufer helfen m\u00f6chte, schreibt uns \u00fcber das Formular.'] },
];
const events = (lang, title, description) => ({ path: '/dates/', title, description, layout: 'event', zone: ZONE, feed: false, items: DATES.map(({ key, en, de, ...when }) => { const [name, short, long] = lang === 'en' ? en : de; return { ...when, slug: key, title: name, description: short, markdown: long, place: lang === 'en' ? 'The boathouse' : 'Bootshaus', address: 'Seeweg 4, Altenwied' }; }) });

const german = {
    description: 'Ein kleiner Ruderverein am See: rudern lernen, dienstags zusammen fahren, im Juni feiern.',
    menu: [['Termine', '/dates/'], ['Aktuelles', '/news/'], ['Mitmachen', '/join/']],
    footer: { last: 'Ruderverein Altenwied, Seeweg 4, Altenwied' },
    alt: 'Vier Menschen rudern in einem roten Boot \u00fcber den See',
    collections: {
        dates: events('de', 'Termine', 'Wann wir auf dem Wasser sind und wer mitkommen kann.'),
        news: { path: '/news/', title: 'Aktuelles', description: 'Was im Verein geschieht.', feed: 'atom', items: [
            { slug: 'new-boat', title: 'Ein neues altes Boot', date: '2026-03-08', description: 'Ein Vierer von 1974 ist wieder dicht.', markdown: 'Drei Winter lang lag er auf B\u00f6cken. Elf Planken sind neu, die \u00fcbrigen geschliffen und sechsmal lackiert. Am 11. April f\u00e4hrt er zum ersten Mal, und wer beim Schleifen geholfen hat, sitzt zuerst darin.' },
        ] },
    },
    pages: {
        '/': { title: 'Rudern auf dem See', description: 'Ein kleiner Ruderverein: Schnupperrudern im Sommer, dienstags gemeinsam aufs Wasser, eine Regatta im Juni.', sections: [
            hero({ title: 'Rudern auf dem See', text: 'Sechzig Mitglieder, elf Boote und ein Steg nach Westen.', picture: 'eight', alt: 'Vier Menschen rudern in einem roten Boot \u00fcber den See', buttons: [['Einmal probieren', '/dates/try/'], ['Mitglied werden', '/join/']] }),
            dates({ title: 'Die n\u00e4chsten Termine', from: 'dates', count: 4, soft: true, more: ['Alle Termine', '/dates/'] }),
            questions({ title: 'Was viele fragen', items: [['Bin ich zu alt daf\u00fcr?', 'Unser \u00e4ltestes Mitglied ist 81 und f\u00e4hrt dienstags mit.'], ['Was kostet es?', 'Im Jahr 180 Euro, bis 18 Jahre 60. Das Probieren ist frei.']] }),
            find({ title: 'Etwas suchen' }),
        ] },
        '/join/': { title: 'Mitmachen', description: 'Schreiben Sie uns, und wir melden uns innerhalb einer Woche.', sections: [
            contact({ title: 'Mitglied werden', action: '/answers/join', button: 'Abschicken', fields: [{ name: 'name', label: 'Ihr Name' }, { name: 'email', label: 'Ihre E-Mail-Adresse', type: 'email' }, { name: 'before', label: 'Haben Sie schon gerudert?', type: 'select', options: ['Noch nie', 'Ein wenig', 'Seit Jahren'] }, { name: 'more', label: 'Was sollen wir noch wissen?', type: 'textarea', optional: true }] }),
        ] },
        '/thanks/': { title: 'Danke', description: 'Ihre Nachricht ist angekommen.', hidden: true, markdown: 'Wir melden uns innerhalb einer Woche. Bis dahin: [die n\u00e4chsten Termine](/dates/).' },
    },
};

/** `today` is the day from which dates are shown; the examples have one, so that they stay as they are. */
export const club = (more = {}) => site({
    name: 'Altenwied Rowing Club', url: 'https://rowing.example', lang: 'en', today: '2026-04-01', zone: ZONE,
    description: 'A small rowing club on the lake: learn to row, come along on Tuesdays, and celebrate in June.',
    organization: { '@type': 'SportsClub', address: { '@type': 'PostalAddress', streetAddress: 'Seeweg 4', addressLocality: 'Altenwied', addressCountry: 'DE' } },
    design: { look: 'crisp', hue: 230 }, images: { eight: EIGHT }, picture: 'eight', alt: 'Four people row a red boat across the lake', search: true,
    menu: [['Dates', '/dates/'], ['News', '/news/'], ['Join', '/join/']], footer: { last: 'Altenwied Rowing Club, Seeweg 4, Altenwied' },
    collections: {
        dates: events('en', 'Dates', 'When we are on the water, and who can come along.'),
        news: { path: '/news/', title: 'News', description: 'What goes on in the club.', feed: 'atom', items: [
            { slug: 'new-boat', title: 'A new old boat', date: '2026-03-08', description: 'A four from 1974 is watertight again.', markdown: 'It lay on trestles for three winters. Eleven planks are new, and the others were sanded and varnished six times. On 11 April it goes out for the first time, and whoever helped with the sanding sits in it first.' },
        ] },
    },
    pages: {
        '/': { title: 'Rowing on the lake', description: 'A small rowing club: try it in summer, come along on Tuesdays, and a regatta in June.', sections: [
            hero({ title: 'Rowing on the lake', text: 'Sixty members, eleven boats, and a jetty that looks west.', picture: 'eight', alt: 'Four people row a red boat across the lake', buttons: [['Try it once', '/dates/try/'], ['Become a member', '/join/']] }),
            dates({ title: 'What comes next', from: 'dates', count: 4, soft: true, more: ['All dates', '/dates/'] }),
            questions({ title: 'What many ask', items: [['Am I too old for it?', 'Our oldest member is 81 and rows on Tuesdays.'], ['What does it cost?', '180 euros a year, and 60 up to the age of 18. Trying it is free.']] }),
            find({ title: 'Look for something' }),
        ] },
        '/join/': { title: 'Join', description: 'Write to us, and you hear from us within a week.', sections: [
            contact({ title: 'Become a member', action: '/answers/join', button: 'Send it', fields: [{ name: 'name', label: 'Your name' }, { name: 'email', label: 'Your email', type: 'email' }, { name: 'before', label: 'Have you rowed before?', type: 'select', options: ['Never', 'A little', 'For years'] }, { name: 'more', label: 'What else should we know?', type: 'textarea', optional: true }] }),
            facts({ title: 'What it is', items: [{ title: 'A year', rows: [['Grown-ups', '180 euros'], ['Up to 18', '60 euros']] }, { title: 'You need', text: 'To be able to swim, and to be there on time. The boat does not wait.' }] }),
        ] },
        '/thanks/': { title: 'Thank you', description: 'Your message has arrived.', hidden: true, markdown: 'You hear from us within a week. Until then: [the next dates](/dates/).' },
    },
    languages: { de: { name: 'Ruderverein Altenwied', ...german } },
    ...more,
});
