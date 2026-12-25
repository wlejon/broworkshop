// A school of twelve classes: 24 periods a week each, one gym, two laboratories, an art and a music room.

const classes = ['5', '6', '7', '8'].flatMap((year) => ['a', 'b', 'c'].map((c) => year + c));
// Who teaches which classes: each list is dealt round the teachers of the subject.
const staff = { German: ['Abel', 'Brandt', 'Cordes'], Maths: ['Dietz', 'Ebert', 'Falk'], English: ['Graf', 'Hahn'], Science: ['Ihde', 'Jung'], World: ['Koch', 'Lenz', 'Marx'], Sport: ['Noll', 'Otto'], Art: ['Petri'], Music: ['Quast'] };
const week = [['German', 'German', 5], ['Maths', 'Maths', 4], ['English', 'English', 3], ['Science', 'Science', 3, 'lab'], ['History', 'World', 2], ['Geography', 'World', 2], ['Sport', 'Sport', 1, 'gym', 2], ['Art', 'Art', 1, 'art', 2], ['Music', 'Music', 1, 'music']];
const off = { Abel: ['fri'], Graf: ['mon:1-2'], Hahn: ['wed:5-6'], Koch: ['thu:4-6'], Quast: ['mon', 'tue'] };

export const problem = {
    kind: 'timetable', name: 'School, spring term', start: '2026-02-02', days: ['mon', 'tue', 'wed', 'thu', 'fri'], periods: 6,
    times: [['8:00', '8:45'], ['8:50', '9:35'], ['9:55', '10:40'], ['10:45', '11:30'], ['11:45', '12:30'], ['12:35', '13:20']],
    classes: classes.map((id) => ({ id, size: 26, room: `R${id}` })),
    teachers: Object.values(staff).flat().map((id) => ({ id, most: 6, ...(off[id] ? { off: off[id] } : {}) })),
    rooms: [...classes.map((id) => ({ id: `R${id}`, kind: 'plain', seats: 30 })), { id: 'Lab 1', kind: 'lab', seats: 28 }, { id: 'Lab 2', kind: 'lab', seats: 28 }, { id: 'Gym', kind: 'gym' }, { id: 'Art room', kind: 'art', seats: 28 }, { id: 'Music room', kind: 'music', seats: 30 }],
    lessons: classes.flatMap((c, i) => week.map(([subject, group, count, room = 'plain', length = 1]) => ({ subject, class: c, teacher: staff[group][i % staff[group].length], count, length, ...(room === 'plain' ? {} : { room }) }))),
};
