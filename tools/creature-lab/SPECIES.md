# Creature Lab — Species & Keys Reference

Detailed species notes and the pose-by-pose `Keys` system for [Creature Lab](README.md).

## Species

The reference creature is `deer`: a deer-sized quadruped with spine, neck,
head, ears and tail. Its gaits are walk, trot and gallop, and its actions are
idle, graze, startle, lie down and bound; from a gallop it leaps a log in its
path (`creature::leap`). In a leap's flight each hoof swings from where
it left the ground as its girdle carries it, the hind hooves drawn up
forward under the belly (`TUCK_BACK`, `TUCK_HIND`: the highest the leg
folds, and the first of it over a log) until they are past it (`UNTUCK`),
and comes down to where the leg will hold its mark near its full length
(`LAND_EXT`); a fore hoof the body has run past in the landing steps on.
Its path gathers speed no faster than its body follows (`LAG_FREE`,
`LAG_BAND`; a gallop's feet give it `GALLOP_ACC` of a walk's push), and
galloping its fore knee folds in a swing only as far as the leg has length
to spare (`FOLD_EXT`, `FOLD_BAND`). Turning on the spot it steps round in diagonal
pairs, and lying down its lower joints fold ahead of the rest
(`FOLD_AHEAD`). Galloping, its body may rise `GALLOP_FREE` past what its
planted hooves hold, and a hoof the posed leg hung short of last step
(`SHORT_LET`) steps, so a leg that runs out of length lets go of its mark
rather than dragging its hoof off it. Trotting, its legs are springs
(`TROT_SPRING`), and a swinging hoof's mark is no further ahead than the leg
will reach from where its girdle will be when it lands (`LAND_REACH`,
`LAND_WALK`; never nearer than `LAND_MIN` of the leg, for ground that falls
away ahead). A leap or a bound is planned at the hips: the crouch and the
landing start from where the body is, the body's centre follows the plan by
the offset its pose has (turned by the leap's pitch, `COFF_W`), the path
takes the body's own speed at the take-off, and the legs' flexion is taken
from where the body has the girdles. The hind feet stay down from their last
landing to the take-off and let go a step before their full length
(`SPENT`); the flight's hooves fold to `TUCK_HIND` and `TUCK_FORE` of their
reach, come down `LAND_LEAD` leg times ahead of their mid-stance, bear the
landing until the gait takes the legs back, and the gait takes them back
only once the hind feet are down. `hexa` is an invented one with no
reference behind it: a slender six-legged browser of the plain, a long back
on three pairs of long legs, an arched neck of two bones, lyre horns, long
ears and a thin tufted tail. Walking, its legs go in a ripple up each side
(each a third of a cycle after the one behind, `leg_off`), which closes up
into a tripod as it hurries (`RIPPLE_V`, `TRIPOD_V`), a foot's share of the
cycle on the ground falling from `DUTY_WALK` to `DUTY_RUN` with it, and never
more feet in the air than leave it standing; the run's back rises and falls
with each tripod (`RUN_BOB`) and its head, ears and tail beat with the
stride, more the more it hurries. A swinging foot leaves and lands with no
speed (a quintic ease along its path, its lift and the hoof's curl one bell),
so a footfall is no corner in any joint. Turning on the spot it steps round
at a rate its legs can follow. A log across its way it leaps (scenario
`leap`), the leap its rig's own: it gathers, sinking (`LEAP_DIP`) and
lunging to `LEAP_V`, no foot lifted for a step, and springs `LEAP_SHORT`
short of the log with its forequarters thrown up (`LEAP_PITCH`), each foot
leaving the ground as its hip is carried out of its leg's reach; the body
goes over on a free arc long enough to carry all six past the log
(`LEAP_SPAN`), the fore and middle legs tucked and the hind trailed, each
kept from its own hip, the tail flown out behind; it turns nose-down and
the legs reach down and swing back to meet the ground still, fore, middle,
hind, one tripod reaching well ahead and the other down under its hips,
which lifts first as the stride takes up again; the body gives on a spring
as they take it. The body rides low enough that a leg reaches
only `STEP_REACH` of its length at a step's ends, short of where its reach
begins to ease in (`SOFT_REACH`), so no footfall falls inside that easing; a stance travels less
than the pairs stand apart, and the body rides as much lower as the legs
need to reach a step's ends still bent. Its rig moves the body on
`creature::body` and `creature::spine` (the `LAYERS` knob; `hexa:plan` is it
with them off), its height held where the planted legs reach; its neck,
head, ears and tail are the rig's own (the neck giving at each step, the
ears roaming and flicking, the tail a hanging cord the hips' sway runs down
as a wave, drawn from the stride's phase so nothing in it rings).

`bunny` is a wild rabbit (0.2 m high, 0.42 m long) with motion of its own,
not on those layers. It has no walk: it hops (the fore feet stepping one
after the other, then the hind pair swinging up together to land beside or
ahead of them), and faster it half-bounds with flight; telemetry calls these
gaits `hop` and `bound`. Its body goes as `bunny::stride` (`stride.bk`) has
it: each girdle surges about the stride's pace, the two opposed about the
centre of mass (the hindquarters carry 0.58 of it, so the withers surge
further than the hips), slowing over its own feet's stance and running on
while they swing, so the trunk stretches as the hind push throws the front
on and gathers as the hips catch up, the back's flex following that spacing;
in the bound's flights the body falls freely. The body recoils from its own
legs, which are a large share of it: the legs are solved twice, and between
the two the trunk is moved by what the mass stands off its usual place over
the path's point and the hips' planned height (a mean over `RECOIL_T`), a
foot in the air carried with it through the middle of its swing, so legs
thrown forward and down send the trunk back and up and the mass keeps the
stride's even pace and the plan's rise and fall. The head is held steady in
space (the neck solved each step so the head stays at its posture's smoothed
height, eased into the neck's reach, its turn set in the world), lifted as
it goes and riding a little of the trunk's pitch. The ears (`ear.js`: their
axis and opening, shared by the skeleton, the body and the coat) are shells
from narrow bases 4 cm apart, standing in a V, each hollowed by a carved
mass and lined pale inside. Each listens on its own: it holds where it has
turned for an irregular while, then swivels its opening about its own
length on a critical spring to the next, half the time toward a sound the
pair shares and else on its own scan, now and then flicking instead
(`EAR_FLICKS`); relaxed they splay, alert they stand close facing the gaze,
grazing they stay up as the head goes down, hopping they listen ahead,
running they sweep back, loafing they lie along the neck. Each of their two
bones is aimed at a sprung tip (`creature::dangle`), and the scut is sprung
the same way. Moving a little (under `SHUFFLE_TOP` m/s) it shuffles rather
than hops: the fore paws step one after the other, the hind feet come up
low after them near together, and the rump does not vault. Turning it hops
round, never shuffles, and a hind foot left astray is brought home with its
pair (`settle_hinds`). Its feet swing on `swing_arc` paths,
folded toward their girdle only as far as clears the ground by the swing's
lift; the fore stride is shorter hopping (0.10 m) than bounding (0.13 m),
since the hop's fore leg stands under its shoulder and the longer stride
would carry it to full stretch, and the hopping fore foot's home comes back
from where it sits (`HOME_HOP_F`) so the paw lands near under the shoulder,
not reaching. The hop's hips vault over the hind swing (`HOP_ARC`, added
after the height's spring, so the vault peaks with the swing rather than as
the feet come down), and the hind feet land a little ahead of their home,
beside the fore prints (`HOP_LAND_H`). Sitting and hopping it is hunched: the
back rounded (`FLEX_SIT`, the trunk's flex about which bounding stretches it
long) and the hips carried low (`HIP_DROP`). At rest it sits on its flat
hind feet (`solve_hind_flat`). Alert, it sits up on its haunches with its fore paws held
against its chest; lying, it loafs with its ears laid back. Grazing, it chews,
its nose twitches, its ears turn each on its own, and its scut flicks up as it
runs. A swinging foot is kept no nearer its girdle than the leg folds within
its joints' ranges, and a girdle is planned over the ground under a swinging
foot's home, not under its landing mark (a hop's is well ahead, and on a
slope well below).

`strider` is an invented biped (1.2 m to its crown, 31 kg) given in keys
(see Keys below), not on the deer's layers: a fox-headed runner that carries
its body level over two long digitigrade legs, as a running bird does (a
short thigh held forward along the belly, a long shin back to a raised hock,
a long slim foot down to the toes it stands on), its compact trunk rising
forward from the hips and balanced over the feet by a long tail with a
brush at its end; a large head on a short neck in a pale ruff, tall ears of
two bones each, small arms folded at its breast. Its `poses.js` draws the
poses it stands, forages, rests, stands alert and flinches in. Its gaits
are not drawn pose by pose: `stride(p, G)` makes the pose of any phase of a
stride from how it goes (where a leg is in its stance or swing, the hips'
bob, sway and turn, the back turning against them, the tail keeping the
heading the hips had a moment before, the arms' beat, the neck giving at
each landing, the ears' nod), so every part keeps time with the one phase;
`WALK` and `RUN` are the two sets of numbers it is read with, and each
cycle is that at eight phases a step, mirrored for the other. Its rig stands the
keys on the ground. The walk is blended from the stand by how fast it goes
(`WALK_V`) and goes over to the run between `JOG_V` and `RUN_V` through a
jog that is some of each, the stance's share of the stride blended with the
poses (telemetry's gait `run` past halfway). The stride's rate is what
carries the body one stance's ground in one stance's time. A foot that
lands is pinned where it landed and its leg solved to it; one that lifts
leaves from where it was and joins the key's path through its swing; the
toes lie along the ground under them. A foot leaves the ground when the
keys draw it off (`LIFT_DRAWN`), not on the clock alone, and a swing lands
where the turn will have carried its place by then. With neither foot down
its mass falls freely (`air_step`), and what the flight left it off the keys
is let go at the landing without overshoot (`air_lift` steps that before the
pose is made, so a landed step stands on this step's lift as a flight's
does, and the ears, arms and tail swing from the body where the fall has
it). A foot that lifts is joined to the keys' swing from the ground it left
over `JOIN_U` of the swing, so it leaves at the ground's speed. Turning on the spot it steps where it stands, and
standing with a foot astray it steps home. Foraging (`graze`) it crouches
with its nose and hands at the ground, nosing about and scrabbling in
bouts; resting (`lie`) it sits back on its haunches with its tail laid
round; startled it flinches down and back with its ears flat, then stands
tall and alert. Standing it breathes, shifts its weight from foot to foot,
sways its tail, flicks an ear and glances about (`LIFE`). Its head turns to
the gaze, the ears leading; each ear listens on its own, swivelling to a
new place every second or two, and its hands are never quite still. Its
upper body is its own rig's, with no shared layer over it: the head is held
steady (where the keys would turn it is eased, and the neck and head each
take half the turn back from the chest, `HEAD_SPACE`; what the keys bend
the neck by beyond that it keeps, the head turned back by as much, so the
neck gives under a head that does not tip), and the ears, forearms and
hands carry their momentum, each bone's tip on a spring from where the keys
have it (`creature::dangle`, the rig's `LOOSE` table: firmer as it runs).
The tail's bones trail instead (`trail`): each tip follows where the keys
put it without overshoot, so the tail streams behind a run and swings wide
of a turn. `strider:plan` is the keys with these off. Its skeleton
rests with the arms reaching forward and down, clear of the breast, so each
is meshed in a skin of its own; every pose folds them (`poses.js` `arm`).
Its face (`face.bk`) draws
amber eyes in dark rims, a nose pad and a mouth.

`courser` is the strider's legs under another animal, in keys of its own: a
running bird of 24 kg, a level egg of a body, a slim neck of three bones in
an S to a small head with a hooked bill, a crest of five quills, a small
wing folded on each flank (one bone, a piece of its own, so it lifts clear
of the body) and a long flat fan of a tail. Its `poses.js` `neck` carries
the head on the S: `reach` bends the neck's foot forward and its top back
by as much, which moves the head fore and aft without tipping it, and the
head's own pitch is given in the world whatever is under it. Walking, the
head is thrown forward once a step and left where it is while the body
walks up under it; running, the neck is stretched out low and the wings
are held off the flanks and flicked at each landing; leaping, they are
thrown open. Its rig turns the head as a bird's is turned: to a new place
in a tenth of a second, dead still between, cocked on some, the crest
stirred by each and lifted when it is cocked; it blinks with a third
eyelid, always as the head snaps round; it shuffles its wings and wags its
fan; pecking, the bill is held a hand over the ground and stabbed down in
runs, the head lifted to look about between. Its face draws a bare orange
patch about a pale gold eye under a black brow, the nostril on a yellow
cere and the gape's line.

`faun` is the same legs under an upright body, in keys of its own: 34 kg,
1.33 m to its crown, a slim trunk leaning a little forward over the toes,
square shoulders, arms that hang to the thighs (a collar bone, upper arm,
forearm and hand each; the skeleton rests them a fifth of a right angle
out so the skin under the arm is meshed open, and `poses.js` `arm` hangs
them), a long horned head with a drooping ear of one bone each side, a
short upturned tail. Walking, the waist and chest turn back against the
hips and on past them, so the shoulders' line swings opposite to the hips'
and each arm swings whole from a shoulder that goes with it, the elbow
giving as it comes forward; running, it leans in with its elbows bent
square and driven; leaping, the arms are thrown up. Its rig stands it on
one leg at a time (the hips over that foot and tipped, the waist and chest
tipped back against them, the head level), sways its arms, lifts a hand to
scratch at its breast, flicks an ear or wags its tail; gathering, its left
hand picks about on the ground and comes up to its mouth, the head dipping
to meet it; lying down it sits on its folded legs with its hands on the
ground. Its face draws round hazel eyes with a little white at the
corners under heavy lashed lids, and a brow over each that the lid bone's z
moves (inner ends up in a flinch and as the eyes go to something new, down
when it is intent).

`puff` is the same legs under a ball: 17 kg, 1.15 m to its crown, a round
feathered body with a round head sunk in the top of it and no neck (the
head bone turns about its own middle, ±135°, so it swivels inside the
outline), an owl's flat face, a tuft over each brow, a stub wing down each
side (a piece of its own each) and a short fan of a tail; its weight is in
the ball, not the legs. Walking, it waddles: the whole ball rocks over the
standing foot under a head that stays level, and each wing lifts while its
own foot is in the air; running, it tips forward with its wings held out
behind and its tufts flat. Its rig swivels the head to a new place in a
third of a second and holds it, tipped over to one side one time in three,
bounces it on its legs, shakes its feathers out, wags its tail; pecking,
the ball tips over on its hips until it looks straight down, dips to its
toes, and comes up every few seconds to look about; lying down it sits on
its folded legs, eyes half shut. Its face draws two great gold eyes that
barely turn (the head does the looking), a pupil that widens when it is
alert, a lid that comes down from the top, and a wink of one eye (the lid
bone's z: over 0 the left, under 0 the right).

`human` is a person: 70 kg, 1.75 m, upright on flat feet, in keys and a rig
of its own. Its legs are four bones in a row (thigh, shin, foot, toes) and
it stands on the whole sole: each of its `feet` names a `heel`, the sole's
back end at rest, which the lab counts as part of the foot's support (the
balance of a pose) and of its contact (a foot is down on any point of its
sole, and its slip is measured at each sole point while that point is on
the ground, so a foot rolling from heel to toe is not a slide). `poses.js`
does not draw its gaits pose by pose: `stride(p, G)` makes the pose for any
phase of a stride from how a person moves, and a cycle is that read at
eight phases a step.
- Walking, the foot lands on its heel with the toes up, rolls flat, peels
  off its heel and pushes from its toes; the hips vault over the standing
  leg (their height is the highest that leg allows with its knee `vault`
  short of straight, the corner where the weight changes feet rounded), the
  hip line turns with the reaching leg and drops on the swinging side, the
  chest turns back against it, and the arms swing whole from the shoulder
  against the legs, further forward than back, the elbow giving as it comes
  forward.
- Jogging and running (cycles of their own: `jog` at 2.4 m/s, `run` at
  4 m/s; the rig's pace goes walk, jog, run, between two of them at a time)
  the body is thrown: the hips' height through a flight is the free fall the
  flight's time allows, less what the legs folding up under it take
  (`fold`), and the stance is the dip that turns the landing's speed into
  the take-off's, leaving `rise` higher than it lands; the keys' flight and
  the rig's free fall (creature::keyed's air) then agree, and it lands at
  the height its knee was drawn for.
- `keys.soft` (a creature's `soft` export, 0.985 when it has none) is the
  share of a leg's reach where a key's leg eases straight: a person stands
  and lands on a nearly straight knee.
- Its clothes and hair are drawn per pixel in `face.bk` from where a point
  of the skin is at rest (the hem, the cuffs, the belt and its buckle, the
  neck's opening, the boot tops, the hairline), so every edge of cloth is a
  line and not the mesh's.

In a leap these four keep a foot that is lifted over the log at least
`LEAP_FOLD` from its hip, carried out ahead or behind: nearer than the leg
folds, the leg's solution turned over for a frame.

## Keys: a creature drawn pose by pose

A species whose whole body makes its gait (a biped: the hips drop, sway and
turn with each step, the chest turns against them, the arms and tail
answer) is drawn rather than derived. Its `creature.js` names `keys: {
poses, cycles }` (its `poses.js`; `lab/posing.js` has the form). A pose
says where the body is: the root's offset and turn, any bone's turn from
its parent in degrees, and each foot's ball from where it rests, with the
heel's lift and the toes' pitch. Legs are never keyed by their joints: a
leg is solved from its hip to the ball, so a pose is drawn by placing the
feet, and a rig can pin a foot under any pose. A pose may start from
another (`base`). A cycle is poses at phases of a stride with each leg's
stance; with `mirror: true` only the first half is drawn and the second is
its mirror half a cycle on.

`resolveKeys` writes them out as the brokernel module `creature::keys`
(`K_<POSE>`, `C_<CYCLE>`, each cycle's stance windows and the ground a
stance covers, `CYC_SPAN`), and `creature::keyed` (`lab/keyed.bk`) is what
a rig reads them with:

| Function | What |
|----------|------|
| `key_get`, `key_mix` | a pose; two blended |
| `cycle_at` | a cycle at a phase: a spline through its keys with no corner in any bone's speed, and no foot under the ground between keys that have it down |
| `cycle_stance`, `cycle_swing`, `cycle_duty` | where a leg is in its stance or swing |
| `gait_at`, `gait_stance`, `gait_swing`, `gait_duty`, `gait_span` | two cycles on one clock blended (a walk into a run), their stances' lengths with them |
| `key_ball`, `key_trunk`, `leg_solve`, `key_pose` | where a key has a foot; its bones off the legs stood on the ground; a leg solved from its hip to a ball (heel lift, toe pitch, the foot's turn, the knee turning with it, eased into its reach and its joints' ranges); a key as it is drawn |
| `air_lift`, `air_step` | flight: with no foot down the pose is moved so its centre of mass falls freely from the velocity it left the ground with, and what that leaves it off the keys is let go through the next stance |

`model <creature> [pose ...]` draws the keys with no rig and no motion
layers: every pose from four sides with where its centre of mass stands
against its feet (red when a pose it stands in has it past them; a cycle's
key is a moment of a stride and is not held to that, the cycle is flagged
when its mass never passes over its feet), and every cycle's phases from
the side and the front with its stances and the ground one covers. It is
where a pose is drawn and judged, in two seconds, before any of it moves.

`wader` is an invented long-legged wading bird (0.95 m, 2 kg) on the same
layers (`wader:plan` is its plan alone). Each leg is a bird's Z (femur,
drumstick, bare tarsus, toes) solved hip to toe tip by `solve_hind`. In
stance the toes lie flat, and the foot rises onto their tips as it leaves.
In the swing they curl under, then open to land flat. The walk is on a
little bend of the legs, more the faster it goes, so a foot that lands well
ahead still has its reach. Faster it runs, as the strider does. Walking, its
head bobs: it holds still in the world while the body passes, then thrusts
to where its place on the body will be halfway through the next hold. The
thrust is eased with no speed or acceleration at either end, because the
neck carries a tenth of the mass and an abrupt thrust jolts the body. The
neck has one shape for each place of the head (`solve_neck`): its last bone
turns with the line from the neck's root to the head and a little past it,
so reaching down it hooks over, and the two below it are the sides of a
triangle that brings it there, their joint kept to the side it lies on at
rest, so the S deepens as the head draws in and opens as it reaches. Its
reach eases in at either end, and the head keeps its bill level, turned to
the gaze. Looking aside, the head is carried toward what it looks at
(`LOOK_CARRY`) and the neck bends after it, twisted along its length by a
share of the look growing up it (`NECK_TWIST`). The folded wings are not
still: standing, one is now and then shrugged loose and tucked again;
walking, the wing over the leg that carries the bird is pressed to its flank
and the other rides a little loose.
Foraging, it leans forward, the neck lowered and the bill down, and strikes
at the ground now and then. Resting, it sits back on its folded legs.
Startled, it crouches with its wings thrown half open (on a spring: each
is a body's length of wing), then stands alert with the neck stretched up.
Its face draws side-set yellow eyes, the lores and a black brow stripe into
the crest.

Its wings are 1.7 m across. The skeleton stands them spread flat: the arm's
three bones along the leading edge and a bone to each flight feather (five
primaries on the hand, five secondaries on the forearm, two tertials),
marked `beats`, the feathers `vane`. The body builds each wing as a piece
of its own (below), the arm a roll at the leading edge, a blade to each
feather and a shorter, thicker covert over each blade's root on the same
bone. The rig folds a wing as a wing folds, in its own plane: each bone
swings from where it points spread to where it points folded
(`FOLD_SWEEP`), the upper arm back, the forearm doubled forward over it,
the hand back again, every feather closing over the next; the plane is
rolled down about the shoulder to lie on the flank (`FOLD_ROLL`) and turned
in toward the tail. Half folded is a wing half folded, which the upstroke
uses. `wader:spread` and `wader:half` hold the wings open to look at.

Asked for more than its run (`FLY_AT`) it flies. The wings come open as it
goes, it springs off (a push through a tenth of a second, up onto its toes
as the legs run out) and climbs slowly to `FLY_H` on deep beats of
`BEAT_HZ`: the downstroke the longer half (`DOWN`), the hand trailing the
arm (`TIP_LAG`), the leading edge turned down into the downstroke
(`FEATHER`), the wing folding a little at the wrist on the way up (`FLEX`),
the body riding each beat. Once on its way it trims: the legs, hung at
first, are trailed out straight behind with the toes shut, and the neck is
drawn back onto the shoulders. It banks into its turns. Asked to slow it
comes down as its speed goes, lets the legs hang and the neck out, rears
back with the wings held high and the tail down to brake, and reaches its
feet down to where it stands; the legs take up what is left of the fall,
it walks on, and the wings fold away after. A log across its way it lifts
itself over on a few quicker beats with the legs hung (`LEAP_OVER`), and
comes down past it. Its gait reports as `fly` in the air. Scenarios
`flight` and `leap`.

`finch` is an invented small songbird (14 cm, 24 g) that hops, with legs
like the wader's, on the same layers (`finch:plan` is its plan alone). Both
feet are on one clock, with a short stance and a flight each cycle (telemetry's
gait `hop`). The body's height is a bouncing body's, measured from where it
lands and leaves: a free fall through the flight, and through the stance the
push a spring gives (nothing at the touchdown, most at the middle, nothing as
the feet leave), so its acceleration has no jump at either end; the hop rides
higher by what that push sinks past an even one, so the legs fold no further. A hop keeps the pace it left the ground at (the pace is followed in
the stance and held through the flight). Hopping, the body rides that plan
and not `creature::body`, whose feet are too slow for a stance this short;
in the air the whole bird is put back on its mass's usual place over the
root, which the tucking legs carry it off. It starts and stops hopping at the bottom of a stance, where the
body is still, and a spring lets go of whatever bounce is left across the
switch. A foot leaving the ground trails for a moment where it stood
(`TRAIL_T`), is carried up with the body from where it left the hip, then
tucked under the belly, then reaches out to land flat, no further than
`REACH_OUT` of the leg's reach, and is down only once it is on its mark. Out
of a stand it lifts as soon as the body is rising. The toes roll through the
last half of the stance.
Those moves are eased with no acceleration at their ends, because the legs
are a seventh of the mass and a quick tuck would jerk a body that should be
falling freely. Its head glances: quick turns to a new
side every so often, held between, toward the gaze when there is one. The
tail cocks up as it lands and settles through the flight after. Foraging, it leans over and pecks in quick jabs.
Resting, it settles onto its belly. Startled, it crouches and flicks its
wings a quarter open and its tail (`WING_FLICK`, `TAIL_FLICK`), then stands alert;
startled with somewhere to go, the crouch is the spring it is off from, a
fifth as long. On the ground it goes in fits (`FITFUL`; `finch:steady` is
it without): a few hops, a stop to look about, on again, each fit at its own
pace and a little off the last one's line. A glance is now and then a
cocked head. Its face is its mood (a `mood` bone the face reads as the
gaze): the pupil wide at ease and wider curious, pinned small in alarm and
on the wing so the chestnut iris shows round it, the brow raised with a
cocked head and sleeked low over the eye when it is alarmed or flying. No
two birds bound or beat in step (each its own bound time, and going far its
own height, up to four times `FLY_H`); on the wing it gathers speed and
turns far quicker than on its feet.
Its hops are quick and low (`HOP_F` 5.5 a second and more with speed: about
0.1 s in the air, the body rising 2 cm). Its face draws a black eye in a pale ring and a
stripe from the bill through the eye.

Its wings are real ones. The skeleton stands each spread (24 cm tip to tip):
the arm's three bones along the leading edge and a bone to each flight
feather, four primaries on the hand, four secondaries on the forearm and a
tertial, marked `beats`. The body gives the arm its coverts and each feather
a blade wide enough to lie over the next, barely blended, so spread they are
one sheet with a furrow between feathers and a scalloped trailing edge. The
rig folds them: every bone is turned from where it stands spread to where it
lies folded (`FOLD_D`: the upper arm back along the flank, the forearm
doubled forward over it, the hand and every feather back to the rump, their
upper faces out), by a share, so a wing half open is a fan half closed.
`finch:spread` and `finch:half` hold them open standing, to look at them.

Asked to go faster than it hops (`FLY_AT`; its `gallop` is 2.5 m/s) it flies
(telemetry's gait `fly`). It takes off from its feet, springing up as the
wings open, the feet staying down until the legs run out and then trailed
back under the tail with the toes closed; it climbs beating all the way to
`FLY_H` and cruises in a finch's bounds: a burst of `BEATS` beats, then the
wings shut against the body for the rest of `BOUND_T`, the body rising out
of each burst and sinking into the next as a thrown thing does (`UNDULATE`),
nose up as it rises and down as it sinks, banking into its turns. A beat
swings the arm about the shoulder (`STROKE`), the hand and its primaries
trailing it (`TIP_LAG`), the leading edge turned down into the downstroke
(`FEATHER`) and the wing half folded on the way up (`FLEX`). Asked to slow,
it comes down as its speed goes, beating without a pause, rears back with
the wings held high and the tail thrown down to brake, reaches its feet
down and lands on them; what is left of its fall goes into the hop's spring.
A log in the way of its hopping it flits over the same way, `FLIT_OVER`
clear of it (scenario `leap`; `flight` is a take-off, a few bounds and a
landing).

`leopard` is an adult pantherine cat (56 kg, 0.68 m at the shoulder, 1.95 m
with its long counterbalancing tail): a supple two-hinge spine, sliding
scapulae that rise and sink against the withers with each forelimb's load,
digitigrade paws, rounded ears hollowed by `carve` and marked behind with
white ocelli, and a four-bone tail that sweeps in a travelling wave and
whips against sharp turns. Walking, its head rides low between rolling
shoulder blades; trotting, its diagonal pairs spring clean; galloping (8 m/s),
it runs in a feline rotary gallop (`LH`, `RH`, `RF`, `LF`) with gathered and
extended flights, deep lumbar flexion and extension, and leaps obstacles off
a crouched hind coil (`leap`, `stalk-and-bolt`, `startle-bound`). Its `coat.bk` shades
organic broken C-bean rosettes around warm amber centres over tawny gold,
fading into solid spots on the limbs and tail rings, and its `face.bk` draws
golden almond eyes, black tear lines, whisker pads and a pink-rimmed nose.

`iguana` is a sprawling-limb green spiny reptile (5 kg, 0.27 m to its dorsal
crest, 1.35 m snout to tail tip): humeri and femora held out from the trunk
with the belly slung low between wide tracks, a row of twenty-one dorsal
crest spines, a scalloped gular `dewlap` fan on its own bone, and a long
tapering four-bone whip tail. Walking (0.55 m/s), a lateral S-wave travels
from neck to tail tip so each girdle swings forward to lengthen its outside
limb's reach; trotting and sprinting (up to 4.2 m/s), it lifts high on its
sprawling limbs with rapid lateral drive; idle or startled, it flares its
dewlap and bobs its head in territorial display, and lying down (`bask`) it
splays flat in the sun. Its `coat.bk` shades interlocking hexagonal scales,
transverse dark flank and tail bands, and ochre-tipped spines; its `face.bk`
draws golden vertical-slit eyes, a pearlescent subtympanic cheek shield,
tympanum and labial scales.

`ursa` is a heavy plantigrade bear (191 kg, 0.96 m at its interscapular
hump, 1.65 m long): a massive barrel ribcage and broad hindquarters, a
grizzled shoulder hump over the scapulae, carved round ears, a short scut,
and broad five-clawed paws whose hind feet carry whole `heel`-to-toe soles.
Walking (1.25 m/s), it rolls side to side with heavy scapular heave as each
hind sole plants on its heel and rolls forward over the ball; trotting, its
bulk rides cushioned diagonal springs; galloping (6.8 m/s), it bounds in a
rotary gallop (`LH`, `RH`, `RF`, `LF`), and startled or alert it rears onto
its plantigrade hind soles or bluff-charges (`forage-and-bluff`, `leap`). Its
`coat.bk` paints dark chocolate guard hairs, golden-grizzled shoulder and
dorsal highlights, and a cream-gold moon-bear crescent across the brisket;
its `face.bk` feathers a cinnamon muzzle into the dark mask around glossy
amber eyes and a leathery black nose pad.

A creature can carry its own motion oracle: its def's `motion(rec, series,
{steadyFrom, steady, headBob})`, which `analyze` calls and whose flags join
the run's (and whose report is the metrics' `motion`). The bunny's
(`creatures/bunny/motion.js`) measures what a rabbit's hop and bound do: the
flights (share, longest, the hips' rise), the trunk's stretch and gather
(the hips-to-withers spacing along the heading), the head's carriage against
the withers (no lower than at rest) and its bob against theirs, and where
each hind foot lands against the fore feet's last prints. A steady bound
must fly, stretch and gather, and land its hind feet ahead.
