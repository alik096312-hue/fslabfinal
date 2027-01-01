import { readFileSync } from "node:fs";
export type Cue = { tick: number; masks: number[][] };
export type Score = {
  title: string;
  home: number[];
  blocked: number[];
  seal: number[];
  haze: number[];
  cues: Cue[];
};
export type Position = {
  cells: number[];
  tick: number;
  energy: number;
  loss: number;
  fault: boolean;
  previous?: number[];
};
export let score: Score = JSON.parse(
  readFileSync(
    "data/" + (process.env.SCORE === "tide" ? "tide" : "orbit") + ".json",
    "utf8",
  ),
);
export let model = JSON.parse(
  readFileSync(process.env.MODEL_FILE || "data/model.json", "utf8"),
);
// The context must not span an await. CPU jobs run in dedicated workers.
export function withScore<T>(q: Score, fn: () => T, m = model): T {
  const old = score,
    prior = model;
  try {
    score = q;
    model = m;
    return fn();
  } finally {
    score = old;
    model = prior;
  }
}
export function probability(s: {
  contrast: number;
  focus: number;
  haze: number;
}) {
  const x = [1, s.contrast / 100, s.focus / 100, s.haze / 25];
  const p =
    model.constant ??
    1 / (1 + Math.exp(-x.reduce((a, v, i) => a + v * model.w[i], 0)));
  if (typeof p !== "number" || !(p >= 0 && p <= 1))
    throw Error("Invalid lighting model");
  return p as number;
}
export const coord = (i: number) => [
  i % 3,
  Math.floor(i / 3) % 3,
  Math.floor(i / 9),
];
const cells = Array.from({ length: 18 }, (_, i) => i);
const rays = cells
  .map(coord)
  .map(([x, y, z]) => [x + 3 * z, y + 3 * z, x + 3 * y, x + y + 5 * z]);
const distances = cells
  .map(coord)
  .map((a) =>
    cells
      .map(coord)
      .map((b) => a.reduce((n, x, i) => n + Math.abs(x - b[i]), 0)),
  );
const mask = (a: number[]) => a.reduce((m, p) => m | (1 << p), 0);
const bits = (m: number) => cells.filter((i) => m & (1 << i));
const images = new Map<number, number[]>();
function image(a: number[]) {
  const k = mask(a);
  let result = images.get(k);
  if (!result) {
    result = [0, 1, 2, 3].map((i) =>
      a.reduce((m, c) => m | (1 << rays[c][i]), 0),
    );
    images.set(k, result);
  }
  return result;
}
export const project = (a: number[]) => image(a).map(bits);
const eq = (a: number[], b: number[]) =>
  a.length === b.length && a.every((v, i) => b[i] === v);
export function validate(q: any): asserts q is Score {
  function fields(o: any, list: string[], field: string) {
    if (
      !o ||
      typeof o !== "object" ||
      Array.isArray(o) ||
      Object.keys(o).length !== list.length ||
      !list.every((k) => Object.hasOwn(o, k))
    )
      throw Error(field + " fields must be " + list.join(", "));
  }
  function range(
    a: any,
    min: number,
    max: number,
    upper: number,
    name: string,
  ) {
    if (
      !Array.isArray(a) ||
      a.length < min ||
      a.length > max ||
      !a.every((x) => Number.isInteger(x) && x >= 0 && x < upper)
    )
      throw Error("Invalid " + name);
    if (name !== "haze" && new Set(a).size !== a.length)
      throw Error("Duplicate " + name);
  }
  fields(q, ["title", "home", "blocked", "haze", "seal", "cues"], "score");
  if (typeof q.title !== "string" || !q.title.trim())
    throw Error("Invalid title");
  range(q.home, 2, 4, 18, "home cells");
  range(q.blocked, 0, 4, 18, "blocked cells");
  range(q.seal, 1, 10, 10, "seal pixels");
  range(q.haze, 4, 8, 26, "haze");
  if (mask(q.home) & mask(q.blocked)) throw Error("Blocked opening cell");
  if ((image(q.home)[3] & mask(q.seal)) === mask(q.seal))
    throw Error("Opening seal breach");
  if (!Array.isArray(q.cues)) throw Error("Invalid cues");
  let tick = 0;
  for (const c of q.cues) {
    fields(c, ["tick", "masks"], "cue");
    if (!Number.isInteger(c.tick) || c.tick <= tick || c.tick > q.haze.length)
      throw Error("Cue ticks must increase within the show");
    tick = c.tick;
    if (!Array.isArray(c.masks) || c.masks.length !== 3)
      throw Error("Three masks required");
    for (const [i, n] of [6, 6, 9].entries())
      range(
        c.masks[i],
        0,
        Infinity,
        n,
        "pixels at beat " + tick + " screen " + i,
      );
  }
}
function wall(previous: number[], current: number[]) {
  const a = image(previous)[3],
    b = image(current)[3],
    visible = bits(a | b);
  const labels = (pose: number[], pixel: number) =>
    pose.flatMap((v, i) => (rays[v][3] === pixel ? ["ABCD"[i]] : []));
  return {
    fresh: bits(b & ~a),
    retained: bits(a & ~b),
    shared: bits(a & b),
    visible,
    breach: score.seal.every((v) => visible.includes(v)),
    marks: visible.map((pixel) => ({
      pixel,
      previous: labels(previous, pixel),
      current: labels(current, pixel),
    })),
  };
}
export function analyse(s: Position) {
  const masks = project(s.cells),
    cue = score.cues.find((c) => c.tick === s.tick);
  const diffs =
    cue?.masks.map((m, i) => ({
      missing: m.filter((v) => !masks[i].includes(v)),
      extra: masks[i].filter((v) => !m.includes(v)),
    })) ?? [];
  const distance = diffs.map((d) => d.missing.length + d.extra.length);
  return {
    masks,
    diffs,
    distance,
    match: distance.every((d) => !d),
    next: score.cues.find((c) => c.tick > s.tick),
    wall: wall(s.tick === 0 ? [] : (s.previous ?? []), s.cells),
  };
}
function motion(a: number[], b: number[], blocked: number) {
  if (
    !Array.isArray(b) ||
    b.length !== a.length ||
    !b.every((v) => Number.isInteger(v) && v >= 0 && v < 18)
  )
    return "Target outside lattice or incorrect label count";
  let seen = 0,
    moved = 0;
  for (let i = 0; i < a.length; i++) {
    const v = b[i],
      bit = 1 << v;
    if (blocked & bit) return "Blocked cell";
    if (seen & bit) return "Collision at destination";
    seen |= bit;
    if (a[i] === v) continue;
    if (++moved > 2) return "More than two movers";
    if (distances[a[i]][v] !== 1) return "Non-unit move";
    // Unit grid edges have disjoint interiors except for reversal on one edge.
    for (let j = 0; j < i; j++)
      if (a[j] === v && b[j] === a[i]) return "Midpoint collision";
  }
  return null;
}
const movers = (a: number[], b: number[]) =>
  b.flatMap((v, i) => (v !== a[i] ? [i] : []));
const energy = (a: number[], b: number[]) =>
  b.reduce(
    (n, v, i) => n + (v === a[i] ? 0 : Math.abs(v - a[i]) === 9 ? 2 : 1),
    0,
  );
const lighting = (w: number, m: number, t: number) => ({
  contrast: 20 * bits(w).length,
  focus: 100 - 20 * m,
  haze: score.haze[t - 1],
});
const loss = (p: number) => Math.floor(1000 * (1 - p) + 0.5);
export function preview(s: Position, target: number[], stall = -1) {
  const base = { target, stall };
  const invalid = motion(s.cells, target, mask(score.blocked));
  if (invalid) return { ...base, frame: null, reason: invalid };
  const moving = movers(s.cells, target);
  const tick = s.tick + 1;
  if (tick > score.haze.length)
    return { ...base, frame: null, reason: "Show complete" };
  if (stall !== -1 && (s.fault || !moving.includes(stall)))
    return {
      ...base,
      frame: null,
      reason: s.fault ? "Stall already spent" : "Only a moving label may stall",
    };
  const actual = target.map((v, i) => (stall === i ? s.cells[i] : v));
  const features = lighting(
      image(actual)[3],
      moving.length - Number(stall !== -1),
      tick,
    ),
    p = probability(features);
  const next: Position = {
    tick,
    cells: actual,
    previous: s.cells,
    fault: s.fault || stall !== -1,
    energy: s.energy + energy(s.cells, target),
    loss: s.loss + loss(p),
  };
  const info = analyse(next);
  const reason =
    motion(s.cells, actual, mask(score.blocked)) ||
    (info.wall.breach
      ? "Seal breach"
      : !info.match
        ? "Cue mismatch"
        : tick === score.haze.length && !eq(actual, score.home)
          ? "Labels not home"
          : null);
  return {
    ...base,
    ...info,
    cells: actual,
    moving,
    features,
    p,
    frame: reason ? null : next,
    reason,
  };
}
export const inspect = (s: Position, target: number[], stall = -1) =>
  preview(s, target, stall).frame;
export function options(s: Position) {
  return targets(s.cells, mask(score.blocked)).filter((t) => inspect(s, t));
}
const neighbours = distances.map((row) => cells.filter((i) => row[i] === 1));
function targets(a: number[], blocked: number) {
  const out: number[][] = [a];
  for (let i = 0; i < a.length; i++)
    for (const u of neighbours[a[i]]) {
      if (blocked & (1 << u)) continue;
      const b = a.slice();
      b[i] = u;
      if (!motion(a, b, blocked)) out.push(b);
      for (let j = i + 1; j < a.length; j++)
        for (const v of neighbours[a[j]]) {
          const c = b.slice();
          c[j] = v;
          if (!motion(a, c, blocked)) out.push(c);
        }
    }
  return out;
}
type Pair = [number, number];
const compare = (a: number[], b: number[]) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
};
const signatures = (m: number[]) => m.slice(0, 3).join("/");
function catalogue() {
  const index = new Map<string, number[][]>();
  const a: number[] = [];
  const visit = (taken: number) => {
    if (a.length === score.home.length) {
      const k = signatures(image(a));
      if (!index.has(k)) index.set(k, []);
      index.get(k)!.push(a.slice());
      return;
    }
    for (const v of cells)
      if (!(taken & (1 << v))) {
        a.push(v);
        visit(taken | (1 << v));
        a.pop();
      }
  };
  visit(mask(score.blocked));
  return index;
}
type State = { cells: number[]; tick: number; fault: boolean };
type Edge = { target: number[]; stall: number; to?: string; reason?: string };
type Node = State & {
  bound?: number;
  target?: number[];
  value: Pair | null;
  edges: Edge[];
};
type Best = { target?: number[]; value: Pair };
const key = (s: State) =>
  s.tick + ":" + Number(s.fault) + ":" + s.cells.join(",");
const branch = (s: State, target: number[], stall: number): State => ({
  tick: s.tick + 1,
  fault: s.fault || stall !== -1,
  cells:
    stall === -1
      ? target
      : target.map((v, i) => (i === stall ? s.cells[i] : v)),
});
const outcomes = (s: State, t: number[]) =>
  s.fault ? [-1] : [-1, ...movers(s.cells, t)];
function engine(index: ReturnType<typeof catalogue>, feasibleOnly = false) {
  const H = score.haze.length,
    blocked = mask(score.blocked),
    seal = mask(score.seal);
  const cues = score.cues.map((c) => {
    const masks = c.masks.map(mask);
    return { ...c, masks, poses: index.get(signatures(masks)) ?? [] };
  });
  const at = Array.from({ length: H + 1 }, (_, i) =>
    cues.find((c) => c.tick === i),
  );
  const placements = cues.map((c) => ({
    tick: c.tick,
    occupied: new Set(c.poses.map(mask)).size,
    assignments: c.poses.length,
  }));
  const memo = new Map<string, Best | null>(),
    geometry = new Map<string, number[][]>();
  // All outcomes include full execution. Even that branch must pay this energy.
  const homeEnergy = (a: number[]) =>
    a.reduce(
      (e, v, i) =>
        e + distances[v][score.home[i]] + Number(v < 9 !== score.home[i] < 9),
      0,
    );
  const all = (s: State) => {
    const k = s.cells.join(",");
    if (!geometry.has(k))
      geometry.set(
        k,
        targets(s.cells, blocked).sort((a, b) => homeEnergy(a) - homeEnergy(b)),
      );
    return geometry.get(k)!;
  };
  function invalid(s: State, n: State) {
    if (new Set(n.cells).size !== n.cells.length) return "collision";
    const img = image(n.cells),
      cue = at[n.tick];
    if (((img[3] | image(s.cells)[3]) & seal) === seal) return "seal";
    if (cue && !cue.masks.every((m, i) => m === img[i])) return "cue";
    if (n.tick === H && !eq(n.cells, score.home)) return "home";
  }
  function reachable(a: number[], b: number[], steps: number) {
    let sum = 0;
    for (let i = 0; i < a.length; i++) {
      const d = distances[a[i]][b[i]];
      if (d > steps) return false;
      sum += d;
    }
    return sum <= 2 * steps;
  }
  function impossibleAt(s: State) {
    // On the path that has yet to stall, a necessary move at H could
    // always be cancelled. The H-1 pose on that path must already be home.
    const deadline = s.fault ? H : H - 1;
    if (!reachable(s.cells, score.home, Math.max(0, deadline - s.tick)))
      return H;
    for (const c of cues)
      if (
        c.tick > s.tick &&
        !c.poses.some(
          (a) =>
            reachable(s.cells, a, c.tick - s.tick) &&
            reachable(a, score.home, Math.max(0, deadline - c.tick)),
        )
      )
        return c.tick;
  }
  const costs = new Map<number, number>();
  function add(s: State, t: number[], n: State, p: Pair): Pair {
    const w = image(n.cells)[3],
      m = movers(s.cells, n.cells).length,
      k = w * 100 + n.tick * 10 + m;
    if (!costs.has(k)) costs.set(k, loss(probability(lighting(w, m, n.tick))));
    return [p[0] + energy(s.cells, t), p[1] + costs.get(k)!];
  }
  function evaluate(s: State, t: number[]): Pair | null {
    let worst: Pair = [0, 0];
    for (const stall of outcomes(s, t)) {
      const n = branch(s, t, stall);
      if (invalid(s, n)) return null;
      const future = search(n);
      if (!future) return null;
      const val = add(s, t, n, future.value);
      if (compare(val, worst) > 0) worst = val;
    }
    return worst;
  }
  function search(s: State): Best | null {
    const k = key(s);
    if (memo.has(k)) return memo.get(k)!;
    let best: Best | null = null;
    if (!impossibleAt(s)) {
      if (s.tick === H) best = { value: [0, 0] };
      else
        for (const target of all(s)) {
          if (
            best &&
            energy(s.cells, target) + homeEnergy(target) > best.value[0]
          )
            continue;
          const value = evaluate(s, target);
          if (
            value &&
            (!best ||
              compare(value, best.value) < 0 ||
              (compare(value, best.value) === 0 &&
                compare(target, best.target!) < 0))
          )
            best = { target, value };
          if (feasibleOnly && best) break;
        }
    }
    memo.set(k, best);
    return best;
  }
  function result(root: State) {
    const best = search(root);
    const geometric = root.tick === H ? [] : all(root);
    const alternatives = geometric.map((target) => ({
      target,
      value: evaluate(root, target),
    }));
    const nodes: Record<string, Node> = {};
    function prove(s: State) {
      const id = key(s);
      if (nodes[id]) return id;
      const b = search(s);
      const node: Node = (nodes[id] = {
        tick: s.tick,
        cells: s.cells,
        fault: s.fault,
        target: b?.target,
        value: b?.value ?? null,
        edges: [],
      });
      if (s.tick === H) return id;
      // Compact losing subtrees whose paths allowing a last-beat stall must miss a
      // mandatory image or home. The checker enumerates the entire image domain.
      if (!b && s.tick > root.tick && impossibleAt(s)) {
        node.bound = impossibleAt(s);
        return id;
      }
      for (const target of b ? [b.target!] : all(s)) {
        for (const stall of outcomes(s, target)) {
          const n = branch(s, target, stall);
          const reason = invalid(s, n);
          if (b || reason || !search(n)) {
            node.edges.push(
              reason
                ? { target, stall, reason }
                : { target, stall, to: prove(n) },
            );
            if (!b) break;
          }
        }
      }
      return id;
    }
    function follow(worst: boolean) {
      let s = root;
      const rows = [];
      let total: Pair = [0, 0];
      while (s.tick < H) {
        const b = search(s)!,
          target = b.target!;
        const stall = worst
          ? outcomes(s, target).find((i) => {
              const n = branch(s, target, i);
              return eq(add(s, target, n, search(n)!.value), b.value);
            })!
          : -1;
        const n = branch(s, target, stall);
        total = add(s, target, n, total);
        rows.push({ tick: n.tick, target, stall, cells: n.cells, cost: total });
        s = n;
      }
      return rows;
    }
    const certificate = { root: prove(root), nodes };
    const uninterruptedTrace = best ? follow(false) : [],
      worst = best ? follow(true) : [];
    return {
      plan: best
        ? { cost: best.value, path: uninterruptedTrace.map((r) => r.target) }
        : null,
      states: memo.size,
      geometric: geometric.length,
      targets: alternatives.filter((a) => a.value).map((a) => a.target),
      alternatives,
      certificate,
      placements,
      worst,
      uninterruptedTrace,
      uninterrupted: best ? (uninterruptedTrace.at(-1)?.cost ?? [0, 0]) : null,
      values: Object.fromEntries(
        [...memo].map(([k, v]) => [k, v?.value ?? null]),
      ),
    };
  }
  return { result, search };
}
export function solve(s: State) {
  const start = performance.now();
  validate(score);
  const answer = engine(catalogue()).result(s);
  return {
    ...answer,
    elapsedMs: performance.now() - start,
    peakKiB: process.resourceUsage().maxRSS,
    scoreTitle: score.title,
    modelVersion: model.version,
  };
}
export const recommend = solve;
export function repair(input: Score) {
  validate(input);
  return withScore(input, () => {
    const root = { cells: input.home, tick: 0, fault: false };
    const index = catalogue(),
      home = project(input.home).slice(0, 3);
    const first = targets(input.home, mask(input.blocked));
    const choices = input.cues.map((c) => {
      // Only signatures induced by actual sculptures can ever satisfy a cue.
      const candidates =
        c.tick >= input.haze.length - 1
          ? [home]
          : c.tick === 1
            ? first
                .filter((t) =>
                  outcomes(root, t).every((stall) => {
                    const actual = branch(root, t, stall).cells;
                    return (
                      !motion(root.cells, actual, mask(input.blocked)) &&
                      !wall(root.cells, actual).breach &&
                      signatures(image(actual)) === signatures(image(t))
                    );
                  }),
                )
                .map((t) => project(t).slice(0, 3))
            : [...index.values()].map((a) => project(a[0]).slice(0, 3));
      return candidates
        .map((masks) => ({
          cue: { tick: c.tick, masks },
          edits: masks.flatMap((m, i) =>
            bits(mask(m) ^ mask(c.masks[i])).map((v) => [c.tick, i, v]),
          ),
        }))
        .sort(
          (a, b) =>
            a.edits.length - b.edits.length ||
            compare(a.edits.flat(), b.edits.flat()),
        );
    });
    const q = { ...input, cues: [] as Cue[] };
    let tested = 0;
    let best: { score: Score; edits: number[][] } | undefined;
    const lower = choices.map((_, i) =>
      choices.slice(i + 1).reduce((n, a) => n + a[0].edits.length, 0),
    );
    // A feasible prefix with later cues removed is necessary for every extension.
    function visit(i: number, edits: number[][]) {
      if (i === choices.length) {
        if (
          !best ||
          edits.length < best.edits.length ||
          compare(edits.flat(), best.edits.flat()) < 0
        )
          best = { score: structuredClone(q), edits };
        return;
      }
      for (const c of choices[i]) {
        if (
          best &&
          edits.length + c.edits.length + lower[i] > best.edits.length
        )
          break;
        q.cues.push(c.cue);
        tested++;
        if (withScore(q, () => engine(index, true).search(root)))
          visit(i + 1, edits.concat(c.edits));
        q.cues.pop();
      }
    }
    visit(0, []);
    if (!best) throw Error("No feasible revision");
    return { ...best, tested };
  });
}
export function greedy() {
  const index = catalogue();
  let state: Position = {
    cells: score.home,
    tick: 0,
    fault: false,
    energy: 0,
    loss: 0,
  };
  const trace = [];
  while (state.tick < score.haze.length) {
    const cue = score.cues.find((c) => c.tick > state.tick);
    const poses = cue
      ? (index.get(signatures(cue.masks.map(mask))) ?? [])
      : [score.home];
    const choices = options(state)
      .map((target) => ({
        target,
        distance: Math.min(
          ...poses.map((a) =>
            a.reduce((n, v, i) => n + distances[v][target[i]], 0),
          ),
        ),
      }))
      .sort((a, b) => a.distance - b.distance || compare(a.target, b.target));
    if (!choices.length || !poses.length)
      return { trace, failedAt: state.tick + 1 };
    trace.push(choices[0]);
    state = inspect(state, choices[0].target)!;
  }
  return { trace, cost: [state.energy, state.loss] };
}
