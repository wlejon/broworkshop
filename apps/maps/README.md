# Maps

Geographic files on a map. Run it with `bro apps/maps`, or `bro apps/maps <files>`. Reading, measuring,
drawing and printing are the engine's `bro.geo` (`docs/geo-api.js` and the three beside it in bro).

Without a file it shows Hallemark, a country made in code: in a Worker the first time, then kept in the app's cache. It goes when a file from elsewhere is opened.

- **Files**: GeoJSON, TopoJSON, shapefiles, KML, KMZ, GPX, FlatGeobuf, WKT, WKB, CSV with a longitude and
  latitude, NMEA, GeoTIFF, GTFS timetables (`.zip`), OpenStreetMap (`.osm.pbf`, `.osm`), PMTiles, MBTiles, and networks that
  `bro.geo` saved (`.net`). Open them, or drop them on the map.
- **A map of your own** is kept with Save (Ctrl+S) as a `.map` file: its layers, how each looks and what is in view. Layers from
  files are named by where they lie beside it; what was drawn here is in it. The ▾ beside Save lists the files opened last.
- **The network**: nothing is fetched until an address is typed and "Fetch" is clicked, and then bro asks for the
  permission. Tiles from there load as the map moves, until their layer is removed. Addresses are not kept.
- **Layers**: a click on one opens its look: colour, a column to colour by with its key, size, names, opacity,
  order. "Save as…" writes it in another format.
- **Look**: click something for its properties; the arrows go to what lies beneath.
- **Find** (Ctrl+F) takes a name, two numbers (latitude first), or what one wants to know or see: “Asholm to Sandness”, “walk from … to …”, “train from … to … at 9 am”,
  “A to B via C”, “how far can I get from Asholm in 40 minutes?”, “the longest river”, “how many people live in Asholm?”, “nearest lake”, “which towns are in Marchland?”,
  “hide the roads”, “make the rivers red”, “put a pin at Asholm called Home”. “There” is the place found last. The reply says what was taken for granted, or why it cannot be.
- **Place** (P): a click puts a place of your own on the map, with a name and a note. A click on one takes it up again, to rename, drag or remove
  it. They are one layer, *My places*.
- **Measure** (M): distances, and the area from three places on. Enter ends it, Backspace takes a place back, Keep makes a layer of it.
- **Route** (R): click from and to, or type their names, and drag the marks. A place away from the roads is walked to from the
  nearest, dotted. The numbers show how far one comes from A in so many minutes. Keep makes a layer of the way. It works on any layer of lines that share a vertex where they meet; OpenStreetMap files go by car, bike or foot.
- **Journey** (J), over [lib/journey](../../lib/journey/README.md). Each answer has "What this assumes" under it.
  - *Timetable*: click from and to for the journeys of an hour; a click on one shows it. The numbers show how far one comes from A.
    It goes by the GTFS zip that was opened last, or by Hallemark's made-up trains, buses and trams. Lines are drawn straight from stop to stop.
  - *Stops*: click the start and the stops; they are put in the best order, with the hours each is open. With several vans they are shared out.
  - *Walk*: the way over the roads (no motorways) with its heights, and the time by slope. It needs a raster of heights.
- **3D** (T): a flight over the land, by [lib/terrain3d](../../lib/terrain3d/README.md): forest, water, roads and buildings where the map has them,
  names over their places, and the sun of the day and hour that are set. It needs a raster of heights. Hours are by the sun there.
  - Drag to look, W A S D to fly, Space and C for up and down, Shift is faster, and the wheel goes to what is under the pointer.
  - *Ground*: as it grows, the map, or its pictures (aerial images from tiles or a GeoTIFF).
  - Click the ground for its height, and for what is seen from there. The next clicks then say whether that place is seen, or what hides it.
  - *Fly* goes along the way that Route or Journey found, else around the place that was clicked. *Film…* writes the same flight as a video,
    *Picture…* what is seen now, as a sheet (PDF) or an image.
  - Hallemark's houses are made for wherever one looks; they are on the map too, from near by.
- **Print** (Ctrl+P): the middle of the view at a true scale, on paper from A5 to A2, with the route or journey that is shown and a key of what is coloured by a column, as PDF, SVG or PNG. Tiles are not printed.

| File | What |
|------|------|
| `main.js` | the app |
| `files.js` | what is in a file, as layers |
| `styles.js` | how each kind of thing looks on the map, in 3D and in print |
| `layers.js` | the list, and the look beside each layer |
| `mapfile.js` | a map as a `.map` file |
| `tools.js` | look, measure |
| `pins.js` | the Place tool |
| `route.js` | the Route tool |
| `wishes.js` | what is said in the Find box beyond a name |
| `places.js` | a place typed by name, or called by the town near it, and its way to the road |
| `journey.js` | the Journey tool |
| `fly.js`, `ground.js` | the flight in 3D, and the map's layers as its landscape |
| `print.js` | the sheet |
| `films/evening.js` | forty seconds over Hallemark at evening, made by a line at its top; `--sheet` for one picture of its frames only |
| `country/` | Hallemark: land worn down by its rivers (`land.js`), rivers, towns and shires (`country.js`), roads and rail (`roads.js`), its houses (`buildings.js`), its timetable as GTFS (`timetable.js`), names; made away from the page and kept (`worker.js`, `kept.js`) |

Tests: `bash scripts/validate.sh --tests apps/maps`.
