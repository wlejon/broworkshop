// words.js — the few words that the layouts bring themselves, by language. A
// site's `words` go over them; a language that is not here gets the English ones.

const en = {
    skip: 'Skip to the content', menu: 'Menu', contents: 'Contents', search: 'Search', searchFor: 'What are you looking for?', dark: 'Dark', home: 'Home', onPage: 'On this page', before: 'Before', next: 'Next', newer: 'Newer', older: 'Older', pages: 'Pages', page: 'page', place: 'Where this is',
    minutes: 'min read', updated: 'changed', missing: 'This page is not here', missingText: 'The address may be old, or have a letter wrong.', noScript: 'Searching needs JavaScript. All pages are in the menu.', found: '{n} found', none: 'Nothing was found for \u201c{q}\u201d.',
    send: 'Send', optional: '(if you like)', yourName: 'Your name', yourEmail: 'Your email', emailHint: 'Only to answer you.', about: 'What is it about?', orWrite: 'Or write to', leave: 'Leave this empty',
    when: 'When', where: 'Where', addDate: 'Add to your calendar', allDates: 'All dates as a calendar', follow: 'Follow the calendar', more: 'More dates', noDates: 'There is no date at the moment.', past: 'What has been', off: 'Cancelled', allDay: 'all day', language: 'Language',
};
const de = {
    skip: 'Zum Inhalt springen', menu: 'Men\u00fc', contents: 'Inhalt', search: 'Suche', searchFor: 'Was suchen Sie?', dark: 'Dunkel', home: 'Startseite', onPage: 'Auf dieser Seite', before: 'Zur\u00fcck', next: 'Weiter', newer: 'Neuere', older: '\u00c4ltere', pages: 'Seiten', page: 'Seite', place: 'Wo Sie sind',
    minutes: 'Min. Lesezeit', updated: 'ge\u00e4ndert', missing: 'Diese Seite gibt es nicht', missingText: 'Die Adresse ist vielleicht alt oder enth\u00e4lt einen Tippfehler.', noScript: 'Die Suche braucht JavaScript. Alle Seiten stehen im Men\u00fc.', found: '{n} gefunden', none: 'Zu \u201e{q}\u201c wurde nichts gefunden.',
    send: 'Senden', optional: '(freiwillig)', yourName: 'Ihr Name', yourEmail: 'Ihre E-Mail-Adresse', emailHint: 'Nur um Ihnen zu antworten.', about: 'Worum geht es?', orWrite: 'Oder schreiben Sie an', leave: 'Dieses Feld leer lassen',
    when: 'Wann', where: 'Wo', addDate: 'In den Kalender eintragen', allDates: 'Alle Termine als Kalender', follow: 'Kalender abonnieren', more: 'Weitere Termine', noDates: 'Zurzeit gibt es keine Termine.', past: 'Was schon war', off: 'Abgesagt', allDay: 'ganzt\u00e4gig', language: 'Sprache',
};
const fr = {
    skip: 'Aller au contenu', menu: 'Menu', contents: 'Sommaire', search: 'Recherche', searchFor: 'Que cherchez-vous\u00a0?', dark: 'Sombre', home: 'Accueil', onPage: 'Sur cette page', before: 'Pr\u00e9c\u00e9dent', next: 'Suivant', newer: 'Plus r\u00e9cents', older: 'Plus anciens', pages: 'Pages', page: 'page', place: 'Vous \u00eates ici',
    minutes: 'min de lecture', updated: 'modifi\u00e9', missing: 'Cette page n\u2019existe pas', missingText: 'L\u2019adresse est peut-\u00eatre ancienne ou mal \u00e9crite.', noScript: 'La recherche a besoin de JavaScript. Toutes les pages sont dans le menu.', found: '{n} trouv\u00e9(s)', none: 'Rien n\u2019a \u00e9t\u00e9 trouv\u00e9 pour \u00ab\u00a0{q}\u00a0\u00bb.',
    send: 'Envoyer', optional: '(facultatif)', yourName: 'Votre nom', yourEmail: 'Votre adresse e-mail', emailHint: 'Uniquement pour vous r\u00e9pondre.', about: 'De quoi s\u2019agit-il\u00a0?', orWrite: 'Ou \u00e9crivez \u00e0', leave: 'Laissez ce champ vide',
    when: 'Quand', where: 'O\u00f9', addDate: 'Ajouter \u00e0 votre agenda', allDates: 'Toutes les dates en agenda', follow: 'S\u2019abonner \u00e0 l\u2019agenda', more: 'Autres dates', noDates: 'Aucune date pour le moment.', past: 'D\u00e9j\u00e0 pass\u00e9', off: 'Annul\u00e9', allDay: 'toute la journ\u00e9e', language: 'Langue',
};
const es = {
    skip: 'Ir al contenido', menu: 'Men\u00fa', contents: 'Contenido', search: 'Buscar', searchFor: '\u00bfQu\u00e9 busca?', dark: 'Oscuro', home: 'Inicio', onPage: 'En esta p\u00e1gina', before: 'Anterior', next: 'Siguiente', newer: 'M\u00e1s recientes', older: 'Anteriores', pages: 'P\u00e1ginas', page: 'p\u00e1gina', place: 'D\u00f3nde est\u00e1',
    minutes: 'min de lectura', updated: 'modificado', missing: 'Esta p\u00e1gina no existe', missingText: 'La direcci\u00f3n puede ser antigua o tener un error.', noScript: 'La b\u00fasqueda necesita JavaScript. Todas las p\u00e1ginas est\u00e1n en el men\u00fa.', found: '{n} encontrados', none: 'No se ha encontrado nada para \u00ab{q}\u00bb.',
    send: 'Enviar', optional: '(opcional)', yourName: 'Su nombre', yourEmail: 'Su correo electr\u00f3nico', emailHint: 'Solo para responderle.', about: '\u00bfDe qu\u00e9 se trata?', orWrite: 'O escriba a', leave: 'Deje este campo vac\u00edo',
    when: 'Cu\u00e1ndo', where: 'D\u00f3nde', addDate: 'A\u00f1adir a su calendario', allDates: 'Todas las fechas como calendario', follow: 'Suscribirse al calendario', more: 'M\u00e1s fechas', noDates: 'No hay fechas por ahora.', past: 'Lo que ya fue', off: 'Cancelado', allDay: 'todo el d\u00eda', language: 'Idioma',
};
const ALL = { en, de, fr, es };

export const wordsFor = (lang) => ({ ...en, ...ALL[lang.toLowerCase().split('-')[0]] });

const NAMES = { en: 'English', de: 'Deutsch', fr: 'Fran\u00e7ais', es: 'Espa\u00f1ol', it: 'Italiano', nl: 'Nederlands', pt: 'Portugu\u00eas', pl: 'Polski', cs: '\u010ce\u0161tina', da: 'Dansk', sv: 'Svenska', nb: 'Norsk', fi: 'Suomi', hu: 'Magyar', tr: 'T\u00fcrk\u00e7e', uk: '\u0423\u043a\u0440\u0430\u0457\u043d\u0441\u044c\u043a\u0430', ja: '\u65e5\u672c\u8a9e', cy: 'Cymraeg' };
/** What a language calls itself. */
export const nameOfLanguage = (lang) => NAMES[lang.toLowerCase().split('-')[0]] || lang;
