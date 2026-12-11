// A still of every view of the reef, with its GPU time, to judge it by.
//   bro-headless --grant declared demos/reef demos/reef/tests/look.js [-- view ... hour ... [+s ...]]
// An hour is one of HOURS (morning, day, dusk, night) or a number; +s has
// another still taken s seconds on.
import { looks } from "/lib/nature/looks.js";
looks('reef');
