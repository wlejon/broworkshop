// terms.js — the words styles of citing use, in the languages known here. A term
// is keyed "name form"; two forms are for one and for several.

const EN = {
    quotes: ['\u201c', '\u201d'], inside: true,
    months: ['Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.'],
    longMonths: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
    'and long': 'and', 'and symbol': '&', 'et-al long': 'et al.', 'no date long': 'no date', 'no date short': 'n.d.', 'in long': 'in', 'at long': 'at', 'by long': 'by', 'from long': 'from',
    'accessed long': 'accessed', 'retrieved long': 'retrieved', 'available at long': 'available at', 'anonymous long': 'anonymous', 'references long': 'References', 'online long': 'online', 'forthcoming long': 'forthcoming',
    'edition long': ['edition', 'editions'], 'edition short': 'ed.', 'page long': ['page', 'pages'], 'page short': ['p.', 'pp.'], 'number-of-pages long': ['page', 'pages'], 'number-of-pages short': ['p.', 'pp.'],
    'chapter long': ['chapter', 'chapters'], 'chapter short': ['chap.', 'chaps.'], 'chapter-number long': ['chapter', 'chapters'], 'chapter-number short': ['chap.', 'chaps.'], 'section long': ['section', 'sections'], 'section short': ['sec.', 'secs.'], 'section symbol': ['\u00a7', '\u00a7\u00a7'],
    'volume long': ['volume', 'volumes'], 'volume short': ['vol.', 'vols.'], 'issue long': ['number', 'numbers'], 'issue short': ['no.', 'nos.'], 'number long': ['number', 'numbers'], 'number short': ['no.', 'nos.'],
    'figure long': ['figure', 'figures'], 'figure short': ['fig.', 'figs.'], 'paragraph long': ['paragraph', 'paragraphs'], 'paragraph short': ['para.', 'paras.'], 'verse short': ['v.', 'vv.'], 'line long': ['line', 'lines'], 'line short': ['l.', 'll.'],
    'editor long': ['editor', 'editors'], 'editor short': ['ed.', 'eds.'], 'editor verb': 'edited by', 'editor verb-short': 'ed.', 'translator long': ['translator', 'translators'], 'translator short': ['trans.', 'trans.'], 'translator verb': 'translated by', 'translator verb-short': 'trans.',
    'editortranslator long': ['editor and translator', 'editors and translators'], 'editortranslator short': ['ed. & trans.', 'eds. & trans.'], 'editortranslator verb': 'edited and translated by', 'director long': ['director', 'directors'], 'director short': ['dir.', 'dirs.'],
};

const DE = {
    ...EN, quotes: ['\u201e', '\u201c'], inside: false,
    months: ['Jan.', 'Feb.', 'M\u00e4rz', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.'],
    longMonths: ['Januar', 'Februar', 'M\u00e4rz', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
    'and long': 'und', 'et-al long': 'u. a.', 'no date long': 'ohne Datum', 'no date short': 'o. J.', 'at long': 'auf', 'by long': 'von', 'from long': 'von', 'accessed long': 'zugegriffen', 'retrieved long': 'abgerufen', 'available at long': 'verf\u00fcgbar unter',
    'references long': 'Literaturverzeichnis', 'edition long': ['Auflage', 'Auflagen'], 'edition short': 'Aufl.', 'page long': ['Seite', 'Seiten'], 'page short': ['S.', 'S.'], 'chapter long': ['Kapitel', 'Kapitel'], 'chapter short': ['Kap.', 'Kap.'], 'section long': ['Abschnitt', 'Abschnitte'], 'section short': ['Abschn.', 'Abschn.'],
    'volume long': ['Band', 'B\u00e4nde'], 'volume short': ['Bd.', 'Bde.'], 'issue long': ['Nummer', 'Nummern'], 'issue short': ['Nr.', 'Nr.'], 'number long': ['Nummer', 'Nummern'], 'number short': ['Nr.', 'Nr.'], 'figure long': ['Abbildung', 'Abbildungen'], 'figure short': ['Abb.', 'Abb.'],
    'editor long': ['Herausgeber', 'Herausgeber'], 'editor short': ['Hrsg.', 'Hrsg.'], 'editor verb': 'herausgegeben von', 'editor verb-short': 'hg. von', 'translator long': ['\u00dcbersetzer', '\u00dcbersetzer'], 'translator short': ['\u00dcbers.', '\u00dcbers.'], 'translator verb': '\u00fcbersetzt von',
};

const FR = {
    ...EN, quotes: ['\u00ab\u00a0', '\u00a0\u00bb'], inside: false,
    months: ['janv.', 'f\u00e9vr.', 'mars', 'avr.', 'mai', 'juin', 'juill.', 'ao\u00fbt', 'sept.', 'oct.', 'nov.', 'd\u00e9c.'],
    longMonths: ['janvier', 'f\u00e9vrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'ao\u00fbt', 'septembre', 'octobre', 'novembre', 'd\u00e9cembre'],
    'and long': 'et', 'no date long': 'sans date', 'no date short': 's. d.', 'in long': 'dans', 'at long': '\u00e0', 'by long': 'par', 'from long': '\u00e0 l\u2019adresse', 'accessed long': 'consult\u00e9 le', 'retrieved long': 'consult\u00e9 le', 'available at long': 'disponible \u00e0',
    'references long': 'R\u00e9f\u00e9rences', 'edition long': ['\u00e9dition', '\u00e9ditions'], 'edition short': '\u00e9d.', 'chapter long': ['chapitre', 'chapitres'], 'chapter short': ['chap.', 'chap.'], 'issue long': ['num\u00e9ro', 'num\u00e9ros'], 'issue short': ['n\u1d52', 'n\u1d52\u02e2'], 'number short': ['n\u1d52', 'n\u1d52\u02e2'],
    'editor long': ['\u00e9diteur', '\u00e9diteurs'], 'editor short': ['\u00e9d.', '\u00e9d.'], 'editor verb': '\u00e9dit\u00e9 par', 'translator long': ['traducteur', 'traducteurs'], 'translator short': ['trad.', 'trad.'], 'translator verb': 'traduit par',
};

const ES = {
    ...EN, quotes: ['\u00ab', '\u00bb'], inside: false,
    months: ['ene.', 'feb.', 'mar.', 'abr.', 'may', 'jun.', 'jul.', 'ago.', 'sep.', 'oct.', 'nov.', 'dic.'],
    longMonths: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
    'and long': 'y', 'et-al long': 'et al.', 'no date long': 'sin fecha', 'no date short': 's. f.', 'in long': 'en', 'at long': 'en', 'by long': 'por', 'from long': 'de', 'accessed long': 'accedido', 'retrieved long': 'recuperado', 'available at long': 'disponible en',
    'references long': 'Referencias', 'edition long': ['edici\u00f3n', 'ediciones'], 'edition short': 'ed.', 'page long': ['p\u00e1gina', 'p\u00e1ginas'], 'chapter long': ['cap\u00edtulo', 'cap\u00edtulos'], 'chapter short': ['cap.', 'caps.'], 'volume long': ['volumen', 'vol\u00famenes'], 'issue long': ['n\u00famero', 'n\u00fameros'], 'issue short': ['n.\u00ba', 'n.\u00ba'],
    'editor verb': 'editado por', 'translator verb': 'traducido por',
};

const ALL = { en: EN, de: DE, fr: FR, es: ES };

/** The terms of a language, English when it is not known. */
export const termsOf = (language) => ALL[language] || EN;

export const ORDINALS = {
    en: (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`,
    de: (n) => `${n}.`, fr: (n) => (n === 1 ? '1\u02b3\u1d49' : `${n}\u1d49`), es: (n) => `${n}.\u00aa`,
};
