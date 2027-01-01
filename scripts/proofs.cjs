const assert = require("node:assert/strict");
const fs = require("node:fs");
const {
  model,
  project,
  withScore,
  preview,
  solve,
  greedy,
  repair,
} = require("../dist/stage");
const {
  verify,
  oracle,
  verifyOptimal,
  openingBound,
} = require("../dist/verify");
const directory = "evidence/proofs";
fs.mkdirSync(directory, { recursive: true });
const write = (name, v) =>
  fs.writeFileSync(
    directory + "/" + name + ".json",
    JSON.stringify(v, null, 2) + "\n",
  );
const home = (q) => ({
  cells: q.home,
  tick: 0,
  energy: 0,
  loss: 0,
  fault: false,
});
function bundle(score, name) {
  const result = withScore(score, () => solve(home(score)));
  const check = verifyOptimal(score, model, result.certificate);
  assert.deepEqual(check.cost, result.plan?.cost ?? null);
  const out = { score, model, ...result, check };
  write(name, out);
  console.log(name, check);
  return out;
}
const caretaker = {
  title: "Caretaker",
  home: [0, 2, 16],
  blocked: [],
  seal: [0, 1, 2],
  haze: [0, 0, 0, 0],
  cues: [],
};
withScore(caretaker, () => {
  const exposure = (stall) => preview(home(caretaker), [3, 2, 16], stall);
  const full = exposure(-1),
    stalled = exposure(0);
  assert.equal(full.wall.breach, true);
  assert.equal(stalled.wall.breach, false);
  write("caretaker", {
    score: caretaker,
    opening: project(caretaker.home),
    full,
    stalled,
    explanation:
      "The wall keeps both exposures. A at 0 leaves mark 0, then at 3 adds mark 1. B supplies 2 and C supplies 8. A stall leaves A at 0 so the seal lacks 1. The same command can produce either photo. Only a receipt identifies the actual movement.",
  });
});
const orbit = bundle(require("../data/orbit.json"), "twins");
const tide = bundle(require("../data/tide.json"), "ferryman");
const matinee = structuredClone(orbit.score);
matinee.cues[0].tick = 1;
const early = bundle(matinee, "matinee");
const noStall = withScore(matinee, () =>
  solve({ ...home(matinee), fault: true }),
);
assert(noStall.plan && !early.plan);
const proposal = repair(matinee);
const lower = openingBound(matinee, model);
assert.deepEqual(proposal.edits, lower);
const revised = bundle(proposal.score, "concession");
assert(revised.plan);
write("matinee-analysis", {
  static: early.placements,
  guaranteed: early.check,
  uninterrupted: noStall.plan,
  proposal,
  independentFirstBeatLowerBound: lower,
  after: revised.check,
  reason:
    "Static masks impose no travel. Full execution can put both labels in place at beat one. With a possible stall, every instructed move must leave identical masks even if cancelled. The repair enumerates all images passing that first test, then tests shared later cues globally.",
});
const altered = structuredClone(tide.score);
const pixel = 0,
  screen = 0,
  cue = altered.cues[0],
  pixels = cue.masks[screen];
if (pixels.includes(pixel)) pixels.splice(pixels.indexOf(pixel), 1);
else pixels.push(pixel);
const alt = bundle(altered, "ferryman-toggle");
assert(!alt.plan);
write("ferryman-analysis", {
  edit: [cue.tick, screen, pixel],
  original: tide.check,
  revised: alt.check,
  reason:
    "Returning all labels home cannot satisfy a missed earlier projection. Even identical poses and ticks can differ in their remaining stall budget. Full execution is still compulsory after any stall.",
});
const tampered = structuredClone(orbit.certificate);
tampered.nodes[tampered.root].edges.pop();
let rejection;
try {
  verify(orbit.score, model, tampered);
} catch (e) {
  rejection = e.message;
}
assert.match(rejection, /branch count/);
write("tampered", {
  score: orbit.score,
  model,
  certificate: tampered,
  rejection,
});
console.log("tamper rejected", rejection);
const probe = {
  title: "Two routes",
  home: [2, 17],
  blocked: [],
  haze: [15, 2, 20, 22, 17, 21],
  seal: [4, 5],
  cues: [
    {
      tick: 3,
      masks: [
        [2, 5],
        [2, 3],
        [2, 8],
      ],
    },
  ],
};
const adaptive = bundle(probe, "probe");
const exhaustive = oracle(probe, model);
assert.deepEqual(exhaustive, {
  target: adaptive.plan.path[0],
  cost: adaptive.plan.cost,
});
function compare(policy) {
  const score = policy.score;
  return withScore(score, () => {
    const { nodes, root } = policy.certificate;
    const path = policy.plan.path;
    const traces = [];
    function walk(id, s, rows, difference, stoppedAt) {
      const node = nodes[id];
      if (!node.edges.length) {
        traces.push({
          rows,
          difference,
          stoppedAt,
          adaptive: [s.energy, s.loss],
          fixed: stoppedAt
            ? null
            : [rows.at(-1).fixed.energy, rows.at(-1).fixed.loss],
        });
        return;
      }
      for (const edge of node.edges) {
        const stall = edge.stall;
        const actual = preview(s, node.target, stall);
        const fixedTarget = path[s.tick];
        const fixed = stoppedAt
          ? null
          : preview(rows.at(-1)?.fixed ?? home(score), fixedTarget, stall);
        const change =
          difference ??
          (String(node.target) !== String(fixedTarget) ? s.tick + 1 : null);
        const row = {
          tick: s.tick + 1,
          stall,
          adaptive: node.target,
          cells: actual.cells,
          fixedTarget,
          fixed: fixed?.frame,
          reason: fixed?.reason,
        };
        walk(
          edge.to,
          actual.frame,
          [...rows, row],
          change,
          stoppedAt ?? (fixed?.reason ? s.tick + 1 : null),
        );
      }
    }
    walk(root, home(score), [], null, null);
    const differences = traces.map((t) => t.difference).filter(Boolean);
    const baseline = greedy();
    const first = baseline.trace[0]?.target;
    const firstValue = policy.alternatives.find(
      (a) => String(a.target) === String(first),
    )?.value;
    return {
      greedy: { ...baseline, firstTargetWithOptimalRecovery: firstValue },
      adaptiveWorst: policy.plan.cost,
      adaptiveFull: policy.uninterrupted,
      earliestChange: differences.length ? Math.min(...differences) : null,
      completedFixed: traces.filter((t) => !t.stoppedAt).length,
      completedAdaptive: traces.length,
      traces,
    };
  });
}
const comparison = compare(adaptive);
assert(comparison.completedFixed < comparison.completedAdaptive);
write("comparisons", {
  probe: { ...comparison, exhaustive },
  twins: compare(orbit),
  ferryman: compare(tide),
});
console.log(
  "probe",
  comparison.earliestChange,
  comparison.completedFixed,
  comparison.completedAdaptive,
  exhaustive,
);
