// apps/figures/examples.js — the gallery: each example is the code the reader
// sees and can change. It runs with `figure`, `transform`, every mark and
// `data` (data.js) in scope, and returns the figure.

export const GROUPS = [
    ['Comparing', [
        ['scatter', 'Scatter with fits', `return figure(data.birds, {
  x: { value: 'mass', label: 'Body mass (g)' },
  y: { value: 'wing', label: 'Wing length (mm)' },
  color: { value: 'kind', label: 'Kind' },
  symbol: 'kind',
  marks: [dot(), regression()],
  title: 'Heavier birds have longer wings',
});`],
        ['bars', 'Sorted bars', `return figure(data.crops, {
  x: { value: 'yield', label: 'Yield (t per ha)' },
  y: { value: 'crop', label: '', order: 'value' },
  marks: [bar({ labels: true })],
  title: 'Root crops weigh the most',
});`],
        ['dodge', 'Grouped bars', `const t = transform.group(data.birds, ['kind', 'sex'], { mass: ['mean', 'mass'] });
return figure(t, {
  x: { value: 'kind', label: '' },
  y: { value: 'mass', label: 'Mean mass (g)' },
  color: 'sex',
  marks: [bar({ layout: 'dodge' })],
  title: 'Mass by kind and sex',
});`],
        ['likert', 'Shares of a whole', `return figure(data.survey, {
  x: { value: 'people', label: 'Share of answers' },
  y: { value: 'age', label: '' },
  color: { value: 'answer', label: '', scheme: 'blues' },
  marks: [bar({ layout: 'normalize', labels: true })],
  title: 'How often do you take the train?',
});`],
        ['errors', 'Means with intervals', `const last = transform.filter(data.trial, (r) => r.week === 12);
return figure(last, {
  x: { value: 'arm', label: '' },
  y: { value: 'score', label: 'Score at week 12' },
  marks: [strip({ color: '#9aa3b2', r: 2 }), errorbar({ spread: 'ci' })],
  title: 'The high dose helps',
  notes: true,
});`],
        ['bubbles', 'Bubbles on a log axis', `return figure(data.places, {
  x: { value: 'gdp', label: 'Income per person', type: 'log', format: '$,.0f' },
  y: { value: 'life', label: 'Life expectancy (years)' },
  color: 'region',
  r: { value: 'people', label: 'People' },
  marks: [dot({ title: 'country' }), text({ text: 'country', priority: 'people', color: null })],
  title: 'Richer countries live longer',
  height: 560,
});`],
        ['change', 'From one pair of axes to another', `const views = [
  { x: { value: 'mass', label: 'Body mass (g)' }, y: { value: 'wing', label: 'Wing length (mm)' }, title: 'By size, two kinds overlap' },
  { x: { value: 'bill', label: 'Bill length (mm)' }, y: { value: 'depth', label: 'Bill depth (mm)' }, title: 'By bill, all three part' },
];
let now = 0;
const fig = figure(data.birds, { ...views[0], color: 'kind', marks: [dot()], caption: 'Click a dot: each bird goes to its other place.' });
fig.on('click', () => fig.set(views[now = 1 - now], { over: 900 }));
return fig;`],
    ]],
    ['Over time', [
        ['lines', 'Lines named at their ends', `return figure(data.weather, {
  x: { value: 'day', label: '', zone: 'UTC' },
  y: { value: 'temp', label: 'Temperature (\\u00b0C)' },
  color: 'town',
  title: 'Three towns through 2025',
});`],
        ['band', 'A mean and its interval', `return figure(data.trial, {
  x: { value: 'week', label: 'Week' },
  y: { value: 'score', label: 'Score' },
  color: { value: 'arm', label: 'Arm' },
  marks: [line({ reduce: 'mean', band: 'ci', points: false })],
  title: 'The doses part after two weeks',
  caption: 'Bands are 95% intervals of the mean.',
});`],
        ['areas', 'Stacked areas', `return figure(data.energy, {
  x: { value: 'year', label: '', zone: 'UTC' },
  y: { value: 'twh', label: 'Electricity (TWh)' },
  color: 'source',
  marks: [area()],
  title: 'Wind and sun take over from coal',
});`],
        ['stream', 'Stream', `return figure(data.energy, {
  x: { value: 'year', label: '', zone: 'UTC' },
  y: 'twh',
  color: 'source',
  marks: [stream()],
  title: 'The same years as a stream',
});`],
        ['notes', 'Notes on a line', `const t = transform.window(
  transform.filter(data.weather, (r) => r.town === 'Almira'),
  { smooth: ['mean', 'temp'] }, { size: 5, anchor: 'middle', partial: true });
return figure(t, {
  x: { value: 'day', label: '', zone: 'UTC' },
  y: { value: 'temp', label: 'Temperature (\\u00b0C)' },
  marks: [
    rect({ x1: '2025-06-01', x2: '2025-09-01', color: '#e69f00', opacity: 0.14 }),
    dot({ color: '#9aa3b2', r: 2 }),
    line({ y: 'smooth' }),
    rule({ y: 25, label: 'Heat warning' }),
    text({ x: '2025-07-16', y: 14, text: 'Summer' }),
  ],
  title: 'Almira passes 25 degrees in high summer',
});`],
        ['candles', 'Candlestick', `return figure(data.prices, {
  x: { value: 'day', label: '', zone: 'UTC' },
  y: { label: 'Price' },
  marks: [candlestick()],
  title: 'Seventy days of trading',
  notes: true,
});`],
        ['calendar', 'Calendar', `return figure(data.steps, {
  x: { value: 'day', zone: 'UTC' },
  color: { value: 'steps', label: 'Steps', scheme: 'greens' },
  marks: [calendar()],
  title: 'More steps at weekends',
});`],
    ]],
    ['Distributions', [
        ['histogram', 'Histogram', `return figure(data.birds, {
  x: { value: 'mass', label: 'Body mass (g)' },
  color: 'kind',
  marks: [histogram({ bins: 30 })],
  title: 'Skerry birds are the heavy ones',
});`],
        ['density', 'Densities', `return figure(data.waits, {
  x: { value: 'minutes', label: 'Wait (minutes)', type: 'log' },
  color: { value: 'clinic', label: 'Clinic' },
  marks: [density({ fill: false })],
  title: 'Waits at five clinics',
});`],
        ['qq', 'Against a normal distribution', `return figure(transform.derive(data.waits, { log: (r) => Math.log10(r.minutes) }), {
  y: { value: 'log', label: 'Wait (log10 minutes)' },
  marks: [qq()],
  title: 'Waits, seen as powers of ten, against a normal distribution',
  notes: true,
});`],
        ['boxes', 'Boxes', `return figure(data.waits, {
  x: { value: 'minutes', label: 'Wait (minutes)' },
  y: { value: 'clinic', label: '' },
  marks: [box()],
  title: 'Old Town keeps people waiting',
  notes: true,
});`],
        ['violins', 'Violins', `return figure(data.birds, {
  x: { value: 'kind', label: '' },
  y: { value: 'bill', label: 'Bill length (mm)' },
  color: 'kind',
  marks: [violin()],
  title: 'Heather birds have short bills',
});`],
        ['ridges', 'Ridgeline', `return figure(data.months, {
  x: { value: 'temp', label: 'Temperature (\\u00b0C)' },
  y: { value: 'month', label: '' },
  color: { value: 'temp', label: 'Mean (\\u00b0C)', scheme: 'inferno' },
  marks: [ridgeline({ overlap: 2 })],
  title: 'A year of days',
});`],
        ['million', 'A million points', `return figure(data.stars, {
  x: { value: 'colour', label: 'Colour index' },
  y: { value: 'light', label: 'Magnitude', reverse: true },
  marks: [dot()],
  title: 'A million stars, every one drawn',
});`],
        ['hexbin', 'Hexagons', `return figure(data.stars, {
  x: { value: 'colour', label: 'Colour index' },
  y: { value: 'light', label: 'Magnitude', reverse: true },
  color: { label: 'Stars', transform: 'log', scheme: 'viridis' },
  marks: [hexbin({ bins: 50 })],
  title: 'The same million, counted',
});`],
        ['contours', 'Contours of density', `return figure(data.birds, {
  x: { value: 'bill', label: 'Bill length (mm)' },
  y: { value: 'depth', label: 'Bill depth (mm)' },
  marks: [dot({ color: '#9aa3b2' }), contour({ levels: 8, color: '#0072b2' })],
  title: 'Three clouds of bills',
});`],
    ]],
    ['Grids and fields', [
        ['heatmap', 'Heatmap', `return figure(data.traffic, {
  x: { value: 'hour', label: 'Hour of the day' },
  y: { value: 'day', label: '' },
  color: { value: 'cars', label: 'Cars per hour' },
  marks: [cell()],
  title: 'Two rushes on working days',
  height: 330,
});`],
        ['field', 'Contours of a function', `const f = (x, y) => Math.sin(x) * Math.cos(y) + 0.15 * x;
return figure([], {
  x: { label: 'x' }, y: { label: 'y' },
  color: { type: 'diverging', label: 'f' },
  marks: [contour({ f, x: [-4, 4], y: [-3, 3], fill: true, levels: 12 })],
  title: 'Hills and hollows',
  equal: true,
});`],
        ['quiver', 'Arrows', `return figure(data.wind, {
  x: { value: 'x', label: 'East (km)' }, y: { value: 'y', label: 'North (km)' },
  color: { value: 'speed', label: 'Wind (m/s)' },
  marks: [quiver({ dx: 'u', dy: 'v' })],
  title: 'Air round a low',
  equal: true,
});`],
        ['map', 'Map', `const areas = bro.geo.voronoi(data.stations.map((s) => [s.lon, s.lat]), [-14, 35, 30, 67]);
return figure(data.stations, {
  color: { label: 'Rain (mm a year)', scheme: 'blues' },
  marks: [
    geo(areas, { color: data.stations.map((s) => s.rain), projection: 'lambertConformal', graticule: 10 }),
    geodot({ lon: 'lon', lat: 'lat', r: 2, color: '#d55e00' }),
  ],
  title: 'Sixty rain gauges and the ground nearest to each',
  height: 600,
});`],
        ['surface', 'Surface', `return figure([], {
  marks: [surface({
    f: (x, y) => Math.sin(Math.hypot(x, y)) / (Math.hypot(x, y) || 1),
    x: [-9, 9], y: [-9, 9], zLabel: 'height', turn: 30, tilt: 32,
  })],
  title: 'A ripple',
  height: 560,
});`],
        ['cloud3', 'Scatter in three dimensions', `return figure(data.helix, {
  color: 'strand',
  marks: [scatter3({ x: 'x', y: 'y', z: 'z', turn: 25 })],
  title: 'Two strands',
  height: 560,
});`],
    ]],
    ['Parts and links', [
        ['waffle', 'Waffle', `return figure(data.budget, {
  color: 'item',
  marks: [waffle({ value: 'share' })],
  title: 'A third goes on housing',
  height: 420,
});`],
        ['sankey', 'Sankey', `return figure(data.flows, {
  marks: [sankey()],
  title: 'Where the energy goes',
  subtitle: 'TWh in a year',
});`],
        ['chord', 'Chord', `return figure(data.moves, {
  marks: [chord({ source: 'from', target: 'to', value: 'people' })],
  title: 'Moves between five towns',
  subtitle: 'Thousands of people',
  height: 560,
});`],
        ['network', 'Network', `return figure(data.friends.links, {
  marks: [network({ group: data.friends.group, groupLabel: 'Club' })],
  title: 'Friends keep to their clubs',
  height: 560,
});`],
        ['tree', 'Tree', `return figure(data.files, {
  marks: [tree({ path: 'path', value: 'kb', rootName: 'project' })],
  title: 'A project',
});`],
        ['treemap', 'Treemap', `return figure(data.files, {
  marks: [treemap({ path: 'path', value: 'kb' })],
  title: 'The same project by size (kB)',
});`],
    ]],
    ['Other frames', [
        ['radar', 'Radar', `return figure(data.phones, {
  color: 'phone',
  marks: [radar({ axis: 'axis', value: 'score', max: 10 })],
  title: 'Two phones',
  height: 500,
});`],
        ['rose', 'Wind rose', `return figure(data.gusts, {
  color: { value: 'speed', label: 'Wind', scheme: 'blues' },
  marks: [polar({ theta: 'from', r: 'hours' })],
  title: 'Hours of wind from each side',
  height: 540,
  notes: true,
});`],
        ['ternary', 'Ternary', `return figure(data.soils, {
  color: 'field',
  marks: [ternary({ a: 'clay', b: 'sand', c: 'silt' })],
  title: 'Three soils',
  height: 540,
});`],
        ['parallel', 'Parallel coordinates', `return figure(data.cars, {
  color: 'type',
  marks: [parallel({ dims: ['weight', 'power', 'price', 'use'] })],
  title: 'Vans are heavy, not strong',
});`],
        ['facets', 'Facets', `return figure(data.places, {
  x: { value: 'gdp', label: 'Income per person', type: 'log', format: 's' },
  y: { value: 'life', label: 'Life expectancy (years)' },
  facet: 'region',
  marks: [dot(), regression({ method: 'loess', span: 0.8 })],
  title: 'The same in every region',
  height: 560,
});`],
        ['panels', 'Panels and an inset', `return figure(data.birds, {
  title: 'Birds, twice',
  panels: [
    { x: { value: 'mass', label: 'Mass (g)' }, y: { value: 'wing', label: 'Wing (mm)' }, color: 'kind', title: 'Each bird',
      insets: [{ at: [0.6, 0.56, 0.38, 0.4], x: { value: 'mass', label: '', ticks: 2 }, y: { label: '', hide: true }, marks: [histogram({ bins: 12 })] }] },
    { x: { value: 'kind', label: '' }, y: { value: 'mass', label: 'Mass (g)' }, title: 'By kind', marks: [box()] },
  ],
  width: 980, height: 460,
});`],
    ]],
];

export const EXAMPLES = GROUPS.flatMap(([group, list]) => list.map(([id, title, code]) => ({ id, title, code, group })));
