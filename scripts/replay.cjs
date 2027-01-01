const { replay } = require("../dist/audit");
const { opening, view } = require("../dist/show");
const events = JSON.parse(require("node:fs").readFileSync(process.argv[2]));
const first = events[0]?.snapshot;
const initial = opening(first?.score, first?.model);
if (first) initial.release = first.release;
const state = replay(
  events,
  initial,
  Number(process.argv[3] ?? events.length),
  true,
);
console.log(JSON.stringify(view(state), null, 2));
