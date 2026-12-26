// Triage: messages sorted into piles by the Laya decision model
// (bro.lm.loadLaya), those it is unsure of left for a person.
//
// lib/model.js     finding and loading the model
// lib/messages.js  reading files of messages, the table that is saved
// lib/sorting.js   the piles and marks, what is asked of the model, where a message goes
// lib/samples.js   messages to try it with
// lib/app.js       the page
import { start } from "/app/lib/app.js";

start();
