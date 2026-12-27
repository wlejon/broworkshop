# Gustwork

A tower of lit lanterns on a rock over a sea of cloud, and seven gusts that one sees coming. One to four people build the same tower.

The pieces are numbers 1 to 9 in four kinds. A row of one kind (three or more numbers running) lies flat, one high and as wide as it is long. The same number in
three or four kinds stands up as a pillar. Whatever stands above a place has its middle of weight over what bears it there, or it falls; the wind moves that
middle to one side, the more the higher the tower is. Everything belongs to everybody: any lantern and any storey may be taken out and put elsewhere. When all are
done the gust comes. What stands counts for its height, what falls is gone, and what lies loose is blown away; new lanterns rise out of the cloud. `×2` counts
double, and nothing at all if anything falls. There is no clock. Whoever leaves is followed by a computer, and what they built stays.

Drag a lantern onto a storey, between two or on top; a click sends it to where it goes, or back down. The right button, or the grip beside a storey, takes the whole storey.
The bar shows the place nearest to giving way and where the weight will come down on it; what would fall sways.

- `tower.js` what stands and what falls. `rules.js` the run, for `lib/together/room.js`. `partner.js` what a computer does.
- `places.js` where each lantern is, also while it falls or is blown away. `main.js` the page and the pointer.
- `scene.js` the rock, the light and the pennants; `lanterns.js` the lanterns and the pictures cut into them; `pine.js` the pines. `shaders/storm.bk` the sky, the peaks and
  the cloud, painted on a dome; the others are the surfaces.
- `server.js` holds a table: `bro-server --grant net games/gustwork`, on the port in `port.js`.

`tests/test_play.js` plays a gust by the mouse, `tests/test_table.js` has two people at a table and the page coming late. `tools/look.js` takes a picture of the scene.
