// lib/survey/give/answers.js: the answers, kept by whoever asks, in one file on
// their machine. Of an anonymous questionnaire a row holds the answers and
// nothing else, and goes to a place in the file that chance picks, so neither a
// time nor the order of coming tells whose it is.

import { SurveyError, count, fail, percent } from '../common.js';
import { makeSurvey, settleAnswers } from '../ask/survey.js';
import { release, singledOut } from './anonymity.js';

/** How the people were found, which decides what may be concluded (read/conclude.js). */
export const HOW = {
    random: 'drawn at random from everybody it is about',
    everyone: 'everybody it is about was asked',
    open: 'whoever saw it and wanted to answered',
};

const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
/** A word nobody guesses, of letters that are not mistaken for each other. */
export function secret(length = 10) {
    const out = [], bytes = new Uint8Array(length * 2);
    // Bytes past the last whole turn of the letters are left out, so each is as likely.
    while (out.length < length) { crypto.getRandomValues(bytes); for (const b of bytes) if (b < 248 && out.length < length) out.push(LETTERS[b % 31]); }
    return out.join('');
}
const chance = (n) => { const b = new Uint32Array(1); crypto.getRandomValues(b); return Math.floor((b[0] / 4294967296) * n); };

/**
 * new Answers(survey, { path, how, invited, population })
 * `path` is the file they are kept in (none: only in memory). `how` is 'random',
 * 'everyone' or 'open'; `invited` how many were asked, `population` how many it is about.
 */
export class Answers {
    constructor(s, { path = null, how = 'open', invited = null, population = null } = {}) {
        if (!HOW[how]) fail(`people are found "random", "everyone" or "open", not "${how}"`);
        this.survey = makeSurvey(s); this.path = path; this.how = how; this.invited = invited; this.population = population;
        this.rows = []; this.codes = null; this.begun = 0; this.reached = {};
    }
    get count() { return this.rows.length; }

    /** Codes for a link each, so that nobody answers twice and who has not answered can be reminded: a list of codes. */
    invite(n) {
        this.codes ??= {};
        const made = [];
        while (made.length < n) { const c = secret(12); if (this.codes[c] === undefined) { this.codes[c] = 0; made.push(c); } }
        this.invited = Object.keys(this.codes).length;
        this.save();
        return made;
    }
    /** Whether a code may still answer: 'free', 'used' or 'unknown'; 'free' for all when there are no codes. */
    codeState(code) { return !this.codes ? 'free' : Object.hasOwn(this.codes, code || '') ? (this.codes[code] ? 'used' : 'free') : 'unknown'; }
    /** The codes that have not answered. While fewer than `least` have, an anonymous one does not say: it would point at them. */
    waiting() {
        if (!this.codes) fail('there are no codes, so nobody knows who has not answered; ask with invite(n)');
        const least = this.survey.anonymous?.least ?? 0;
        if (this.count < least) fail(`only ${count(this.count, 'person has', 'people have')} answered; who has not is told from ${least} on, since the questionnaire is anonymous`);
        return Object.keys(this.codes).filter((c) => !this.codes[c]);
    }

    /**
     * Keeps one person's answers. Those that do not fit, or that belong to a
     * branch they were not on, are left out: `{ kept, faults }`.
     */
    add(given, { code = null, from = 'page', save = true } = {}) {
        const state = this.codeState(code);
        if (code && state !== 'free') fail(state === 'used' ? 'this code has answered already' : 'there is no such code');
        const { answers, faults } = settleAnswers(this.survey, given), row = { answers, from };
        if (!Object.keys(answers).length) return { kept: false, faults };
        if (this.survey.anonymous) this.rows.splice(chance(this.rows.length + 1), 0, row);
        else { row.day = new Date().toISOString().slice(0, 10); if (code) row.code = code; this.rows.push(row); }
        if (code && this.codes) this.codes[code] = 1;
        if (save) this.save();
        return { kept: true, faults };
    }
    /** Counted, with nothing about whom: that somebody began, and which question somebody came to. */
    noteBegun() { this.begun++; }
    noteReached(id) { this.reached[id] = (this.reached[id] || 0) + 1; }

    /** How many were asked, began and finished, in numbers and a sentence. */
    turnout() {
        const n = this.count, pages = this.rows.filter((r) => r.from === 'page').length, left = Math.max(0, this.begun - pages), parts = [`${count(n, 'person', 'people')} answered`];
        if (this.invited) parts.push(`${percent(n / this.invited)} of the ${this.invited} asked`);
        if (this.begun) parts.push(`${left} began and did not finish`);
        const ids = this.survey.questions.map((q) => q.id).filter((id) => this.reached[id]);
        let where = null, lost = 0;
        for (let i = 1; i < ids.length; i++) { const d = this.reached[ids[i - 1]] - this.reached[ids[i]]; if (d > lost) { lost = d; where = ids[i - 1]; } }
        return { answered: n, invited: this.invited, begun: this.begun, left, rate: this.invited ? n / this.invited : null, lostAt: lost > 2 && lost > this.begun * 0.05 ? where : null, sentence: `${parts.join(', ')}.` };
    }
    /** Whether the rows single people out (give/anonymity.js). */
    singledOut(least) { return singledOut(this.survey, this.rows, least); }
    /** Rows that may be given away (give/anonymity.js). */
    release(options) { return release(this.survey, this.rows, options); }

    toJSON() { const { survey, how, invited, population, rows, codes, begun, reached } = this; return { kind: 'survey answers', survey, how, invited, population, codes, begun, reached, rows }; }
    /** Writes the file whole and then puts it in the place of the old one, so a stop midway loses nothing. */
    save(path = this.path) {
        if (!path) return this;
        const fs = require('fs'), half = `${path}.part`;
        fs.writeFileSync(half, JSON.stringify(this));
        fs.renameSync(half, path);
        return this;
    }
    /** The answers of a file that `save` wrote; they go on being kept there. */
    static load(path) {
        const o = JSON.parse(require('fs').readFileSync(path, 'utf8'));
        if (o.kind !== 'survey answers') throw new SurveyError(`${path} holds no answers of a questionnaire`);
        const a = new Answers(o.survey, { path, how: o.how, invited: o.invited, population: o.population });
        return Object.assign(a, { rows: o.rows, codes: o.codes, begun: o.begun, reached: o.reached });
    }
}
