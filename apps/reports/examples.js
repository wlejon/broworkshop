// apps/reports/examples.js — three reports over data made up from a seed: one of
// groups, one over time, and one of a trial in which chance decided the groups.
import { Random } from "/lib/frame/index.js";
import { compare, relate, report, share, spread, trend } from "/lib/report/index.js";

const DAY = 86400000, round = (v, d = 1) => Number(v.toFixed(d));

export function clinicVisits() {
    const r = new Random(11), out = [];
    for (const [clinic, base] of [['North', 14], ['Harbour', 27], ['Mill Lane', 6], ['Old Town', 14.5]]) for (let i = 0; i < 120; i++) {
        const ahead = r.int(10), wait = Math.max(1, Math.round(base + 2.4 * ahead + 6 * r.normal()));
        // A few were never timed.
        out.push({ visit: `${clinic} ${i + 1}`, clinic, ahead, wait: r.uniform() < 0.02 ? null : wait, left: r.uniform() < 0.02 + 0.006 * wait });
    }
    return out;
}

export function meterReadings() {
    const r = new Random(12), out = [], from = Date.UTC(2021, 0, 1), days = 1461;
    let weather = 0;
    for (let d = 0; d < days; d++) {
        weather = 0.7 * weather + 2 * r.normal();
        const temp = 11 - 8 * Math.cos(((d - 20) / 365.25) * 2 * Math.PI) + weather;
        out.push({ day: new Date(from + d * DAY), temp: round(temp), kwh: round(Math.max(2, 14 + 0.9 * Math.max(0, 16 - temp) - 0.004 * d + 2.2 * r.normal())) });
    }
    return out;
}

export function reminderTrial() {
    const r = new Random(13), out = [];
    for (let i = 0; i < 640; i++) {
        const arm = i % 2 ? 'Message' : 'No message', came = r.uniform() < (arm === 'Message' ? 0.88 : 0.68);
        out.push({ patient: `P${1000 + i}`, arm, age: 18 + r.int(70), came, minutes: came ? Math.round(17 + 5 * r.normal()) : null });
    }
    return out;
}

export const EXAMPLES = [
    {
        id: 'clinics', title: 'Waiting at four clinics', claims: ['Waits are longest in Harbour and shortest in Mill Lane.', 'Each further person ahead goes with a longer wait.'],
        make: (claims) => report(clinicVisits(), {
            title: 'Waiting at four clinics', subtitle: 'Walk-in visits over one month', claims, rows: 'visit',
            intro: 'Patients say the wait depends on where they go. This report asks how long they wait, whether the clinics differ, and what else goes with a long wait.',
            about: 'Visits made up for this example, 120 to a clinic. Reception notes when a patient arrives and when they are seen; how many were ahead is counted at arrival.',
            columns: { wait: { label: 'Waiting time', unit: 'min', better: 'lower' }, ahead: { label: 'People ahead' }, clinic: { label: 'Clinic' } },
            questions: [compare('wait', 'clinic'), relate('wait', 'ahead', { given: ['clinic'], step: 1 }), share('left', { by: 'clinic', said: 'left before being seen' }), spread('wait')],
        }),
    },
    {
        id: 'meter', title: 'Four years of a house\'s electricity', claims: ['Electricity use fell from 2021 to 2024.', 'Colder days go with higher use.'],
        make: (claims) => report(meterReadings(), {
            title: 'Four years of a house\'s electricity', claims, rows: 'day',
            intro: 'The house was insulated bit by bit. Did it use less, and how much of its use goes with the weather?',
            about: 'Daily readings made up for this example, with the mean temperature outside.',
            columns: { kwh: { label: 'Electricity use', unit: 'kWh', words: ['use'], better: 'lower' }, temp: { label: 'Outside temperature', unit: '\u00b0C', words: ['colder', 'warmer'], more: ['warmer'], less: ['colder'] }, day: { label: 'Day' } },
            questions: [trend('kwh', 'day', { every: '1mo', reduce: 'sum', season: 'month' }), relate('kwh', 'temp', { step: 1 }), trend('temp', 'day', { every: '1mo', season: 'month' })],
        }),
    },
    {
        id: 'reminders', title: 'Do reminders bring patients in?', claims: ['The message raised the share that came.'],
        make: (claims) => report(reminderTrial(), {
            title: 'Do reminders bring patients in?', subtitle: 'A trial with 640 patients', claims, rows: 'patient', subject: 'patient', design: { randomised: 'arm' },
            intro: 'Half of the patients with a booking, drawn by lot, were sent a message the day before.',
            about: 'Bookings made up for this example. Every patient is in the trial once.',
            columns: { came: { label: 'Came' }, arm: { label: 'Reminder' }, minutes: { label: 'Length of the visit', unit: 'min' }, age: { label: 'Age', unit: 'years' }, patient: { label: 'Patient' } },
            questions: [share('came', { by: 'arm', said: 'came' }), compare('minutes', 'arm'), spread('age')],
        }),
    },
];
