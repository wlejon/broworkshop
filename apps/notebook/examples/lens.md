# How a lens forms an image

A lens bends every ray that comes from one point of a thing so that they all meet again in one point behind it. Put a screen there and the picture is sharp. Move the thing and watch where they meet.

```slider {}
away = 30 from 4 to 60 step 0.5 unit cm -- The thing stands away by
focal = 12 from 5 to 20 step 0.5 unit cm -- Focal length
```

{=away === focal ? 'At the focal length the rays leave side by side and meet nowhere.' : image > 0 ? `The image is ${image.toFixed(1)} cm behind the lens, upside down, ${Math.abs(size).toFixed(2)} times as large.` : `Closer than the focal length the rays never meet. Traced back they seem to come from ${(-image).toFixed(1)} cm in front of the lens, where the eye sees the thing upright and ${size.toFixed(2)} times as large: a magnifying glass.`}

```js {.folded}
const image = away === focal ? Infinity : focal * away / (away - focal), size = -image / away;
canvas(672, 300, (g, w, h) => {
    const k = 5.2, x0 = w / 2, y0 = h / 2, tall = 7, X = (x) => x0 + k * x, Y = (y) => y0 - k * y;
    const line = (x1, y1, x2, y2, ink, dash = []) => { g.strokeStyle = ink; g.setLineDash(dash); g.beginPath(); g.moveTo(X(x1), Y(y1)); g.lineTo(X(x2), Y(y2)); g.stroke(); g.setLineDash([]); };
    const arrow = (x, y, ink, dash) => { g.lineWidth = 3; line(x, 0, x, y, ink, dash); const s = Math.sign(y); g.fillStyle = ink; g.beginPath(); g.moveTo(X(x), Y(y) - 7 * s); g.lineTo(X(x) - 5, Y(y) + 3 * s); g.lineTo(X(x) + 5, Y(y) + 3 * s); g.fill(); };
    g.lineWidth = 1; line(-65, 0, 65, 0, '#c4c7cc');
    // The lens, and its two focal points.
    g.fillStyle = 'rgba(10, 102, 194, 0.14)'; g.strokeStyle = '#0a66c2'; g.beginPath(); g.ellipse(x0, y0, 9, 125, 0, 0, 2 * Math.PI); g.fill(); g.stroke();
    g.font = '12px "Segoe UI", system-ui, sans-serif'; g.textAlign = 'center';
    for (const f of [-focal, focal]) { g.fillStyle = '#6e6e73'; g.beginPath(); g.arc(X(f), y0, 3, 0, 2 * Math.PI); g.fill(); g.fillText('F', X(f), y0 + 18); }
    // Three rays whose way is known: level, through the middle, and through the near focus.
    g.lineWidth = 1.5;
    const near = away === focal ? null : -tall * focal / (away - focal);
    for (const [at, ink] of [[tall, '#b3261e'], [0, '#11734b'], [near, '#8a6100']]) {
        if (at === null || Math.abs(at) > 24) continue;
        const fall = at / focal + tall / away - at / away;   // how much it goes down in each cm after the lens
        line(-away, tall, 0, at, ink);
        line(0, at, 65, at - 65 * fall, ink);
        if (image < 0) line(0, at, Math.max(image, -65), at - Math.max(image, -65) * fall, ink, [4, 4]);
    }
    arrow(-away, tall, '#1d1d1f');
    if (Number.isFinite(image) && Math.abs(image) < 65) arrow(image, tall * size, image > 0 ? '#1d1d1f' : '#8e8e93', image > 0 ? [] : [4, 3]);
})
```

## The one equation

Similar triangles in the drawing give the lens equation. With $s$ for the thing's distance, $b$ for the image's and $f$ for the focal length:

```math {}
steps solve(\frac{1}{s} + \frac{1}{b} = \frac{1}{f}, b)
```

A thing far away has its image at the focal length, which is what the name means. At twice the focal length the image stands at the same distance on the other side:

```math {}
B(s) := f s/(s - f)
\lim_{s \to \infty} B(s)
B(2 f)
steps diff(B(s), s)
```

The slope is always below zero: when the thing comes nearer, the image moves away. That is why a camera moves its lens *out* to focus on a flower. The figure is for a lens of {=focal} cm.

```js {.folded}
const places = [];
for (let s = 4; s <= 100; s += 0.25) { const at = focal * s / (s - focal); if (Math.abs(s - focal) > 0.3 && Math.abs(at) < 80) places.push({ s, at, side: at > 0 ? 'on a screen' : 'seen through the lens' }); }
figure(places, {
    title: 'The nearer the thing, the further its image',
    marks: [marks.line({ x: 's', y: 'at', color: 'side' }), marks.rule({ y: focal, label: 'focal length' }), ...(Math.abs(image) < 80 ? [marks.dot([{ s: away, at: image }], { x: 's', y: 'at', r: 5 })] : [])],
    x: { label: 'Distance of the thing (cm)' }, y: { label: 'Distance of the image (cm)' }, height: 320,
})
```

## What the equation leaves out

It holds for rays close to the middle. At a real surface light follows Snell's law, $\sin\alpha = n \sin\beta$. A ray that leaves glass at the angle $a$ goes on at $\arcsin(n \sin a)$:

```math {}
assume n > 0
series(asin(n sin(a)), a, 0, 5)
```

The lens equation is the first term alone. The second grows with the cube of the angle, so rays at the edge of a round lens are bent too much and cross too early. That blur is *spherical aberration*. Here rays are followed through a real lens of glass with two round faces:

```js {}
const glass = 1.5;
function crossing(height) {
    const round = 2 * (glass - 1) * focal, half = round / 8, middle = round - half;   // radius, half the thickness, centre of the first face
    let x = middle - Math.sqrt(round ** 2 - height ** 2), y = height;
    // Into the glass: from the normal, sin(in) = height / radius.
    const turn = Math.asin(height / round) - Math.asin(height / round / glass);
    let [u, v] = [Math.cos(turn), -Math.sin(turn)];
    // On to the second face, whose centre is on the other side.
    const px = x + middle, along = px * u + y * v, far = -along + Math.sqrt(along ** 2 - px ** 2 - y ** 2 + round ** 2);
    x += far * u; y += far * v;
    const nx = (x + middle) / round, ny = y / round, inside = u * nx + v * ny, out = 1 - glass ** 2 * (1 - inside ** 2);
    if (out < 0) return NaN;   // it does not get out
    const more = Math.sqrt(out) - glass * inside;
    [u, v] = [glass * u + more * nx, glass * v + more * ny];
    return x - y * u / v;
}
```

Close to the middle the rays cross {=crossing(0.01).toFixed(2)} cm behind the lens, a little off the {=focal} cm of the equation, because a real lens has a thickness. At a height of {=(0.4 * focal).toFixed(1)} cm they cross after {=crossing(0.4 * focal).toFixed(2)} cm.

```js {.folded}
const heights = Array.from({ length: 60 }, (_, i) => (0.005 + 0.415 * i / 59) * focal);
figure(heights.map((y) => ({ y, at: crossing(y) })).filter((r) => Number.isFinite(r.at)), {
    title: 'Rays at the edge cross too early', mark: 'line',
    x: { value: 'y', label: 'Height at which the ray comes in (cm)' }, y: { value: 'at', label: 'Crosses the axis behind the lens (cm)' }, height: 300,
})
```

Stopping down a camera covers the edge of its lens. That is one reason why the picture gets sharper.
