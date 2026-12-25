# Three centres of a triangle

A triangle has more than one middle. $G$ is where it would balance on a needle. $O$ is as far from one corner as from the others. In $H$ the three heights meet. Drag the blue corners: the three points move about, but never off one line.

```geometry {}
A = point(0, 0)
B = point(7, 0)
C = point(2, 5)
t = polygon(A, B, C)
G = centroid(A, B, C)
O = circumcenter(A, B, C)
H = orthocenter(A, B, C)
e = line(O, H)
show far = |G H|
show near = |G O|
claim collinear(G, O, H)
claim |G H| = 2 |G O|
claim |O A| = |H A|
```

From $G$ to $H$ it is {=far.toFixed(2)}, from $G$ to $O$ it is {=near.toFixed(2)}: always twice as far. That a hundred triangles obey does not show that all do, so the first two claims are proved with coordinates. The third is false, and one triangle is enough to say so.

## Why twice

Put the origin at $O$. The corners are then three arrows of one length, and $H$ is their sum: $H - A = B + C$ is at right angles to $B - C$, since

```math {}
(b + c) (b - c) = b^2 - c^2
```

is $0$ for arrows of one length, and the same goes for the other corners. $G$ is a third of the same sum. So $G$ lies on the way from $O$ to $H$, one third along.

## A circle through nine points

The middles of the sides, the feet of the heights, and the points half way from $H$ to the corners:

```geometry {.folded}
A = point(0, 0)
B = point(7, 0)
C = point(2, 5)
t = polygon(A, B, C)
D = midpoint(B, C)
E = midpoint(C, A)
F = midpoint(A, B)
P = foot(A, line(B, C))
Q = foot(B, line(C, A))
R = foot(C, line(A, B))
H = orthocenter(A, B, C)
X = midpoint(H, A)
Y = midpoint(H, B)
Z = midpoint(H, C)
k = circle(D, E, F)
c = circle(A, B, C)
claim concyclic(D, E, F, P, Q, R, X, Y, Z)
claim radius(c) = 2 radius(k)
```

## A path

$P$ runs along a circle, and the sheet is folded so that $P$ comes to lie on $F$. Where the crease meets the line from $O$ to $P$ is a point $X$. Its path is an ellipse, with $O$ and $F$ as its two foci:

```slider {}
turn = 50 from 0 to 360 step 1 unit ° -- P stands at
```

```geometry {.folded}
O = point(0, 0)
R = point(4, 0)
k = circle(O, R)
F = point(2, 0.5)
P = on(k, turn)
m = mediator(F, P)
r = segment(O, P)
X = meet(m, line(O, P))
f = segment(F, X)
p = locus(X, P)
show |O X| + |X F|
claim |X F| = |X P|
hide R
```

$X$ is on the crease, so it is as far from $F$ as from $P$. The way from $O$ to $X$ and on to $F$ is then as long as the radius, wherever $P$ stands, and that is what an ellipse is.
