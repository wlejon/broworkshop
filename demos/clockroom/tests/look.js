// A still of every view of the room, with its GPU time, to judge it by.
//   bro-headless --grant declared demos/clockroom demos/clockroom/tests/look.js [-- view ... hour ... [+s ...]]
// An hour is one of HOURS (morning, day, evening, dusk, night) or a number; +s has
// another still taken s seconds on.
import { looks } from "/lib/nature/looks.js";
looks('clockroom');
