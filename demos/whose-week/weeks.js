// weeks.js — a made-up household and five of its weeks.
import { every } from '/lib/family/week.js';

export const people = [
    { name: 'Oma', age: 71, helper: true, face: { hair: 'bun', dark: '#b9bcc4', glasses: true, tone: '#e9b795' }, colour: '#8b5aa3' },
    { name: 'Tobias', age: 43, face: { hair: 'short', dark: '#3a2a22', beard: true, tone: '#dca27c' }, colour: '#2c4f86' },
    { name: 'Marit', age: 41, face: { hair: 'bob', dark: '#a4552a', tone: '#e9b795' }, colour: '#c7402d' },
    { name: 'Juno', age: 12, face: { hair: 'curls', dark: '#5a2b22', tone: '#dfa57f' }, colour: '#2b9382' },
    { name: 'Pim', age: 6, bed: 19.5, face: { hair: 'short', dark: '#c98a3a', tone: '#ecbb98' }, colour: '#f0ad1e' },
];
const WORK = 'Mon Tue Wed Thu Fri', school = (day, takes, fetches, to = '14:45') => ({ what: 'School', pic: 'school', day, who: 'Pim', from: '8:30', to, takes, fetches, usual: true });
const usual = (days = WORK) => every(days, { what: 'School', who: 'Juno', from: '8:00', to: '15:15', usual: true });
const works = (who, days, from = '9:00', to = '17:00') => every(days, { what: 'Work', who, from, to, usual: true, travel: 25 });
const later = [
    { what: 'Costume for the play', pic: 'mask', on: '2027-04-09', days: 25, who: 'Pim' }, { what: 'New passports', pic: 'pass', on: '2027-05-07', days: 42 }, { what: 'Oma is 72', pic: 'cake', on: '2027-03-27', days: 7 }, { what: 'The sea', pic: 'sea', on: '2027-05-14', days: 5 },
];
export const WEEKS = {
    ordinary: { from: '2027-03-08', later, events: [...usual(), ...works('Tobias', 'Mon Wed Thu Fri'), ...works('Tobias', 'Tue', '9:00', '14:00'), ...works('Marit', 'Mon Thu', '9:00', '14:00'), ...works('Marit', 'Tue Wed Fri', '9:15', '17:00'),
        school('Mon', 'Marit', 'Marit'), school('Tue', 'Tobias', 'Tobias'), school('Wed', 'Marit', 'Oma'), school('Thu', 'Tobias', 'Marit'), school('Fri', 'Marit', 'Oma'),
        { what: 'Oma minds', pic: 'book', day: 'Wed', who: 'Oma', from: '15:05', to: '17:30', home: true }, { what: 'Pancakes', pic: 'supper', day: 'Fri', who: ['Oma'], from: '15:05', to: '18:30', home: true },
        { what: 'Swimming', pic: 'swim', day: 'Tue', who: 'Pim', from: '16:00', to: '16:45', at: 'the baths', takes: 'Tobias', fetches: 'Tobias' }, { what: 'Violin', pic: 'violin', day: 'Mon', who: 'Juno', from: '16:30', to: '17:15', at: 'Mrs Aske' }, { what: 'Football', pic: 'ball', day: 'Thu', who: 'Juno', from: '17:00', to: '18:30', at: 'the field' },
        { what: 'Choir', pic: 'choir', day: 'Wed', who: 'Marit', from: '19:30', to: '21:15', at: 'St Anne' }, { what: 'Match', pic: 'ball', day: 'Sat', who: ['Juno', 'Tobias'], from: '10:00', to: '12:00', at: 'Netherby' }, { what: 'Market', pic: 'shop', day: 'Sat', who: ['Marit', 'Pim'], from: '10:00', to: '11:15' }, { what: 'Walk with Bruno', pic: 'dog', day: 'Sun', who: ['Tobias', 'Marit', 'Juno', 'Pim'], from: '14:00', to: '16:00', at: 'the dyke' }] },
    empty: { from: '2027-08-02', later: [{ what: 'School begins', pic: 'school', on: '2027-08-30', days: 9 }], events: [{ what: 'Library', pic: 'book', day: 'Wed', who: ['Marit', 'Pim'], from: '10:30', to: '11:30' }, { what: 'Oma for supper', pic: 'supper', day: 'Sun', who: 'Oma', from: '17:00', to: '19:30', home: true }] },
    worst: { from: '2027-03-15', later, events: [...usual(), ...works('Tobias', 'Mon Tue Thu'), ...works('Tobias', 'Wed', '9:00', '18:30'), ...works('Tobias', 'Fri', '9:00', '16:00'), ...works('Marit', 'Mon Thu', '9:00', '14:00'), ...works('Marit', 'Tue Wed Fri', '9:15', '17:00'),
        school('Mon', 'Marit', 'Marit'), school('Tue', 'Tobias', 'Oma'), school('Wed', 'Marit', null), school('Thu', 'Tobias', 'Marit'), school('Fri', 'Marit', 'Oma', '12:00'),
        { what: 'Oma minds', pic: 'book', day: 'Tue', who: 'Oma', from: '15:05', to: '17:30', home: true }, { what: 'Oma minds', pic: 'book', day: 'Fri', who: 'Oma', from: '12:20', to: '16:30', home: true },
        { what: 'Dentist', pic: 'tooth', day: 'Mon', who: 'Pim', from: '15:15', to: '15:45', takes: 'Marit', fetches: 'Marit' }, { what: 'Violin', pic: 'violin', day: 'Mon', who: 'Juno', from: '16:30', to: '17:15', at: 'Mrs Aske' }, { what: 'Parents’ evening', pic: 'talk', day: 'Mon', who: ['Tobias', 'Marit'], from: '19:00', to: '20:30', at: 'school' },
        { what: 'Swimming', pic: 'swim', day: 'Tue', who: 'Pim', from: '17:45', to: '18:30', at: 'the baths', takes: 'Tobias', fetches: 'Tobias' }, { what: 'Rehearsal', pic: 'mask', day: 'Tue', who: 'Juno', from: '16:30', to: '18:30', at: 'the hall' }, { what: 'Boiler man', pic: 'tools', day: 'Tue', who: 'Marit', from: '18:00', to: '19:00', home: true },
        { what: 'Haircut', pic: 'scissors', day: 'Wed', who: 'Juno', from: '16:00', to: '16:45' }, { what: 'Choir', pic: 'choir', day: 'Wed', who: 'Marit', from: '19:30', to: '21:15', at: 'St Anne' },
        { what: 'Football', pic: 'ball', day: 'Thu', who: 'Juno', from: '17:00', to: '18:30', at: 'the field' }, { what: 'Lena’s party', pic: 'party', day: 'Thu', who: 'Pim', from: '15:30', to: '17:30', at: 'Mill Lane 4', takes: 'Marit', fetches: 'Marit' }, { what: 'Doctor', pic: 'doctor', day: 'Thu', who: 'Marit', from: '17:15', to: '17:45' },
        { what: 'Concert', pic: 'violin', day: 'Fri', who: ['Juno', 'Marit', 'Oma', 'Tobias', 'Pim'], from: '18:00', to: '19:45', at: 'the hall' },
        { what: 'Match', pic: 'ball', day: 'Sat', who: ['Juno', 'Tobias'], from: '9:30', to: '12:30', at: 'Ostrey' }, { what: 'Gym show', pic: 'gym', day: 'Sat', who: 'Pim', from: '10:30', to: '11:30', takes: 'Marit', fetches: 'Tobias' }, { what: 'Fetch the wardrobe', pic: 'car', day: 'Sat', who: ['Marit'], from: '11:15', to: '13:00', at: 'Holm' }, { what: 'Dinner at the Vosses’', pic: 'supper', day: 'Sat', who: ['Tobias', 'Marit'], from: '19:00', to: '23:00' },
        { what: 'Cake for school', pic: 'cake', day: 'Sun', who: ['Marit', 'Pim'], from: '15:00', to: '17:00', home: true }] },
    away: { from: '2027-05-10', later: [{ what: 'Juno’s exam', pic: 'violin', on: '2027-06-18', days: 28 }], events: [...usual('Mon Tue Wed'), ...works('Tobias', 'Mon Tue Wed'), ...works('Marit', 'Mon', '9:00', '14:00'), ...works('Marit', 'Tue Wed', '9:15', '17:00'), school('Mon', 'Marit', 'Marit'), school('Tue', 'Tobias', 'Oma'), school('Wed', 'Marit', 'Oma'), { what: 'Oma minds', pic: 'book', day: 'Tue', who: 'Oma', from: '15:05', to: '17:30', home: true }, { what: 'Oma minds', pic: 'book', day: 'Wed', who: 'Oma', from: '15:05', to: '17:30', home: true },
        { what: 'Football', pic: 'ball', day: 'Mon', who: 'Juno', from: '17:00', to: '18:30', at: 'the field' }, { what: 'Pack the car', pic: 'car', day: 'Wed', who: ['Tobias', 'Marit', 'Juno', 'Pim'], from: '18:30', to: '19:30', home: true }, { what: 'The sea', pic: 'sea', days: 'Thu-Sun', from: '9:00', to: '17:00', at: 'the yellow house', who: ['Tobias', 'Marit', 'Juno', 'Pim'], travel: 60 }, { what: 'Oma waters the plants', pic: 'plant', day: 'Sat', who: 'Oma', from: '10:00', to: '10:45', home: true }] },
};
