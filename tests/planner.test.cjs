const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  withScore,
  validate,
  inspect,
  preview,
  project,
  solve,
  repair,
  analyse,
  model,
} = require("../dist/stage");
const { verify, oracle } = require("../dist/verify");
const base = {
  title: "Control",
  home: [0, 2],
  blocked: [],
  seal: [9],
  haze: [1, 1, 1, 1],
  cues: [],
};
const origin = (q = base) => ({
  tick: 0,
  cells: q.home,
  fault: false,
  energy: 0,
  loss: 0,
});
const solution = (q) => withScore(q, () => solve(origin(q)));
const cue = { tick: 2, masks: [[0, 2], [0], [0, 2]] };
for (const [description, patch] of [
  ["empty title", { title: "  " }],
  ["too few labels", { home: [0] }],
  ["too many labels", { home: [0, 1, 2, 3, 4] }],
  ["blocked home", { blocked: [2] }],
  ["excess blocks", { blocked: [3, 4, 5, 6, 7] }],
  ["duplicate cells", { home: [3, 3] }],
  ["bad upper cell", { home: [2, 18] }],
  ["seal containment at opening", { seal: [2] }],
  ["empty seal", { seal: [] }],
  ["out of range seal", { seal: [10] }],
  ["non-integral haze", { haze: [0, 1.2, 2, 3] }],
  ["high haze", { haze: [0, 2, 26, 4] }],
  ["short score", { haze: [1, 2, 3] }],
  ["late cue", { cues: [{ ...cue, tick: 5 }] }],
  ["duplicate tick", { cues: [cue, cue] }],
  ["out-of-order cues", { cues: [cue, { ...cue, tick: 1 }] }],
  ["duplicate roof pixel", { cues: [{ ...cue, masks: [[1], [2], [3, 3]] }] }],
  ["west overflow", { cues: [{ ...cue, masks: [[1], [6], [3]] }] }],
  ["missing screen", { cues: [{ ...cue, masks: [[1], [2]] }] }],
])
  test("reject " + description, () =>
    assert.throws(() => validate({ ...base, ...patch })),
  );
test("exact mask, not subset", () =>
  withScore({ ...base, cues: [{ ...cue, masks: [[0], [0], [0, 2]] }] }, () =>
    assert.equal(analyse({ ...origin(), tick: 2 }).match, false),
  ));
test("permutation of pixels has no effect", () =>
  withScore({ ...base, cues: [{ ...cue, masks: [[2, 0], [0], [2, 0]] }] }, () =>
    assert.equal(analyse({ ...origin(), tick: 2 }).match, true),
  ));
test("joint vacated-cell move allowed, its stall prevents live use", () => {
  const q = { ...base, home: [0, 1] };
  withScore(q, () => {
    assert.deepEqual(inspect(origin(q), [1, 2]).cells, [1, 2]);
    assert.equal(inspect(origin(q), [1, 2], 1), null);
    assert(!solve(origin(q)).targets.some((t) => String(t) === "1,2"));
  });
});
test("wrap across row is impossible", () =>
  withScore(base, () => assert.equal(inspect(origin(), [0, 3]), null)));
test("wrap across level is impossible", () =>
  withScore(base, () =>
    assert.equal(inspect({ ...origin(), cells: [0, 7] }, [0, 10]), null),
  ));
test("swap invalid even with a receipt", () =>
  withScore(base, () =>
    assert.equal(inspect({ ...origin(), cells: [1, 2] }, [2, 1], 0), null),
  ));
test("duplicate full target cannot be rescued by stall", () =>
  withScore(base, () => assert.equal(inspect(origin(), [1, 1], 1), null)));
test("only movers stall", () =>
  withScore(base, () => assert.equal(inspect(origin(), [1, 2], 1), null)));
test("three movers forbidden", () =>
  withScore({ ...base, home: [0, 1, 2] }, () =>
    assert.equal(inspect({ ...origin(), cells: [0, 1, 2] }, [3, 4, 5]), null),
  ));
test("stall remains spent following a wait", () =>
  withScore(base, () => {
    const s = inspect(inspect(origin(), [3, 2], 0), [0, 2]);
    assert.equal(s.tick, 2);
    assert(s.fault);
    assert.equal(inspect(s, [3, 2], 0), null);
  }));
test("stall pays vertical price, focus uses actual movers, half rounds up", () =>
  withScore(
    base,
    () => {
      const r = preview(origin(), [9, 5], 0);
      assert.equal(r.frame.energy, 3);
      assert.deepEqual(r.features, { focus: 80, contrast: 40, haze: 1 });
      assert.equal(r.frame.loss, 63);
    },
    { version: "test", constant: 0.9375 },
  ));
test("closing home labels required even without a cue", () =>
  withScore(base, () =>
    assert.equal(
      inspect({ ...origin(), tick: 3, cells: [2, 0] }, [2, 0]),
      null,
    ),
  ));
test("uncued closing seal includes previous marks and extra light", () =>
  withScore({ ...base, seal: [0, 1] }, () =>
    assert.equal(
      preview({ ...origin(), tick: 3, cells: [3, 2] }, [0, 2]).reason,
      "Seal breach",
    ),
  ));
test("rays can share a wall mark", () =>
  withScore(base, () =>
    assert.deepEqual(
      analyse({ ...origin(), cells: [1, 3] }).wall.marks[0].current,
      ["A", "B"],
    ),
  ));
test("well formed impossible image yields verifiable loss", () => {
  const q = { ...base, cues: [{ tick: 3, masks: [[], [], []] }] };
  validate(q);
  const r = solution(q);
  assert.equal(r.plan, null);
  assert.equal(verify(q, model, r.certificate).feasible, false);
  const root = r.certificate.nodes[r.certificate.root];
  assert.equal(root.edges.length, r.geometric);
  root.edges.pop();
  assert.throws(() => verify(q, model, r.certificate), /branch count/);
});
test("static counts distinguish two assignments from one sculpture", () => {
  const r = solution({ ...base, cues: [cue] });
  assert.deepEqual(r.placements, [{ tick: 2, occupied: 1, assignments: 2 }]);
});
const moving = { ...base, cues: [{ tick: 2, masks: [[0, 2], [1], [3, 5]] }] };
for (const [what, mutate, pattern] of [
  ["absent stall", (n) => n.edges.pop(), /branch count/],
  ["cycle", (n, c) => (n.edges[0].to = c.root), /cycle/],
  ["value inflation", (n) => n.value[1]++, /incorrect value/],
  ["extra node", (n, c) => (c.nodes.junk = n), /Unreachable/],
  ["altered pose", (n) => (n.cells[1] = 1), /state mismatch/],
  ["receipt replacement", (n) => (n.edges[1].stall = -1), /missing branch/],
])
  test("detect " + what, () => {
    const cert = structuredClone(solution(moving).certificate);
    verify(moving, model, cert);
    mutate(cert.nodes[cert.root], cert);
    assert.throws(() => verify(moving, model, cert), pattern);
  });
test("repair is global and leaves source untouched", () => {
  const q = { ...base, cues: [{ tick: 1, masks: [[2], [0], [0, 2]] }] };
  const original = structuredClone(q);
  const r = repair(q);
  assert.deepEqual(q, original);
  assert.deepEqual(r.edits, [[1, 0, 0]]);
  assert(verify(r.score, model, solution(r.score).certificate).feasible);
});
let seed = 301;
const draw = (n) => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return seed % n;
};
for (let i = 0; i < 10; i++) {
  const home = [draw(3), 6 + draw(3)];
  const goal = [home[0] + (i % 2 ? 3 : 9), home[1]];
  const q = {
    ...base,
    home,
    seal: [4, 8],
    haze: Array.from({ length: 4 }, () => draw(26)),
    cues: [{ tick: i % 4 === 0 ? 1 : 2, masks: project(goal).slice(0, 3) }],
  };
  test("seed 301 exhaustive oracle case " + i, () => {
    const ref = oracle(q, model);
    const r = solution(q);
    assert.deepEqual(r.plan?.cost ?? null, ref?.cost ?? null);
    assert.deepEqual(r.plan?.path[0], ref?.target);
    assert.deepEqual(verify(q, model, r.certificate).cost, ref?.cost ?? null);
  });
}
test("a legal policy can be suboptimal after relaxing the score", () => {
  const { verifyOptimal } = require("../dist/verify");
  const cert = solution(moving).certificate;
  assert(verify(base, model, cert).feasible);
  assert.throws(
    () => verifyOptimal(base, model, cert),
    /legal but not preferred/,
  );
});
test("a penultimate excursion is feasible only when no stall remains", () => {
  const q = { ...base, cues: [{ tick: 3, masks: [[0, 2], [1], [3, 5]] }] };
  const r = solution(q);
  assert.equal(r.plan, null);
  assert.equal(oracle(q, model), null);
  assert.equal(verify(q, model, r.certificate).feasible, false);
  const full = { ...origin(q), fault: true };
  assert.deepEqual(
    withScore(q, () => solve(full)).plan.cost,
    oracle(q, model, full).cost,
  );
  assert.deepEqual(repair(q).score.cues[0].masks, project(q.home).slice(0, 3));
});
test("four-cube late dead end has a checkable finite proof", () => {
  const q = {
    ...base,
    home: [0, 8, 9, 17],
    seal: [2, 4, 7],
    haze: Array(8).fill(0),
    cues: [{ tick: 7, masks: project([1, 8, 9, 17]).slice(0, 3) }],
  };
  const r = solution(q);
  assert.equal(verify(q, model, r.certificate).feasible, false);
  const bound = Object.values(r.certificate.nodes).find((n) => n.bound);
  assert(bound);
  bound.bound = 2;
  assert.throws(
    () => verify(q, model, r.certificate),
    /invalid universal bound/,
  );
});
