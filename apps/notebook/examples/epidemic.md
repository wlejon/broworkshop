# Fitting an epidemic curve

In January 1978 influenza went through a boarding school in the north of England. Of 763 boys, 512 fell ill within two weeks. The school's doctors counted every day how many were in bed, and wrote it up for the *British Medical Journal* (4 March 1978). Hardly any outbreak is recorded so cleanly: a closed place, one beginning, everybody seen.

```data {#flu}
day,in_bed
1,3
2,8
3,26
4,76
5,225
6,298
7,258
8,233
9,189
10,128
11,68
12,29
13,14
14,4
```

## The model

Kermack and McKendrick's model of 1927 sorts people into three groups: those who can still catch it ($S$), the ill who pass it on ($I$), and those who are over it ($R$). Each ill boy infects $\beta S / N$ others in a day, and recovers at the rate $\gamma$:

$$
\frac{dS}{dt} = -\beta \frac{S I}{N}, \qquad \frac{dI}{dt} = \beta \frac{S I}{N} - \gamma I
$$

At first nearly everybody can catch it, $S \approx N$, and the number of the ill, here $y$, follows a simpler equation:

```math {}
dsolve(y' = (beta - gamma) y, y(t), y(0) = c)
```

That is exponential growth, as long as $\beta > \gamma$. The figure they are judged by is $R_0 = \beta/\gamma$: how many others one ill person infects among people who can all catch it.

In the first days it can be read from the counts themselves. Each day has about three times as many ill as the day before:

```data {#growth}
from flu
window before = lag(in_bed) order day
derive factor = in_bed / before
filter day > 1
take 4
```

## Try it by hand

```slider {}
spread = 1.4 from 0.5 to 3 step 0.01 unit /day -- Infected a day by one ill boy (β)
lasts = 2.8 from 1 to 6 step 0.05 unit days -- A boy is ill for (1/γ)
```

```js {}
const N_boys = 763;
/** The ill on days 1 to 14. */
function outbreak(beta_, gamma_, steps = 40) {
    let s = N_boys - 3, i = 3;
    const out = [i], h = 1 / steps, ds = (s, i) => -beta_ * s * i / N_boys, di = (s, i) => beta_ * s * i / N_boys - gamma_ * i;
    for (let k = 1; k <= 13 * steps; k++) {
        const s1 = ds(s, i), i1 = di(s, i), s2 = ds(s + h / 2 * s1, i + h / 2 * i1), i2 = di(s + h / 2 * s1, i + h / 2 * i1);
        const s3 = ds(s + h / 2 * s2, i + h / 2 * i2), i3 = di(s + h / 2 * s2, i + h / 2 * i2), s4 = ds(s + h * s3, i + h * i3), i4 = di(s + h * s3, i + h * i3);
        s += h / 6 * (s1 + 2 * s2 + 2 * s3 + s4); i += h / 6 * (i1 + 2 * i2 + 2 * i3 + i4);
        if (k % steps === 0) out.push(i);
    }
    return out;
}
const seen = [...flu.columnArray('in_bed')];
const misses = (curve) => curve.map((v, i) => v - seen[i]), off = (curve) => Math.sqrt(misses(curve).reduce((a, m) => a + m * m, 0) / 14);
```

Your curve misses the counts by {=off(outbreak(spread, 1 / lasts)).toFixed(1)} boys a day. The best one misses them by {=off(outbreak(best.beta, best.gamma)).toFixed(1)}.

```js {.folded}
const curves = [['by hand', outbreak(spread, 1 / lasts)], ['fitted', outbreak(best.beta, best.gamma)]].flatMap(([how, c]) => c.map((boys, i) => ({ day: i + 1, boys, how })));
figure(curves, {
    title: 'Boys in bed, and what the model makes of it',
    marks: [marks.line({ x: 'day', y: 'boys', color: 'how', curve: 'smooth' }), marks.dot(seen.map((n, i) => ({ day: i + 1, n })), { x: 'day', y: 'n', color: '#1d1d1f', r: 3.5 })],
    x: { label: 'Day' }, y: { label: 'Boys in bed' }, height: 360,
})
```

## Letting it find the best

Least squares, by the method of Gauss and Newton: see how the curve moves when each of the two numbers is changed a little, take the change that would mend the misses if everything were straight, and repeat.

```js {}
const best = (() => {
    let p = [1.5, 0.4], v = 0, w = 0;
    for (let round = 0; round < 40; round++) {
        const at = outbreak(...p), m = misses(at), e = 1e-5, d1 = outbreak(p[0] + e, p[1]).map((x, i) => (x - at[i]) / e), d2 = outbreak(p[0], p[1] + e).map((x, i) => (x - at[i]) / e);
        const dot = (a, b) => a.reduce((sum, x, i) => sum + x * b[i], 0), a11 = dot(d1, d1), a12 = dot(d1, d2), a22 = dot(d2, d2), b1 = -dot(d1, m), b2 = -dot(d2, m), det = a11 * a22 - a12 * a12;
        const step = [(b1 * a22 - b2 * a12) / det, (b2 * a11 - b1 * a12) / det], s2 = dot(m, m) / 12;
        [v, w] = [Math.sqrt(s2 * a22 / det), Math.sqrt(s2 * a11 / det)];
        // Half a step, or less, where a whole one makes it worse.
        let k = 1;
        while (k > 1e-3 && !(off(outbreak(Math.max(0.05, p[0] + k * step[0]), Math.max(0.05, p[1] + k * step[1]))) <= off(at) + 1e-9)) k /= 2;
        p = [Math.max(0.05, p[0] + k * step[0]), Math.max(0.05, p[1] + k * step[1])];
        if (Math.hypot(...step) < 1e-9) break;
    }
    return { beta: p[0], gamma: p[1], betaError: v, gammaError: w };
})();
const R_0 = best.beta / best.gamma;
```

| | fitted | error |
|---|---:|---:|
| $\beta$, infected a day | {=best.beta.toFixed(3)} | {=best.betaError.toFixed(3)} |
| $\gamma$, recovering a day | {=best.gamma.toFixed(3)} | {=best.gammaError.toFixed(3)} |
| ill for, days | {=(1 / best.gamma).toFixed(2)} | |
| $R_0$ | **{=R_0.toFixed(2)}** | |

The errors are what the scatter round the curve would give if each day's miss were independent of the next. With a model this simple they hardly are: a curve of the wrong shape misses several days in a row on the same side, and then the errors come out too small. And its shape cannot be quite right. Boys were sent to bed after they had begun to infect others, and stayed there after they had stopped.

## How it ends

An outbreak stops growing when the ill no longer replace themselves:

```math {}
steps solve(beta x/N - gamma = 0, x)
```

So it peaks when $N/R_0$ can still catch it, here {=Math.round(N_boys / R_0)} boys. It does not stop there: the ill go on infecting on the way down. The share $z$ that is ill sooner or later satisfies an equation that has no solution in roots, but one that can be fenced in:

```math {}
nsolve(1 - z = e^(-R_0 z), z, 0.1, 1)
```

The model says that nearly everybody fell ill. In fact 512 of 763 did, or {=(100 * 512 / 763).toFixed(0)} %. The curve fits well and still gets this wrong: a good fit is not a true model.
