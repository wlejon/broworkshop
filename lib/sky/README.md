# sky: what is in the sky, when, and how it moves

Sun, Moon, planets, stars and satellites for any place and time, without a network: where they
stand, when they rise, meet and eclipse each other, said in sentences and drawn for print.

```js
import { tonight, when, skyChart, toSVG } from '/lib/sky/index.js';
const oslo = { name: 'Oslo', lat: 59.91, lon: 10.75, zone: 'Europe/Oslo' };
tonight(oslo, '2027-02-10').text;                             // what to look at, when and where, the best first
String(when('when is Venus highest this winter', { place: oslo }));
String(when('next total eclipse of the sun seen from Luxor'));
toSVG(skyChart(oslo, '2027-02-10T20:00Z'));                   // 190 mm wide
```

A moment is a `Date`, milliseconds or an ISO text; results are milliseconds. A place is `{ lat, lon }`, north
and east in degrees, with `zone` (a name or hours; by the longitude when left out), `name` and `height` (m). Angles are degrees.
A body is a name (`'moon'`, `'mars'`, `'Vega'`, `'α Lyr'`) or `{ ra, dec }` for 2000. What makes no sense throws with the reason.

## In words

`tonight(place, day)` gives `{ text, items, sunset, sunrise, darkFrom, darkTo, moon }` for the night that begins on that day. An item has a `kind`
(moon, planet, meeting, eclipse, meteors, stars, milky way), a `sentence`, its times and a `score`;
beside them `alt` and `az` when it is best (moon, planet, meeting), `lit` (moon), `constellation` and, near it, `opposition` (planet), `separation` (meeting), `rate` (meteors). It is for the naked eye, knows no weather
and no mountains, and its numbers of meteors are rough. `nextNight(place, kind)` looks for the next night with such an item.

`when(question, { place, now })` answers by patterns of words, not by understanding: phases, supermoon, eclipses (of a kind, seen from a town or from `here`), rising and
setting, darkness, when something is highest, solstices, oppositions, elongations, meetings, transits, meteor showers; with "tomorrow", a date, a month, a season or a year.
It gives `{ t, sentence, ... }`, `t` null when it does not happen. Other questions throw with a list of those it knows. Some 60 towns are known by name.

## Where and when

| Call | Gives |
|------|-------|
| `instant(t)` | the moment as UT1 and TT, with delta T; `leapSeconds`, `julianDay`, `meanSidereal` |
| `observe(body, place, t)` | right ascension, declination, distance, azimuth, altitude without air (`alt`) and with it (`seen`), hour angle; `apparent(body, t)` from the Earth's centre |
| `look(body, t)` | magnitude, lit share, elongation (west below 0), size, bright limb, Saturn's rings; `galilean(t)` Jupiter's four moons |
| `galactic`, `eqToEcl`, `horizontal`, `toJ2000`... | from one frame to another |
| `dayAt(place, day)` | sunrise, noon, sunset, three twilights, moonrise and moonset; `risings` for any body |
| `seasons`, `moonPhases`, `moonDistances`, `moonNodes`, `equationOfTime` | the year and the month |
| `meetings`, `alignments`, `configurations`, `transits` | bodies near each other, oppositions, elongations, Venus and Mercury before the sun |
| `solarEclipses`, `solarAt`, `centralLine`, `obscurationMap` | eclipses of the sun: all between two moments, what a place sees, the path, how much is covered where |
| `lunarEclipses`, `lunarAt` | those of the Moon |
| `almanac(place, from, to)`, `calendarText(events, place)` | what a place can see in that time: phases, seasons, eclipses, oppositions, elongations, close meetings, meteors; and as the text of an .ics file |
| `wayAmong(body, from, to)` | a planet's or a comet's way among the stars |
| `findComet`, `readComet`, `cometAt` | Halley, Hale-Bopp, NEOWISE, Tsuchinshan-ATLAS, or any from a line of the Minor Planet Center's elements: place, distance, light (a guess), tail. Good for some months about the perihelion |

## Orbits

km, seconds and km/s; dates as above.

| Call | Gives |
|------|-------|
| `propagate`, `elementsOf`, `statesOf` | an orbit of any eccentricity in time, and between elements and vectors |
| `lambert`, `hohmann`, `biElliptic`, `burnToEscape`, `planeChange` | the way between two places in a given time (one round at most), and burns |
| `launchWindows`, `transferMap`, `tour`, `flyby` | journeys between planets by patched conics, planets as points on mean orbits: for a first layout |
| `nbody`, `solarSystem` | bodies that pull on each other, by a symplectic step of the fourth order |
| `satellite`, `readTle`, `satelliteAt`, `passes`, `groundTrack`, `sunSynchronous` | satellites with the even drift by the Earth's bulge |

The satellites' model is not SGP4: it leaves out the small swings within a round, some km, and air only as the elements state it. Use fresh elements for passes.

## Drawings

Each is `{ width, height, unit, shapes }` in mm or px, for `toSVG(d)`, `toCanvas(d, scale)` or `paint(ctx, d)`. Names keep clear of each other; those without room are in `dropped`,
and `faultsOf(d)` lists texts that overlap or run over the edge.

`skyChart` (the whole sky, `theme` `'print'` or `'night'`), `horizonView` (the view one way, by default at `'dusk'` or `'dawn'` towards the glow), `orrery` (the planets from above),
`analemmaChart`, `eclipseMap` (a globe, or `flat`), `moonPicture`.

`sundial(place, { kind, facing, tilt, width, height })` is computed for a table, a wall that looks any way, or a leaning plate, in the clock's standard time or the sun's.
`describe()` says how to set it up, `shadow(t)` where the shadow falls. `sundialPlan` prints it in true size with the shadow piece and the minutes to add,
`sundialOutlines` gives layers to cut and engrave, `sundialSolid` a `bro.cad` solid to print.

## How exact it is

The data were written down from memory, without a source at hand: the terms of VSOP87 and of the Moon's theory (as in Meeus' *Astronomical Algorithms*),
JPL's mean orbits, delta T, the bright stars and some fainter ones (`FAINT`, for pictures that go near; far from all there are), the constellations' lines and their borders along the ecliptic, the Milky Way, the coasts, the towns, the comets and the meteor showers. A wrong digit in one star would not be noticed by every
test. The tests hold them against each other and against dated events, which are from memory too.

- Sun and planets to Saturn: shortened series. Between 1800 and 2050 they and JPL's mean orbits differ by up to 20″ to 41″ from Mercury to Mars, 413″ for Jupiter and 728″ for Saturn. For the last two that
  is mostly the mean orbits' coarseness: ten dated oppositions come out within 3 minutes.
- Uranus, Neptune and Pluto: mean orbits only, some arcminutes, for 1800 to 2050.
- Moon: about 10″. This moves an eclipse by up to about 20 s and its path by up to about 10 km. The Moon's edge is taken as round.
- Rising and setting: to about a minute at middle latitudes; air can do more than that near the horizon.
- Past and future: delta T is a model outside of the years it was measured in. Civil time after 2028 has no leap seconds.
- Coasts are coarse, for finding one's way on an eclipse map; give `land` for better ones.

**Never look at the Sun without eclipse glasses, but in the total part of a total eclipse.** Do not use these numbers alone to choose a place near the edge of a path.

## Examples and tests

`examples/night.js` a night with its chart, `dials.js` a sundial for a table and one for a wall, `voyage.js` windows for Mars and Voyager 2's way. All of them, with drawings into `tests/out/sky`:

```
../bro/build/Release/bro-headless.exe --grant declared,files lib-tests lib/sky/examples/make.js
```

Tests: `bash scripts/validate.sh --tests lib/sky`.
