# A pendulum beyond small angles

Galileo thought that a pendulum takes the same time for every swing, wide or narrow. It nearly does, and the formula from school says so too: there is no angle in $2\pi\sqrt{l/g}$. Pull it further aside and the formula begins to lie. How much?

```slider {}
angle = 60 from 5 to 175 step 5 unit ° -- Pulled aside by
l = 1 from 0.2 to 3 step 0.1 unit m -- Length
```

At {=angle}° one swing takes **{=T} s**, which is {=(100 * (ratio - 1)).toFixed(1)} % longer than the {=T_0} s of the formula.

```math {}
g := 9.81
T_0 := 2 pi sqrt(l/g)
omega_0 := sqrt(g/l)
```

## Where the formula comes from

Gravity pulls the weight back along its arc with $-\omega^2 \sin\theta$. For small angles $\sin\theta$ is nearly $\theta$, and then the equation can be solved. Its solution is a cosine, whose period does not depend on where it started:

```math {}
assume w > 0
series(sin(theta), theta, 0, 6)
dsolve(theta'' + w^2 theta = 0, theta(t), theta(0) = a, theta'(0) = 0)
```

## The whole of it

Without that shortcut, energy gives the speed at each angle, and the time is the sum over the arc. Written with $k = \sin(a/2)$, where $a$ is how far it was pulled aside, the period is

$$
T = T_0 \cdot \frac{2}{\pi} \int_0^{\pi/2} \frac{d\phi}{\sqrt{1 - k^2 \sin^2\phi}}
$$

No formula of roots and sines gives this integral, but under the root $k$ is small. Taken as a series in $k$, it can be done term by term:

```math {}
series(1/sqrt(1 - k^2 s^2), k, 0, 6)
c(k) := 2/pi * integrate(1 + k^2 sin(phi)^2/2 + 3 k^4 sin(phi)^4/8, phi, 0, pi/2)
series(c(sin(a/2)), a, 0, 6)
```

So the first correction is $a^2/16$, with $a$ in radians: at 23° a pendulum is late by one part in a hundred.

There is also a way to the exact number that takes a few lines. Gauss found that the integral is one over the *arithmetic-geometric mean* of 1 and $\cos(a/2)$: take the mean of both kinds of the two numbers, again and again, until they meet.

```js {}
function longer(rad) {
    let one = 1, two = Math.cos(rad / 2);
    while (one - two > 1e-15) [one, two] = [(one + two) / 2, Math.sqrt(one * two)];
    return 1 / one;
}
const ratio = longer(angle * Math.PI / 180), T = T_0 * ratio;
```

```js {.folded}
const wide = [];
for (let d = 0; d <= 170; d += 2) {
    const rad = d * Math.PI / 180;
    wide.push({ d, times: longer(rad), how: 'exact' }, { d, times: c(Math.sin(rad / 2)), how: 'three terms' });
}
figure(wide, {
    title: 'The series holds to about 90°, then falls behind',
    marks: [marks.line({ x: 'd', y: 'times', color: 'how' }), marks.rule({ x: angle, label: `${angle}°` })],
    x: { label: 'Pulled aside (degrees)' }, y: { label: 'Period, as a multiple of the formula' }, height: 320,
})
```

## Watching it

The black pendulum obeys the whole equation, solved in small steps. The grey one follows the cosine of the formula. They start together.

```js {}
const once = swing(T);   // one whole swing
function swing(until, n = 800) {
    const way = [], h = until / n, pull = (q) => -(omega_0 ** 2) * Math.sin(q);
    let q = angle * Math.PI / 180, v = 0;
    for (let i = 0; i <= n; i++) {
        way.push(q);
        // Runge and Kutta's step of the fourth order.
        const v2 = v + h / 2 * pull(q), v3 = v + h / 2 * pull(q + h / 2 * v), v4 = v + h * pull(q + h / 2 * v2);
        const dq = h / 6 * (v + 2 * v2 + 2 * v3 + v4), dv = h / 6 * (pull(q) + 2 * pull(q + h / 2 * v) + 2 * pull(q + h / 2 * v2) + pull(q + h * v3));
        q += dq; v += dv;
    }
    return way;
}
```

```js {.folded}
canvas(672, 300, (g, w, h, time) => {
    const long = 125, x0 = w / 2, y0 = h / 2, rad = angle * Math.PI / 180;
    const draw = (q, ink, r) => {
        const x = x0 + long * Math.sin(q), y = y0 + long * Math.cos(q);
        g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 2;
        g.beginPath(); g.moveTo(x0, y0); g.lineTo(x, y); g.stroke();
        g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); g.fill();
    };
    draw(rad * Math.cos(omega_0 * time), '#c4c7cc', 9);
    draw(once[Math.floor((time / T % 1) * (once.length - 1))], '#1d1d1f', 11);
}, { animate: true })
```

```js {.folded}
const turns = Array.from(swing(3 * T, 600), (q, i) => ({ s: i * 3 * T / 600, q: q * 180 / Math.PI, how: 'whole equation' }));
for (let i = 0; i <= 600; i++) { const s = i * 3 * T / 600; turns.push({ s, q: angle * Math.cos(omega_0 * s), how: 'formula' }); }
figure(turns, {
    title: 'Three swings: the pendulum falls behind its formula',
    x: { value: 's', label: 'Seconds' }, y: { value: 'q', label: 'Angle (degrees)' }, color: 'how', mark: 'line', height: 300,
})
```

## Hearing it

The same motion, 440 times faster, is a note. Pull the pendulum further and the note falls, because each swing takes longer. Near 180° it also turns nasal: the weight hangs almost still at the top, so the wave has flat ends, and those are overtones.

```js {}
sound((s) => 0.3 * once[Math.floor((s * 440 / T % 1) * (once.length - 1))] / once[0], { seconds: 1.5, fade: 0.05 })
```
