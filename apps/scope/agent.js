// apps/scope/agent.js — the open page as `scope`, for whoever drives it from
// outside (bro-ctl eval, a test). A person sees each thing done; answers are text or plain data.
//
//   await scope.open('C:/rec/pump.wav')          what was opened
//   scope.look(2, 5)                             seconds seen; scope.select(2.1, 2.4) for a part, scope.select() for none
//   scope.ask('is something knocking?')          sentences about the part
//   scope.filter({ pass: 40, stop: 60 })         as design() takes it; what the filter does, or why it cannot be. scope.filter(null)
//   scope.save('C:/rec/clean.wav')               the whole recording, filtered
//   scope.compare('right', { speed: 343, spacing: 0.2 })   what another column has to do with this one; await scope.beside(path) puts a file beside it
//   scope.orders({ by: 'pulses', column: 'pickup' })        or { by: 'speed', column } in turns a minute, or { from: 5, to: 60, order: 1 }
//   scope.report('C:/rec/pump.pdf', { title, note })        all that was found so far, as .pdf or .html
//   scope.plant([1], [1, 2, 1], 0.2)             a loop, tuned; scope.find('heat') has the plant from another column
//   scope.poles(-1, 1)                           puts the loop's pair at -1 ± 1i; scope.tune({ overshoot: 0.05, sensitivity: 1.6 })

export function agentOf({ desk, view, wanted, loop, open, sample, look, select, askNow, findPlant, filterChanged, looped, store, filteredPart, openBeside, compareWith, byOrders, makeReport }) {
    const describe = () => {
        const { rec } = desk, poles = loop.poles.map((p) => `${+p[0].toPrecision(3)}${Math.abs(p[1]) > 1e-9 ? `${p[1] < 0 ? '-' : '+'}${+Math.abs(p[1]).toPrecision(3)}i` : ''}`).join(', ');
        return [rec ? `${rec.name}: ${rec.x.length} samples at ${rec.rate} a second, ${+rec.seconds.toPrecision(5)} s${rec.columns.length ? `; column ${rec.column} of ${rec.columns.join(', ')}` : ''}. Seen: ${view.from} to ${view.to} s${view.select ? `, selected ${view.select.join(' to ')}` : ''}.` : 'Nothing is open.', wanted.filter ? `Filter: ${JSON.stringify(wanted.spec)}. ${wanted.filter.check().text}` : 'No filter.', `Loop: ${loop.code}, poles ${poles}. ${loop.text}`].join('\n');
    };
    const need = () => { if (!desk.rec) throw new Error('scope: nothing is open'); }, looping = () => { looped(); return `${loop.code}\n${loop.text}`; };
    return {
        describe,
        open: async (path) => { await open(path); return describe(); },
        sample: (id) => { sample(id); return describe(); },
        look: (from, to) => { need(); look(from, to); return describe(); },
        select: (from = null, to = null) => { need(); select(from, to); return describe(); },
        ask: (question = '') => { need(); return askNow(question).answer; },
        filter: (spec) => { need(); if (spec) wanted.set(spec); else wanted.kind('none'); filterChanged(true); if (wanted.wrong) throw new Error(`scope: ${wanted.wrong}`); return wanted.filter ? wanted.filter.check().text : 'No filter.'; },
        save: (path) => { need(); if (!wanted.filter) throw new Error('scope: there is no filter to save by'); return store(path, filteredPart(0, desk.rec.x.length)); },
        beside: async (path) => { need(); await openBeside(path); return describe(); },
        compare: (column, o = {}) => { need(); return compareWith(column, o).text; },
        orders: (o = {}) => { need(); return byOrders(o).text; },
        report: (path, o = {}) => { need(); const r = makeReport(o); if (path) r.save(path); return r.text; },
        plant: (num, den, delay) => { loop.plant(num, den, delay); return looping(); },
        find: (input) => { need(); const r = findPlant(input); return `${r.text}\nAs a first order: ${JSON.stringify({ gain: loop.num[0], tau: loop.den[0], delay: loop.delay })}\n${loop.code}`; },
        poles: (re, im) => { loop.pole(re, im); return looping(); },
        gains: (g) => { loop.gains(g); return looping(); },
        tune: (o = {}) => { loop.tune(o); return looping(); },
    };
}
