// hundred.js — a hundred signs for an interface, in one hand, each drawn twice: `big` in a box of 24, `small` in one of 16.
//
//   import { SIGNS } from '/lib/signs/hundred.js';      // { undo: { say: 'Undo', big: { line, ink }, small: { line, ink } }, ... }
//
// What makes them one hand:
//   a flat pen, held upright: thick going down, thin going across;
//   one drop of ink, on the part that does it: an arrow's head, a bell's clapper, the seal on a letter;
//   a frame begins with a hard corner, top left, and goes round the others;
//   what can be marked (heart, star, bookmark) is empty until it is.
// The small ones are not the big ones made small: what would close up is left out, and what is left stands on whole pixels.
const flip = (s) => ({ ...s, flip: true }), sign = (say, big, small, more) => ({ say, big, small, ...more });
const S = (line, ink = '', more = {}) => ({ line, ink, ...more });
const RING = 'O12 12 9', RING_ = 'O8 8 6', CLOUD = 'M7 15.5A4.5 4.5 0 0 1 6.4 6.6A6 5.8 0 0 1 17.6 6.4A4.6 4.6 0 0 1 17.5 15.5Z', CLOUD_ = 'M4.5 9.5A3 3 0 0 1 4.3 3.9A4 4 0 0 1 11.7 3.9A2.9 2.9 0 0 1 11.5 9.5Z';
const BELL = 'M4 17.5C6 15.5 6 13 6 10A6 6.5 0 0 1 18 10C18 13 18 15.5 20 17.5Z', BELL_ = 'M2.5 11.5C4 10 4 8.5 4 6.5A4 4 0 0 1 12 6.5C12 8.5 12 10 13.5 11.5Z', BODY = 'M2 21V19.5A5 5 0 0 1 7 14.5H11A5 5 0 0 1 16 19.5V21', BODY_ = 'M1 14V12.5A3 3 0 0 1 4 9.5H8A3 3 0 0 1 11 12.5V14';
const LOUD = 'M3 9H7L12 4V20L7 15H3Z', LOUD_ = 'M1 6H4L8 2V14L4 10H1Z', LID = 'M2 10C6 16.5 18 16.5 22 10', TRACK = 'M3 5.5H21M3 12.5H21M3 19.5H21';

export const SIGNS = {
    // Getting about
    home: sign('Home', S('M5 10V20.5H19V10M2 11.5L12 3L22 11.5', 'M10 14H14V21H10Z'), S('M3 7V13.5H13V7M1 8L8 2L15 8', 'M7 10H9V14H7Z')),
    search: sign('Search', S('O10 10 7', 'M14 16L16 14L22 20L20 22Z'), S('O7 7 5', 'M10 11.5L11.5 10L15 13.5L13.5 15Z')),
    menu: sign('Menu', S('M3 5.5H21M3 18.5H21', 'M3 11H21V13H3Z'), S('M2 3.5H14M2 12.5H14', 'M2 7H14V9H2Z')),
    more: sign('More', S('', 'O4.5 12 2.1O12 12 2.1O19.5 12 2.1'), S('', 'O3 8 1.6O8 8 1.6O13 8 1.6')),
    back: sign('Back', S('M9 12.5H21', 'M3 12.5L10 6.5V18.5Z'), S('M6 8.5H14', 'M2 8.5L7 4V13Z')),
    forward: sign('Forward', flip(S('M9 12.5H21', 'M3 12.5L10 6.5V18.5Z')), flip(S('M6 8.5H14', 'M2 8.5L7 4V13Z'))),
    up: sign('Up', S('M12 9V21', 'M12 3L18 10H6Z'), S('M8 6V14', 'M8 2L12.5 7H3.5Z')),
    down: sign('Down', S('M12 3V15', 'M12 21L6 14H18Z'), S('M8 2V10', 'M8 14L3.5 9H12.5Z')),
    close: sign('Close', S('M5 5L19 19M19 5L5 19'), S('M3 3L13 13M13 3L3 13')),
    // Doing
    add: sign('Add', S('M12 4V20', 'M4 11H20V13H4Z'), S('M8 3V13', 'M3 7H13V9H3Z')),
    remove: sign('Remove', S('', 'M4 11H20V13H4Z'), S('', 'M3 7H13V9H3Z')),
    done: sign('Done', S('M3.5 12.5L9.5 18.5L20.5 5.5'), S('M2 8.5L6 12.5L14 3.5')),
    undo: sign('Undo', S('M8 8.5H14A6 5.5 0 0 1 14 19.5H7', 'M3 8.5L9.5 3V14Z'), S('M6 5.5H9.5A4 4 0 0 1 9.5 13.5H5', 'M2 5.5L6.5 1.5V9.5Z')),
    redo: sign('Redo', flip(S('M8 8.5H14A6 5.5 0 0 1 14 19.5H7', 'M3 8.5L9.5 3V14Z')), flip(S('M6 5.5H9.5A4 4 0 0 1 9.5 13.5H5', 'M2 5.5L6.5 1.5V9.5Z'))),
    refresh: sign('Refresh', S('M18.5 7.5A8.5 8.5 0 1 0 20.4 13.5', 'M21.5 3V11H13.5Z'), S('M13 5.2A6 6 0 1 0 13.9 9.5', 'M15 1V7H9Z')),
    share: sign('Share', S('M6 12L18 5.5M6 12L18 18.5O18 5.5 2.6O18 18.5 2.6', 'O6 12 3.6', { hole: 'O18 5.5 2.2O18 18.5 2.2' }), S('M4 8L12 3M4 8L12 13', 'O4 8 3O12 3 2O12 13 2')),
    send: sign('Send', S('M21.5 2.5L2.5 10L10.5 13.5L14 21.5Z', 'M21.5 2.5L10.5 13.5L14 21.5Z'), S('M14.5 1.5L1.5 6.5L7 9L9.5 14.5Z', 'M14.5 1.5L7 9L9.5 14.5Z')),
    download: sign('Download', S('M12 2.5V11M3 15V20.5H21V15', 'M12 17L6 10H18Z'), S('M8 1V7M2 10V13.5H14V10', 'M8 11.5L3.5 6.5H12.5Z')),
    upload: sign('Upload', S('M12 9V16.5M3 15V20.5H21V15', 'M12 2.5L18 9.5H6Z'), S('M8 6V11M2 10V13.5H14V10', 'M8 1L12.5 6H3.5Z')),
    outside: sign('Open outside', S('M11 5.5H4V20.5H19V13M11 13L17 7', 'M21.5 3V11.5L13 3Z'), S('M7 3.5H2V13.5H12V9M7 9L11 5', 'M14.5 1.5V8L8 1.5Z')),
    copy: sign('Copy', S('M16 7V2.5H3V15.5H7', 'R8 8 13 13.5 3'), S('M11 4V1.5H2V9.5H4', 'R6 6 8 9 2')),
    cut: sign('Cut', S('M8.4 15.5L17 2.5M15.6 15.5L7 2.5O6 18 3O18 18 3', 'O12 10 1.5'), S('M5.4 9.5L11 1.5M10.6 9.5L5 1.5O4 12 2O12 12 2')),
    paste: sign('Paste', S('M8 4.5H4V21.5H20V4.5H16M8 12.5H16M8 16.5H13', 'M8 2H16V7H8Z'), S('M4 2.5H2V14.5H14V2.5H12M5 8.5H11M5 11.5H9', 'M5 1H11V5H5Z')),
    trash: sign('Throw away', S('M3 6.5H21M5 6.5L6.5 21.5H17.5L19 6.5M10 10.5V17.5M14 10.5V17.5', 'M9 3H15V6H9Z'), S('M1.5 4.5H14.5M3 4.5V14.5H13V4.5M6 7.5V11.5M10 7.5V11.5', 'M6 2H10V4H6Z')),
    edit: sign('Edit', S('M16.5 3L21 7.5L8.5 20L3 21L4 15.5Z', 'M4 15L9 20L2.5 21.5Z'), S('M11.5 2L14 4.5L5.5 13L2 14L3 10.5Z', 'M3 9.5L6.5 13L1.5 14.5Z')),
    link: sign('Link', S('M9 17.5H7.5A5 5 0 0 1 7.5 6.5H9M15 6.5H16.5A5 5 0 0 1 16.5 17.5H15', 'M7 11H17V13H7Z'), S('M5.5 12.5A4.5 4.5 0 0 1 5.5 3.5M10.5 3.5A4.5 4.5 0 0 1 10.5 12.5', 'M4 7H12V9H4Z')),
    pin: sign('Pin', S('M12 14V22', 'M7.5 2.5H16.5V4.5L15 6V10L18.5 13V15H5.5V13L9 10V6L7.5 4.5Z'), S('M8 9V15', 'M5 1H11V3L10 4V7L13 9V11H3V9L6 7V4L5 3Z')),
    attach: sign('Attach', S('M18 7.5V15A6 6.5 0 0 1 6 15V6.5A4 4 0 0 1 14 6.5V15A2 2 0 0 1 10 15V7.5'), S('M12 4V10.5A4 4 0 0 1 4 10.5V4.5A2.5 3 0 0 1 9 4.5V10.5')),
    filter: sign('Filter', S('M2 4.5H22L15 13V18L9 21.5V13Z', 'M9 13H15V18L9 21.5Z'), S('M1 2.5H15L10 8.5V12L6 14.5V8.5Z', 'M6 8.5H10V12L6 14.5Z')),
    adjust: sign('Adjust', S(TRACK, 'O8 5.5 2.7O16 12.5 2.7O10 19.5 2.7'), S('M1 4.5H15M1 11.5H15', 'O5.5 4.5 2.5O10.5 11.5 2.5')),
    settings: sign('Settings', S('G12 12 7 9.6 8', 'O12 12 2.8'), S('G8 8 4.6 6.7 6', 'O8 8 2')),
    print: sign('Print', S('M7 7.5V2.5H17V7.5M7 17.5H3V7.5H21V17.5H17', 'M7 13H17V22H7Z'), S('M4 5V1.5H12V5M4 11.5H2V5.5H14V11.5H12', 'M4 9H12V15H4Z')),
    // Things kept
    file: sign('File', S('M5 2.5H13.5L19 8V21.5H5Z', 'M13 2V8.5H19.5Z'), S('M3 1.5H9L13 5.5V14.5H3Z', 'M8.5 1V6H13.5Z')),
    folder: sign('Folder', S('M3 5.5H9L12 8.5H18.5A2.5 2.5 0 0 1 21 11V17A2.5 2.5 0 0 1 18.5 19.5H5.5A2.5 2.5 0 0 1 3 17Z', 'M3 5H9L12.5 9H3Z'), S('M2 3.5H6L8 5.5H12.5A1.5 1.5 0 0 1 14 7V12A1.5 1.5 0 0 1 12.5 13.5H3.5A1.5 1.5 0 0 1 2 12Z', 'M2 3H6L8.5 6H2Z')),
    picture: sign('Picture', S('R3 4.5 18 15 3M4 17.5L9 11.5L13 16L16 13L20 17', 'O15.5 9 1.9'), S('R2 2.5 12 11 2M2.5 12L6 8L9.5 12', 'O10.5 6.5 1.6')),
    book: sign('Book', S('M12 6.5C10 4.5 7 4.5 2 4.5V18.5C7 18.5 10 18.5 12 20.5C14 18.5 17 18.5 22 18.5V4.5C17 4.5 14 4.5 12 6.5V20.5', 'M15.5 4.5H18.5V12.5L17 11L15.5 12.5Z'), S('M8 4.5C7 3.5 5 3.5 1 3.5V12.5C5 12.5 7 12.5 8 13.5C9 12.5 11 12.5 15 12.5V3.5C11 3.5 9 3.5 8 4.5V13.5', 'M10 3H12V8L11 7L10 8Z')),
    bookmark: sign('Bookmark', S('M6 2.5H18V21L12 16L6 21Z'), S('M4 1.5H12V14L8 10.5L4 14Z'), { marks: true }),
    tag: sign('Tag', S('M3 3.5H12L21 12.5L12.5 21L3 11.5Z', 'O8 8.5 1.9'), S('M2 2.5H8.5L14.5 8.5L8.5 14.5L2 8Z', 'O5.7 6.2 1.4')),
    card: sign('Card', S('R2 4.5 20 15 3M5 15.5H10', 'M2 8H22V12H2Z'), S('R1 2.5 14 11 2M3 10.5H7', 'M1 5H15V8H1Z')),
    bag: sign('Shop', S('M4 7.5H20L21 21.5H3ZM8 11V7A4 4.5 0 0 1 16 7V11', 'O8 11.5 1.5O16 11.5 1.5'), S('M2 5.5H14V14.5H2ZM5 5V4.5A3 3 0 0 1 11 4.5V5', 'M4 7H6V9H4ZM10 7H12V9H10Z')),
    chart: sign('Chart', S('M3 2.5V20.5H21.5', 'M7 13H10V18H7ZM12 6H15V18H12ZM17 10H20V18H17Z'), S('M2 1.5V13.5H15', 'M5 8H7V12H5ZM8 3H10V12H8ZM11 6H13V12H11Z')),
    layers: sign('Layers', S('M2.5 12L12 17L21.5 12M2.5 16.5L12 21.5L21.5 16.5', 'M12 2.5L22 8L12 13.5L2 8Z'), S('M1.5 8L8 11.5L14.5 8M1.5 11L8 14.5L14.5 11', 'M8 1L15 5L8 9L1 5Z')),
    // People
    mail: sign('Mail', S('R2 4.5 20 15 3M2.5 5.5L12 13.5L21 6', 'O12 13 2.7'), S('R1 2.5 14 11 2M1.5 3L8 9L14 3.5', 'O8 8.6 1.9')),
    talk: sign('Talk', S('M3 3.5H18A3 3 0 0 1 21 6.5V13.5A3 3 0 0 1 18 16.5H12L6 21.5V16.5A3 3 0 0 1 3 13.5Z', 'O7.8 10 1.4O12 10 1.4O16.2 10 1.4'), S('M2 1.5H12A2 2 0 0 1 14 3.5V9.5A2 2 0 0 1 12 11.5H8L4 15V11.5A2 2 0 0 1 2 9.5Z', 'M4 6H6V8H4ZM7 6H9V8H7ZM10 6H12V8H10Z')),
    phone: sign('Phone', S('M6 7C7 12.5 11.5 17 17 18', 'M3 4.5C5 3 7 2.5 8.5 2.5L10.5 8.5L6 11C4.5 9.5 3 7 3 4.5ZM19.5 21C21 19 21.5 17 21.5 15.5L15.5 13.5L13 18C14.5 19.5 17 21 19.5 21Z'), S('M4 5C5 8.5 7.5 11 11 12', 'M1.5 3.5L5 1.5L7 5.5L4 7.5ZM12.5 14.5L14.5 11L10.5 9L8.5 12Z')),
    person: sign('Person', S('M4 21V20A5.5 5.5 0 0 1 9.5 14.5H14.5A5.5 5.5 0 0 1 20 20V21', 'O12 7 4.5'), S('M2 14V12.5A3 3 0 0 1 5 9.5H11A3 3 0 0 1 14 12.5V14', 'O8 4.5 3')),
    people: sign('People', S(BODY + 'M15.5 3.5A4 4 0 0 1 15.5 11.5M18.5 14.7A5 5 0 0 1 22 19.5V21', 'O9 7.5 4'), S(BODY_ + 'M11 2.5A2.5 2.5 0 0 1 11 7.5M14.3 10.5L15 12.5V14', 'O6 5 2.7')),
    invite: sign('Invite', S(BODY + 'M19 4V12', 'O9 7.5 4M15 7H23V9H15Z'), S(BODY_ + 'M13 1V7', 'O6 5 2.7M10 3H16V5H10Z')),
    heart: sign('Like', S('M12 20.5C5 15.5 2 12.5 2 8.8A5 5 0 0 1 12 7A5 5 0 0 1 22 8.8C22 12.5 19 15.5 12 20.5Z'), S('M8 14C3 10.5 1 8.5 1 5.8A3.6 3.6 0 0 1 8 4.5A3.6 3.6 0 0 1 15 5.8C15 8.5 13 10.5 8 14Z'), { marks: true }),
    star: sign('Favourite', S('S12 12.8 10.6 4.7 5'), S('S8 8.6 7.4 3.4 5'), { marks: true }),
    flag: sign('Flag', S('M5 2V22', 'M5 3H20.5L16.5 8.5L20.5 14H5Z'), S('M3 1V15', 'M3 2H14L11 5.5L14 9H3Z')),
    // Time
    bell: sign('Notify', S(BELL + 'M12 1.5V3.5', 'M9 19.5H15A3 3 0 0 1 9 19.5Z'), S(BELL_, 'M6 13H10A2 2.2 0 0 1 6 13Z')),
    quiet: sign('Quiet', S(BELL, 'M9 19.5H15A3 3 0 0 1 9 19.5Z', { over: 'M3 2.5L21 20.5', clear: 2.6 }), S(BELL_, 'M5 13H9A2 2.2 0 0 1 5 13Z', { over: 'M2 1.5L14.5 14', clear: 2.1 })),
    clock: sign('Time', S(RING + 'M12 6V12.5L16.5 15.5', 'O12 12.5 1.6'), S(RING_ + 'M8 4.5V8.5H11')),
    calendar: sign('Calendar', S('R3 4.5 18 16 3M3 9.5H21M8 1.5V6M16 1.5V6', 'M13.5 13H17.5V17H13.5Z'), S('R2 2.5 12 11 2M2 6.5H14M5 1V4M11 1V4', 'M9 8.5H12V11.5H9Z')),
    timer: sign('Wait', S('M4 2.5H20M4 21.5H20M6 2.5V6C6 10.5 18 13.5 18 18V21.5M18 2.5V6C18 10.5 6 13.5 6 18V21.5', 'M7.5 21L12 15.5L16.5 21Z'), S('M2 1.5H14M2 14.5H14M4 1.5V3.5C4 7 12 9 12 12.5V14.5M12 1.5V3.5C12 7 4 9 4 12.5V14.5', 'M5 14L8 10.5L11 14Z')),
    history: sign('History', S('M5.5 7.5A8.5 8.5 0 1 1 3.6 13.5M13 7.5V12.5L16 15', 'M2.5 3V11H10.5Z'), S('M3 5.2A6 6 0 1 1 2.1 9.5M8 5V8.5H11', 'M1 1V7H7Z')),
    // To be heard and seen
    play: sign('Play', S('', 'M6 3L20.5 12L6 21Z'), S('', 'M4 2L14 8L4 14Z')),
    pause: sign('Pause', S('', 'M6 4H10V20H6ZM14 4H18V20H14Z'), S('', 'M4 3H7V13H4ZM9 3H12V13H9Z')),
    record: sign('Record', S(RING, 'O12 12 5'), S(RING_, 'O8 8 3')),
    next: sign('Next', S('', 'M4 4L15.5 12L4 20ZM17 4H20V20H17Z'), S('', 'M2 3L10 8L2 13ZM11 3H13V13H11Z')),
    previous: sign('Previous', flip(S('', 'M4 4L15.5 12L4 20ZM17 4H20V20H17Z')), flip(S('', 'M3 3L11 8L3 13ZM12 3H14V13H12Z'))),
    repeat: sign('Repeat', S('M3 12V10.5A4 4 0 0 1 7 6.5H17M21 12V13.5A4 4 0 0 1 17 17.5H7', 'M22 6.5L16 2V11ZM2 17.5L8 13V22Z'), S('M2 8V6.5A2 2 0 0 1 4 4.5H11M14 8V9.5A2 2 0 0 1 12 11.5H5', 'M15 4.5L10.5 1V8ZM1 11.5L5.5 8V15Z')),
    shuffle: sign('Shuffle', S('M2 6.5H6C11.5 6.5 12.5 17.5 18 17.5M2 17.5H6C8 17.5 9.3 16 10.3 14.3M13.7 9.7C14.7 8 16 6.5 18 6.5', 'M22.5 6.5L16.5 2.5V10.5ZM22.5 17.5L16.5 13.5V21.5Z'), S('M1 4.5H3.5C7 4.5 8 11.5 11.5 11.5M1 11.5H3.5C5 11.5 5.8 10.8 6.4 9.8M9.2 5.8C9.8 5 10.5 4.5 11.5 4.5', 'M15.5 4.5L11 1.5V7.5ZM15.5 11.5L11 8.5V14.5Z')),
    sound: sign('Sound', S('M15 8A5.5 5.5 0 0 1 15 16M17.5 4.5A10 10 0 0 1 17.5 19.5', LOUD), S('M10 5.5A3.5 3.5 0 0 1 10 10.5M12 2.5A7.5 7.5 0 0 1 12 13.5', LOUD_)),
    mute: sign('Mute', S('M15.5 8.5L22 15.5M22 8.5L15.5 15.5', LOUD), S('M10.5 5.5L15 10.5M15 5.5L10.5 10.5', LOUD_)),
    microphone: sign('Speak', S('M5 11A7 6.5 0 0 0 19 11M12 17.5V21.5M7 21.5H17', 'M8.5 5.5A3.5 3.5 0 0 1 15.5 5.5V11A3.5 3.5 0 0 1 8.5 11Z'), S('M3 7A5 4.5 0 0 0 13 7M8 11.5V14.5M5 14.5H11', 'M6 3A2 2 0 0 1 10 3V7A2 2 0 0 1 6 7Z')),
    camera: sign('Photograph', S('M2 7.5H7L9 4.5H15L17 7.5H19.5A2.5 2.5 0 0 1 22 10V17A2.5 2.5 0 0 1 19.5 19.5H4.5A2.5 2.5 0 0 1 2 17ZO12 13 3.7', 'O12 13 1.5'), S('M1 4.5H5L6 2.5H10L11 4.5H13.5A1.5 1.5 0 0 1 15 6V12A1.5 1.5 0 0 1 13.5 13.5H2.5A1.5 1.5 0 0 1 1 12Z', 'O8 9 2.4')),
    video: sign('Film', S('R2 5.5 13 13 3', 'M17 12L22.5 6.5V17.5Z'), S('R1 3.5 9 9 2', 'M11.5 8L15.5 4V12Z')),
    music: sign('Music', S('M9 18V5M20 15.5V3', 'E6.7 18.3 3.3 2.7E17.7 15.8 3.3 2.7M8 4.5L21 2V6L8 8.5Z'), S('M6 12V3M14 10.5V2', 'E4.3 12.5 2.7 2.1E12.3 11 2.7 2.1M5 3L15 1V4L5 6Z')),
    headphones: sign('Listen', S('M3 15V12A9 9.5 0 0 1 21 12V15', 'M2 14H7V21.5H5A3 3 0 0 1 2 18.5ZM22 14H17V21.5H19A3 3 0 0 0 22 18.5Z'), S('M2 9V8A6 6.5 0 0 1 14 8V9', 'M1 9H5V14.5H3A2 2 0 0 1 1 12.5ZM15 9H11V14.5H13A2 2 0 0 0 15 12.5Z')),
    // Weather and light
    sun: sign('Sun', S('M12 1.5V4.5M12 19.5V22.5M4.6 4.6L6.7 6.7M17.3 17.3L19.4 19.4M19.4 4.6L17.3 6.7M6.7 17.3L4.6 19.4', 'O12 12 4.7M1.5 11H4.5V13H1.5ZM19.5 11H22.5V13H19.5Z'), S('M8 1V2.5M8 13.5V15M3 3L4 4M12 12L13 13M13 3L12 4M4 12L3 13', 'O8 8 3M0.5 7H2.5V9H0.5ZM13.5 7H15.5V9H13.5Z')),
    moon: sign('Night', S('M20.5 14.5A9 9 0 1 1 10 3A7.3 7.3 0 0 0 20.5 14.5Z', 'S17.3 6 3.6 1.5 4'), S('M14 9.8A6.3 6.3 0 1 1 6.8 1.8A5 5 0 0 0 14 9.8Z', 'S12.2 3.6 3 1.3 4')),
    cloud: sign('Cloud', S('M7 19.5A5 5 0 0 1 6.3 9.6A6 6 0 0 1 17.7 9.3A5.1 5.1 0 0 1 17.5 19.5Z'), S('M4.5 13.5A3.6 3.6 0 0 1 4.2 6.6A4 4 0 0 1 11.8 6.6A3.5 3.5 0 0 1 11.5 13.5Z')),
    rain: sign('Rain', S(CLOUD, 'M7 17.5L8.5 20A1.7 1.7 0 1 1 5.5 20ZM12.5 18.5L14 21A1.7 1.7 0 1 1 11 21ZM18 17.5L19.5 20A1.7 1.7 0 1 1 16.5 20Z'), S(CLOUD_, 'M3 11H5V14H3ZM7 12H9V15H7ZM11 11H13V14H11Z')),
    // Kept safe
    lock: sign('Lock', S('R4 10.5 16 11 3M7 10.5V7.5A5 5 0 0 1 17 7.5V10.5', 'M12 13.2A1.8 1.8 0 0 1 13 16.5V18.5H11V16.5A1.8 1.8 0 0 1 12 13.2Z'), S('R3 6.5 10 8 2M5 6.5V4.5A3 3 0 0 1 11 4.5V6.5', 'M7 9H9V12H7Z')),
    unlock: sign('Unlock', S('R4 10.5 16 11 3M7 10.5V6.5A5 5 0 0 1 16.6 4.5', 'M12 13.2A1.8 1.8 0 0 1 13 16.5V18.5H11V16.5A1.8 1.8 0 0 1 12 13.2Z'), S('R3 6.5 10 8 2M5 6.5V4.5A3 3 0 0 1 10.8 3', 'M7 9H9V12H7Z')),
    key: sign('Key', S('O7 12 4.5M12 12.5H22', 'M15 12.5H17V16.5H15ZM20 12.5H22.5V18H20Z'), S('O4 7.5 2.5M7 7.5H14', 'M9 8H11V11H9ZM13 7H15V13H13Z')),
    show: sign('Show', S('M1.5 12C6 4.5 18 4.5 22.5 12C18 19.5 6 19.5 1.5 12Z', 'O12 12 3.5'), S('M1 8C4 2.5 12 2.5 15 8C12 13.5 4 13.5 1 8Z', 'O8 8 2.4')),
    hide: sign('Hide', S('M1.5 9.5C6 16.5 18 16.5 22.5 9.5M12 15V19.5M6.2 13.2L3.7 17M17.8 13.2L20.3 17'), S('M1 6.5C4 11.5 12 11.5 15 6.5M8 10.5V13.5M4.2 9L2.5 11.8M11.8 9L13.5 11.8')),
    shield: sign('Protect', S('M12 2.5C15 4.5 18 5.5 21 5.5C21 13 18 18.5 12 21.5C6 18.5 3 13 3 5.5C6 5.5 9 4.5 12 2.5Z', 'M12 2.5C15 4.5 18 5.5 21 5.5C21 13 18 18.5 12 21.5Z'), S('M8 1.5C10 3 12 3.5 14 3.5C14 9 12 12.5 8 14.5C4 12.5 2 9 2 3.5C4 3.5 6 3 8 1.5Z', 'M8 1.5C10 3 12 3.5 14 3.5C14 9 12 12.5 8 14.5Z')),
    // Places
    place: sign('Place', S('M12 22C7 16 4 13 4 9.5A8 7.5 0 0 1 20 9.5C20 13 17 16 12 22Z', 'O12 9.7 2.8'), S('M8 15C4.5 11 2 9 2 6.5A6 5.5 0 0 1 14 6.5C14 9 11.5 11 8 15Z', 'O8 6.8 2')),
    world: sign('World', S(RING + 'E12 12 4 9.5M3 8.5H21M3 15.5H21'), S(RING_ + 'E8 8 2 6.5M2 8.5H14')),
    train: sign('Train', S('M5 17.5V2.5H16A3 3 0 0 1 19 5.5V17.5ZM5 10.5H19M8 18L5 22M16 18L19 22', 'O8.7 14 1.4O15.3 14 1.4'), S('M3 11.5V1.5H11A2 2 0 0 1 13 3.5V11.5ZM3 6.5H13M5 12L3 15M11 12L13 15', 'M5 8H7V10H5ZM9 8H11V10H9Z')),
    bicycle: sign('Bicycle', S('O5.5 16 3.8O18.5 16 3.8M5.5 16L9 9.5H16L12 16H5.5M12 16L8.5 7M18.5 16L15.5 5.5H18.5', 'M6 5.5H11V7.5H6Z'), S('O4 11 2.5O12 11 2.5M4 11L6.5 6.5H11M12 11L10 2.5H13', 'M4 4H8V6H4Z')),
    cup: sign('Pause for a cup', S('M3 8.5H17V15.5A5 5 0 0 1 12 20.5H8A5 5 0 0 1 3 15.5ZM17 10.5H18.5A3 3 0 0 1 18.5 16.5H17M8 2V5M12 2V5', 'M3 12H17V15.5A5 5 0 0 1 12 20.5H8A5 5 0 0 1 3 15.5Z'), S('M2 5.5H11V10.5A3 3 0 0 1 8 13.5H5A3 3 0 0 1 2 10.5ZM11 6.5H12A2.5 2.5 0 0 1 12 11.5H11M5 1V3M8 1V3', 'M2 8H11V10.5A3 3 0 0 1 8 13.5H5A3 3 0 0 1 2 10.5Z')),
    // The machine
    battery: sign('Battery', S('R2 6.5 18 11 2', 'M5 9.5H12V14.5H5ZM21 10H23V14H21Z'), S('R1 3.5 12 9 1.5', 'M3 6H8V10H3ZM14 6H16V10H14Z')),
    wifi: sign('Wi-Fi', S('M2 9A14 14 0 0 1 22 9M6 13.2A8.4 8.4 0 0 1 18 13.2', 'O12 18.2 2.6'), S('M1 6A10 10 0 0 1 15 6M4 9.2A5.8 5.8 0 0 1 12 9.2', 'O8 12.7 1.9')),
    power: sign('Power', S('M7 5A8.5 8.5 0 1 0 17 5', 'M10.5 2H13.5V11.5H10.5Z'), S('M4.5 3.5A6 6 0 1 0 11.5 3.5', 'M7 1H9V8H7Z')),
    warning: sign('Warning', S('M12 2.5L22.5 20.5H1.5Z', 'M10.7 8.5H13.3L12.8 14H11.2ZO12 17 1.5'), S('M8 1.5L15 14.5H1Z', 'M7 6H9V10H7ZM7 11H9V13H7Z')),
    info: sign('About', S(RING, 'M11 10.5H13V17.5H11ZO12 7.3 1.5'), S(RING_, 'M7 7H9V12H7ZM7 4H9V6H7Z')),
    help: sign('Help', S(RING + 'M8.5 9.5A3.5 3.2 0 1 1 13.5 12.3C12.3 13 12 13.3 12 14.5', 'O12 17.3 1.5'), S(RING_ + 'M6 6.5A2 2 0 1 1 9 8.2C8.2 8.7 8 9 8 9.8', 'M7 11H9V13H7Z')),
    idea: sign('Idea', S('M9 16.5C9 13.5 5 12.5 5 8.5A7 6 0 0 1 19 8.5C19 12.5 15 13.5 15 16.5Z', 'M8.5 18H15.5V20L13.5 22.5H10.5L8.5 20Z'), S('M6 10.5C6 8.5 3 8 3 5.5A5 4 0 0 1 13 5.5C13 8 10 8.5 10 10.5Z', 'M6 12H10V14L9 15H7L6 14Z')),
    brush: sign('Paint', S('M21.5 2.5L15 14L10 9.5Z', 'M9 11C12.5 12 13.5 14 12.5 16.5C11 20.5 6.5 21.5 2 21.5C5.5 19 3.5 11.5 9 11Z'), S('M14.5 1.5L10 9L7 6.5Z', 'M6 7.5C8.5 8 9.5 9.5 8.5 11.5C7.5 14 4 14.5 1 14.5C3.5 12.5 2 8 6 7.5Z')),
    code: sign('Code', S('M7.5 6L2 12L7.5 18M16.5 6L22 12L16.5 18', 'M13 4H15.2L11 20H8.8Z'), S('M5 4L1 8L5 12M11 4L15 8L11 12', 'M8.7 3H10.2L7.3 13H5.8Z')),
    terminal: sign('Terminal', S('R2 3.5 20 17 3M6 8L10 12L6 16', 'M12 15H18V17H12Z'), S('R1 2.5 14 11 2M4 5.5L6.5 8L4 10.5', 'M8 9H12V11H8Z')),
    grid: sign('Grid', S('M15 3.5H20V9.5H15ZM4 14.5H9V20.5H4ZM15 14.5H20V20.5H15Z', 'M3 3H10V10H3Z'), S('M10 2.5H13V6.5H10ZM3 9.5H6V13.5H3ZM10 9.5H13V13.5H10Z', 'M2 2H7V7H2Z')),
    list: sign('List', S('M8 5.5H22M8 12.5H22M8 19.5H22', 'O3.7 5.5 1.8O3.7 12.5 1.8O3.7 19.5 1.8'), S('M5 3.5H15M5 8.5H15M5 13.5H15', 'M1 2.5H3V4.5H1ZM1 7.5H3V9.5H1ZM1 12.5H3V14.5H1Z')),
    sidebar: sign('Sidebar', S('R3 4.5 18 15 3', 'M3 4.5H9V19.5H6A3 3 0 0 1 3 16.5Z'), S('R2 2.5 12 11 2', 'M2 2H6V14H4A2 2 0 0 1 2 12Z')),
    leave: sign('Sign out', S('M12 3.5H4V20.5H12M9 12.5H16', 'M22 12.5L15.5 7V18Z'), S('M8 2.5H2V13.5H8M6 8.5H10', 'M15 8.5L10 4.5V12.5Z')),
};
