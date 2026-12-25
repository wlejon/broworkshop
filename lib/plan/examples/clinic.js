// Four weeks of a ward with three shifts and fourteen nurses, of whom some may lead a night.

const full = 36, part = 28;

export const problem = {
    kind: 'roster', name: 'Ward 3, March', start: '2026-03-02', days: 28,
    shifts: [
        { id: 'early', name: 'Early', short: 'E', from: '7:00', to: '15:00', hours: 7.5 },
        { id: 'late', name: 'Late', short: 'L', from: '14:30', to: '22:30', hours: 7.5 },
        { id: 'night', name: 'Night', short: 'N', from: '22:00', to: '7:30', hours: 9 },
    ],
    needs: [
        { shift: 'early', days: 'mon-fri', count: 3, most: 5 }, { shift: 'early', days: 'sat,sun', count: 2, most: 3 },
        { shift: 'late', days: 'mon-fri', count: 3, most: 4 }, { shift: 'late', days: 'sat,sun', count: 2, most: 3 },
        { shift: 'night', count: 2, most: 2 }, { shift: 'night', count: 1, skill: 'lead' },
    ],
    rules: { rest: 11, inRow: 5, hoursInWeek: 48, weekends: 3, nightsInRow: 4, freeAfterNights: 1 },
    people: [
        { id: 'ada', name: 'Ada', skills: 'lead', hours: full, off: [['2026-03-16', '2026-03-20']], wishes: [{ on: ['2026-03-14', '2026-03-15'], want: 'off', weight: 3 }] },
        { id: 'ben', name: 'Ben', skills: 'lead', hours: full, wishes: [{ on: '2026-03-08', want: 'off' }] },
        { id: 'cleo', name: 'Cleo', skills: 'lead', hours: full },
        { id: 'dan', name: 'Dan', skills: 'lead', hours: part, wishes: [{ on: [['2026-03-23', '2026-03-25']], want: 'night' }] },
        { id: 'eva', name: 'Eva', skills: 'lead', hours: part, off: ['2026-03-05', '2026-03-06'] },
        { id: 'finn', name: 'Finn', hours: full, wishes: [{ on: ['2026-03-21', '2026-03-22'], want: 'off', weight: 2 }] },
        { id: 'gita', name: 'Gita', hours: full, shifts: ['early', 'late'] },
        { id: 'hugo', name: 'Hugo', hours: full, off: [['2026-03-09', '2026-03-13']] },
        { id: 'ines', name: 'Ines', hours: full },
        { id: 'jon', name: 'Jon', hours: full, wishes: [{ on: '2026-03-04', want: 'early' }, { on: '2026-03-11', want: 'early' }] },
        { id: 'kim', name: 'Kim', hours: part, shifts: ['early', 'late'], wishes: [{ on: '2026-03-28', want: 'off' }] },
        { id: 'lea', name: 'Lea', hours: part },
        { id: 'max', name: 'Max', hours: part, before: ['night', 'night'] },
        { id: 'nora', name: 'Nora', hours: part, rules: { nightsInRow: 2 } },
    ],
};
