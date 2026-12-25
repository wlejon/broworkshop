# Sky

The sky over a place and a time, as one sees it who looks up. All of it is reckoned by `lib/sky`, without a network. Run it with
`bro apps/sky`.

**The sky.** Drag to turn, the wheel goes nearer: fainter stars come out and are named (those of the figures, down to magnitude 5 or so; it is no full catalogue), planets become discs, Jupiter with its moons
and Saturn with its rings. The light of the day, dusk on the side of the Sun, moonlight and the Milky Way are painted by how high the
Sun and the Moon stand. A click tells what something is, when it rises and sets, and can go near it or follow it. The Sun and the
Moon are drawn larger than they are until one is near; at an eclipse the way between them is made larger as well. The hills are the
same everywhere. Keys: arrows, `+`, `-`, space to let time run, `n` for now, `r` for red light, Escape.

**Time** stands under the sky: the day, the hour, and how fast it runs, from as it is to day by day at the same hour, also backwards.

The place is chosen at the top, or given by its latitude and longitude with *Another place…*. *View* shows or hides the figures of the
constellations, the names, the Milky Way and the path of the Sun. *Back* (↶) returns to where one looked before.

**In words**, in the box at the top, which shows suggestions when it has the focus: `What can I see tonight?`, `When is the next eclipse in Madrid?`, `My birthday is 3 May`, `Where does the
sun set on my birthday?`, `Show Saturn`, `look south`, `go to Tromsø on 21 June at 23:30`, `go to 61.2, 10.4`, `faster`, `an hour a
second`, `stop`, `back`. An answer turns the sky to its place and moment and stands over it until it is closed. These are fixed forms (`words.js`), and
what fits none goes to `when` of `lib/sky`, which says what it can be asked. A place given by numbers has the clocks of
the nearest town known, or others that are chosen in its dialog; over 1000 km from any, whole hours by its longitude. Places named there stay in the list. They, the last place and the birthday are kept in the app's local storage.

**At the right.** *Tonight*: what is worth looking at, the best first, each a row (`night.js`) with the time it is best and a bar for when it
can be seen between sunset and sunrise; a press goes there, pointing at it tells the whole. *Year*: phases, seasons, eclipses, planets, close
meetings and meteors as seen from there, all or of one kind, saved as .ics. *Paths*: a planet's or a comet's way among the
stars over months, with a mark at each month's first day, and when it goes backwards; other comets by their line of the Minor Planet Center's
elements. How bright a comet gets is a guess. *Sundial*: for a table, a wall or a leaning face of any size, saved in true size to print
(.pdf, on A4 when it fits, .svg, .png), to cut and engrave (.dxf) or as a solid (.3mf, .stl, .step); measure where a wall faces, a degree off is up to four minutes.

*Red light* leaves only red, for eyes that are used to the dark. *Save picture* writes what is seen (.png) or the whole sky as a
chart to print (.svg).

An agent drives it through `sky`:

```js
await sky.say('When is the next eclipse in Madrid?');    // { text, answer, visit, map }; throws what is not understood
sky.ask('sunset on 21 June');                            // the sentence alone, the view left as it is
sky.goTo({ place: 'Madrid', t: '2026-08-12T18:30Z' });   // or { lat, lon, zone, name }
sky.look('Saturn', { fov: 0.04 });  sky.look({ az: 180, alt: 30, fov: 90 });
sky.visible({ width: 800, height: 500 });                // [{ kind, name, x, y, magnitude }], the brightest first
sky.view('sky.png', { width: 1600, height: 900 });  sky.view('chart.svg');
sky.way('mars', '2026-11-01', '2027-06-01');  sky.comet(line);  sky.tonight().items;
sky.dial({ kind: 'wall', facing: 195, width: 300, height: 300 }, 'dial.svg');
await sky.calendar(2027, 'sky-2027.ics');
sky.play(3600);  sky.stop();  sky.red(true);  sky.show({ ecliptic: true });  sky.back();  sky.describe();  sky.state;
```

`desk.js` keeps where, when and which way; `dome.js` paints it. `bash scripts/validate.sh apps/sky` runs the tests.
