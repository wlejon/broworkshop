// Queues, agents and digital logic.
import { check, done, eq, near, test, throws, tier } from "/lib/kit/test.js";
import { Sim, replicate } from "/lib/model/events/sim.js";
import { Random, Tally, confidence, studentT } from "/lib/model/events/random.js";
import { World } from "/lib/model/events/agents.js";
import { truthTable, verilog } from "/lib/model/logic/sim.js";

// --- chance ---
test('distributions have their means and spreads', () => {
    const r = new Random(11), n = tier(20000, 100000), of = (f) => { const t = new Tally(); for (let i = 0; i < n; i++) t.add(f()); return t; }, like = (t, mean, sd, what) => { near(t.mean, mean, (5 * sd) / Math.sqrt(n), `${what} mean`); near(t.sd / sd, 1, 0.05, `${what} sd`); };
    like(of(() => r.exponential(3)), 3, 3, 'exponential'); like(of(() => r.normal(10, 2)), 10, 2, 'normal'); like(of(() => r.lognormal(5, 1)), 5, 1, 'lognormal');
    like(of(() => r.gamma(2.5, 2)), 5, Math.sqrt(10), 'gamma'); like(of(() => r.poisson(80)), 80, Math.sqrt(80), 'poisson'); like(of(() => r.binomial(100, 0.3)), 30, Math.sqrt(21), 'binomial');
    like(of(() => r.beta(2, 3)), 0.4, 0.2, 'beta'); like(of(() => r.triangular(0, 1, 5)), 2, Math.sqrt(21 / 18), 'triangular');
    eq(new Random(5).stream('a').unit(), new Random(5).stream('a').unit(), 'the same seed, the same numbers');
});
test('intervals', () => { near(studentT(0.95, 10), 2.2281388520, 1e-7); near(studentT(0.95, 1), 12.7062047, 1e-5); const c = confidence([1, 2, 3, 4, 5]); near(c.half, (2.7764451 * Math.sqrt(2.5)) / Math.sqrt(5), 1e-6); });

// --- events ---
test('one place, two who want it', () => {
    const sim = new Sim(), desk = sim.resource('desk'), log = [];
    for (const [name, at] of [['a', 0], ['b', 1]]) sim.process(name, function* (s) { yield s.wait(at); const c = yield desk.request(); yield s.wait(5); desk.release(c); log.push(`${name}${s.now}`); });
    sim.run();
    eq(log, ['a5', 'b10']); near(desk.waits.mean, 2, 1e-12); near(desk.queue.mean, 0.4, 1e-12); near(desk.utilization, 1, 1e-12); eq(sim.trust.stuck, []);
});
test('patience, priority, interruption, stores, any and all', () => {
    const sim = new Sim(), desk = sim.resource('desk'), box = sim.store('box'), log = [];
    sim.process('holder', function* (s) { yield* desk.use(10); log.push(`free ${s.now}`); });
    sim.process('hasty', function* (s) { yield s.wait(1); const c = yield desk.request({ patience: 3 }); log.push(`hasty ${c === null} ${s.now}`); });
    sim.process('late', function* (s) { yield s.wait(2); yield* desk.use(1); log.push(`late ${s.now}`); });
    sim.process('urgent', function* (s) { yield s.wait(5); yield* desk.use(1, { priority: -1 }); log.push(`urgent ${s.now}`); });
    const sleeper = sim.process('sleeper', function* (s) { try { yield s.wait(100); } catch (e) { log.push(`${e.reason} ${s.now}`); } });
    sim.process('waker', function* (s) { yield s.wait(3); sleeper.interrupt('up'); yield box.put('x'); });
    sim.process('taker', function* (s) { const r = yield s.any([box.get(), s.wait(50)]); log.push(`${r.index} ${r.value} ${s.now}`); const l = yield s.all([s.wait(1, 'p'), s.wait(2, 'q')]); log.push(`${l.join('')} ${s.now}`); });
    sim.run();
    eq(log, ['up 3', '0 x 3', 'hasty true 4', 'pq 5', 'free 10', 'urgent 11', 'late 12']); eq(sim.now < 101, true);
});
test('M/M/1 and M/D/1 wait as Pollaczek and Khinchine say', () => {
    const wait = (service) => replicate((sim) => { const d = sim.resource('server'), g = sim.random('gaps'), s = sim.random('service'); sim.arrivals('job', () => g.exponential(1.25), function* () { yield* d.use(service(s)); }); return () => ({ wait: d.waits.mean, queue: d.queue.mean, gap: sim.trust.little[0].gap }); }, { runs: tier(8, 20), until: tier(10000, 20000), warmup: 1000, level: 0.99 });
    const m = wait((s) => s.exponential(1)), d = wait(() => 1);
    check(m.wait.low < 4 && m.wait.high > 4, `M/M/1 ${m.wait.low}..${m.wait.high}`); check(d.wait.low < 2 && d.wait.high > 2, `M/D/1 ${d.wait.low}..${d.wait.high}`); near(m.queue.mean / m.wait.mean, 0.8, 0.03); check(m.gap.mean < 0.05, 'Little');
});
test('who is stuck, and a process that fails', () => {
    const sim = new Sim(), a = sim.resource('press');
    sim.process('smith', function* () { yield a.request(); yield a.request(); });
    sim.run();
    eq(sim.trust.stuck, ['smith waits for a place at press']);
    const bad = new Sim();
    bad.process('clerk', function* (s) { yield s.wait(2); throw new Error('no ink'); });
    throws(() => bad.run(), /clerk at time 2: no ink/);
    throws(() => { const s = new Sim(); s.process('p', function* () { yield undefined; }); s.run(); }, /yielded nothing/);
});

// --- agents ---
test('neighbours across a joined edge, a field that loses nothing, runs that repeat', () => {
    const w = new World({ width: 10, height: 10, reach: 1 });
    const [a, b, c] = w.add(3, (r, k) => ({ x: [0.2, 9.9, 5][k], y: 5 }));
    eq(w.near(a, 0.5).map((q) => q.id), [b.id]); check(w.nearest(a, 5.1) === b && !w.near(a, 1).includes(c), 'nearest'); near(w.toward(a, b).dx, -0.3, 1e-12);
    const f = w.field('scent', { columns: 10, rows: 10 });
    f.add(0, 0, 100);
    for (let k = 0; k < 20; k++) f.spread(0.5);
    near(f.total, 100, 1e-9);
    const run = () => new World({ seed: 4 }).watch('sum', (v) => v.agents.reduce((s, q) => s + q.x, 0)).rule((q, v) => v.move(q, q.x + v.random.normal(), q.y));
    const one = run(), two = run();
    for (const v of [one, two]) { v.add(50, () => ({})); v.run(20); }
    eq(one.series.sum, two.series.sum);
});

// --- logic ---
test('a counter counts, resets, and starts unknown', () => {
    const m = verilog('module counter #(parameter W = 4)(input clk, rst, output reg [W-1:0] q);\n always @(posedge clk) if (rst) q <= 0; else q <= q + 1;\nendmodule', { params: { W: 3 } });
    eq(m.get('q'), null); eq(m.trust.unknown.includes('q'), true);
    m.set({ clk: 0, rst: 1 }); m.tick('clk'); eq(m.get('q'), 0); m.set('rst', 0); m.tick('clk', 9); eq(m.get('q'), 1); eq(m.bits('q'), '001');
});
test('an adder of generated cells agrees with +', () => {
    const m = verilog(`module fa(input a, b, c, output s, o); wire p, g, h; xor x1(p, a, b), x2(s, p, c); and a1(g, a, b), a2(h, p, c); or o1(o, g, h); endmodule
      module add #(parameter N = 4)(input [N-1:0] a, b, output [N:0] y); wire [N:0] c; assign c[0] = 1'b0; genvar i;
      generate for (i = 0; i < N; i = i + 1) begin : bit_ fa f(.a(a[i]), .b(b[i]), .c(c[i]), .s(y[i]), .o(c[i+1])); end endgenerate assign y[N] = c[N]; endmodule`);
    for (const r of truthTable(m, ['a', 'b'], ['y'])) if (r.y !== r.a + r.b) throw new Error(JSON.stringify(r));
});
test('signs, widths, parts and unknowns', () => {
    const m = verilog(`module t(input [7:0] a, input signed [7:0] s, output [8:0] sum, output signed [15:0] wide, output [7:0] sh, output lt, output [7:0] swap, output any, output [3:0] mix, output [11:0] rep);
      assign sum = a + 8'd200, wide = s, sh = s >>> 2, lt = s < -8'sd1, swap = {a[3:0], a[7:4]}, any = |a, mix = a[0] ? 4'b1010 : 4'b1000, rep = {3{a[3:0]}}; endmodule`);
    m.set({ a: 0xa5, s: -20 });
    eq([m.get('sum'), m.get('wide'), m.get('sh'), m.get('lt'), m.get('swap'), m.get('any'), m.get('rep')], [365, -20, 251, 1, 0x5a, 1, 0x555]);
    m.set('a', "8'b0000000x"); eq(m.bits('mix'), '10x0'); eq(m.get('sum'), null); eq(m.bits('any'), 'x');
});
test('blocking and not, a memory, a test bench that prints', () => {
    const m = verilog(`module tb; reg clk = 0; reg [7:0] a = 1, b = 2, mem [0:3]; integer i; always #5 clk = ~clk;
      always @(posedge clk) begin a <= b; b <= a; end
      function [7:0] twice(input [7:0] x); twice = x << 1; endfunction
      task show; input [7:0] v; begin #1 $display("%0d at %0t", v, $time); end endtask
      initial begin for (i = 0; i < 4; i = i + 1) mem[i] = i * i; @(posedge clk); #1 $display("%0d %0d %h", a, b, twice(mem[3])); show(mem[2]); repeat (2) @(negedge clk); $finish; end endmodule`);
    m.run();
    eq(m.output, ['2 1 12', '4 at 7']); eq(m.time, 20); eq(m.get('mem[3]'), 9);
});
test('case, three states, and a wave', () => {
    const m = verilog(`module b(input [1:0] sel, input en, output [3:0] y, output bus); reg [3:0] r; always @* casez (sel) 2'b1?: r = 4'd8; 2'b01: r = 4'd2; default: r = 4'd1; endcase assign y = r; assign bus = en ? sel[0] : 1'bz; endmodule`);
    m.record(['y', 'bus']); m.set({ sel: 0, en: 0 }); eq([m.get('y'), m.bits('bus')], [1, 'z']); m.run(5); m.set({ sel: 3, en: 1 }); eq([m.get('y'), m.get('bus')], [8, 1]);
    eq(m.wave('y').slice(-1)[0], { t: 5, value: 8, bits: '1000' }); check(/\$var wire 4 ! y \[3:0\] \$end[\s\S]*#5\nb1000 !/.test(m.vcd()), 'vcd');
});
test('what is wrong with a design is said', () => {
    throws(() => verilog('module o(input en, output y); assign y = en ? ~y : 1\'b0; endmodule').set('en', 0).set('en', 1), /does not settle.*y/);
    throws(() => verilog('module o(input a, output y);\n assign y = b & a;\nendmodule'), /line 2: b is not declared/);
    throws(() => verilog('module o(input a, output y);\n always @(a) y = a;\nendmodule'), /line 2: y is a wire/);
    throws(() => verilog('module o(input a);\n fork join\nendmodule'), /line 2: "fork" is not among what is read/);
    eq(verilog('module o(output y); assign y = 1; assign y = 0; endmodule').trust.fights, ['y']);
});
done('discrete');
