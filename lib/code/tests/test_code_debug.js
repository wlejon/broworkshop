// A debug session over an adapter made of a function: what is asked, in which order,
// and what is made of the answers.
import { check, eq, test, done, waitFor } from '/lib/kit/test.js';
import { DapSession } from '/lib/code/debug/dap.js';
import { conditionOf } from '/lib/code/debug/devtools.js';

const settle = (promise, what) => { let state = 0, error = null, value; promise.then((v) => { value = v; state = 1; }, (e) => { error = e; state = 2; }); waitFor(() => state, what); if (error) throw error; return value; };

// An adapter that stops at line 3, and a line further with each step.
function adapter(more = {}) {
    const t = { calls: [], line: 3, closed: false, close() { t.closed = true; } };
    const event = (name, body = {}) => t.onMessage({ type: 'event', event: name, body });
    t.event = event;
    let launch = null;
    const answers = {
        initialize: () => ({ supportsConfigurationDoneRequest: true, supportsSetVariable: true, exceptionBreakpointFilters: [{ filter: 'raised' }, { filter: 'uncaught', default: true }] }),
        setBreakpoints: (a) => ({ breakpoints: a.breakpoints.map((b, i) => ({ id: i + 1, verified: b.line < 100, line: b.line + 1, message: b.line < 100 ? '' : 'no code there' })) }),
        threads: () => ({ threads: [{ id: 7, name: 'main' }] }),
        stackTrace: () => ({ stackFrames: [{ id: 1, name: 'f', line: t.line, column: 5, source: { path: '/a/b.py' } }, { id: 2, name: 'inside', line: 9, column: 1, source: { path: '/lib.py', presentationHint: 'deemphasize' } }] }),
        scopes: () => ({ scopes: [{ name: 'Locals', variablesReference: 11 }, { name: 'Globals', variablesReference: 12, expensive: true }] }),
        variables: () => ({ variables: [{ name: 'x', value: '1', type: 'int', variablesReference: 0 }, { name: 'list', value: '[2]', type: 'list', variablesReference: 13 }] }),
        evaluate: (a) => (a.expression === 'bad' ? null : { result: `<${a.expression} in ${a.frameId}>`, variablesReference: 0 }),
        setVariable: (a) => ({ value: a.value }),
        ...more,
    };
    t.send = (m) => {
        t.calls.push(m);
        if (m.type !== 'request') return;
        const reply = (body, to = m) => t.onMessage(body ? { type: 'response', request_seq: to.seq, command: to.command, success: true, body } : { type: 'response', request_seq: to.seq, command: to.command, success: false, body: { error: { format: 'cannot do {what}', variables: { what: 'that' } } } });
        Promise.resolve().then(() => {
            if (m.command === 'launch') { launch = m; event('initialized'); return; }
            reply(answers[m.command] ? answers[m.command](m.arguments) : {});
            // Together, as when they come in one piece.
            if (m.command === 'configurationDone') { reply({}, launch); event('output', { category: 'stdout', output: 'hello\n' }); event('stopped', { reason: 'breakpoint', threadId: 7 }); }
            if (m.command === 'next') { t.line++; event('stopped', { reason: 'step', threadId: 7 }); }
        });
    };
    t.asked = (command) => t.calls.filter((m) => m.command === command && m.type === 'request');
    return t;
}

test('starting, stopping at a breakpoint, stepping', () => {
    const t = adapter(), list = [{ line: 2, condition: 'x > 1' }, { line: 200 }], printed = [];
    const session = new DapSession(t, { type: 'fake', request: 'launch', name: 'It', program: 'b.py' }, { breakpoints: new Map([['/a/b.py', list]]) });
    session.on('output', (e) => printed.push([e.kind, e.text]));
    waitFor(() => session.state === 'stopped', 'the stop');
    eq(t.calls.filter((m) => m.type === 'request').slice(0, 5).map((m) => m.command), ['initialize', 'launch', 'setBreakpoints', 'setExceptionBreakpoints', 'configurationDone']);
    eq(t.asked('launch')[0].arguments, { type: 'fake', program: 'b.py' });
    eq(t.asked('setExceptionBreakpoints')[0].arguments, { filters: ['uncaught'] });
    eq(list.map((b) => [b.verified, b.at, b.message]), [[true, 3, ''], [false, 201, 'no code there']]);
    eq(printed, [['text', 'hello\n']]);
    eq(session.frames.map((f) => [f.name, f.path, f.line, f.dim]), [['f', '/a/b.py', 3, false], ['inside', '/lib.py', 9, true]]);
    eq([session.thread, session.why], [7, 'breakpoint']);
    settle(session.go('next'), 'a step');
    waitFor(() => session.state === 'stopped' && session.frames.length && session.frames[0].line === 4, 'the next line');
    // Told by the adapter later on.
    t.event('breakpoint', { reason: 'changed', breakpoint: { id: 2, verified: true, line: 205 } });
    eq([list[1].verified, list[1].at], [true, 205]);
    settle(session.stop(), 'the end');
    eq([session.state, session.why, t.closed], ['ended', '', true]);
    eq(t.asked('disconnect')[0].arguments, { terminateDebuggee: true });
});

test('looking at what is there', () => {
    const t = adapter(), session = new DapSession(t, { type: 'fake', request: 'launch' });
    waitFor(() => session.state === 'stopped', 'the stop');
    const scopes = settle(session.scopes(session.frames[0]), 'the scopes');
    eq(scopes.map((s) => [s.name, s.ref, s.slow]), [['Locals', 11, false], ['Globals', 12, true]]);
    eq(settle(session.children(11), 'the variables').map((v) => [v.name, v.value, v.ref]), [['x', '1', 0], ['list', '[2]', 13]]);
    eq(settle(session.evaluate('a', session.frames[0]), 'a value').value, '<a in 1>');
    eq(settle(session.setValue(11, 'x', '5'), 'another value').value, '5');
    let why = '';
    try { settle(session.evaluate('bad'), 'an error'); } catch (e) { why = e.message; }
    eq(why, 'cannot do that');
    settle(session.stop(), 'the end');
});

test('what does not start says why', () => {
    const t = adapter({ initialize: () => null }), session = new DapSession(t, { type: 'fake', request: 'launch' });
    waitFor(() => session.state === 'ended', 'the end');
    eq(session.why, 'cannot do that');
    let why = '';
    try { settle(session.evaluate('a'), 'a value'); } catch (e) { why = e.message; }
    check(/ended/.test(why), why);
    const gone = adapter(), other = new DapSession(gone, { type: 'fake', request: 'launch' });
    gone.onClose('it fell over');
    eq([other.state, other.why], ['ended', 'it fell over']);
});

test('a program that wants a terminal gets one', () => {
    const t = adapter(), session = new DapSession(t, { type: 'fake', request: 'launch' }, { runInTerminal: ({ args }) => (args[0] === 'run' ? 42 : 0) });
    waitFor(() => session.state === 'stopped', 'the stop');
    t.onMessage({ type: 'request', seq: 900, command: 'runInTerminal', arguments: { args: ['run'] } });
    waitFor(() => t.calls.some((m) => m.type === 'response' && m.request_seq === 900), 'the answer');
    const answer = t.calls.find((m) => m.type === 'response' && m.request_seq === 900);
    eq([answer.success, answer.body.processId], [true, 42]);
    settle(session.stop(), 'the end');
});

test('a message printed at a breakpoint is a condition that is never true', () => {
    eq(conditionOf({ condition: 'a > 1' }), 'a > 1');
    eq(conditionOf({}), '');
    eq(conditionOf({ logMessage: 'x is {x}, "y" {y.z}' }), '(console.log("x is ", (x), ", \\"y\\" ", (y.z)), false)');
    eq(conditionOf({ logMessage: 'here', condition: 'a || b' }), '(a || b) && (console.log("here"), false)');
});

done('lib/code debug');
