// Standalone checker. No dependency on the search engine or its transition rules.
type Script = {
  home: number[];
  blocked: number[];
  seal: number[];
  haze: number[];
  cues: { tick: number; masks: number[][] }[];
};
type Pose = { cells: number[]; tick: number; fault: boolean };
type Cost = [number, number];
const same = (a: number[], b: number[]) =>
  Array.isArray(a) && a.length === b.length && b.every((v, i) => a[i] === v);
const xyz = (cell: number) => [
  cell % 3,
  Math.trunc(cell / 3) % 3,
  cell >= 9 ? 1 : 0,
];
const salt = (a: number[]) => a.map(xyz).map(([x, y, z]) => x + y + z * 5);
const greater = (a: Cost, b: Cost) =>
  a[0] > b[0] || (a[0] === b[0] && a[1] > b[1]);
const plus = (a: Cost, b: Cost): Cost => [a[0] + b[0], a[1] + b[1]];
function legal(q: Script, a: number[], b: number[]) {
  if (
    !Array.isArray(b) ||
    b.length !== a.length ||
    new Set(b).size !== b.length ||
    b.filter((p, i) => p !== a[i]).length > 2
  )
    return false;
  const seen = new Set<string>();
  for (let i = 0; i < a.length; i++) {
    if (
      !Number.isInteger(b[i]) ||
      b[i] < 0 ||
      b[i] >= 18 ||
      q.blocked.includes(b[i])
    )
      return false;
    const src = xyz(a[i]),
      dest = xyz(b[i]);
    if (src.reduce((s, v, j) => s + Math.abs(v - dest[j]), 0) > 1) return false;
    // In one unit of time the only possible interior contact of these edges is at t=1/2.
    const mid = src.map((v, j) => v + dest[j]).join();
    if (seen.has(mid)) return false;
    seen.add(mid);
  }
  return true;
}
function list(q: Script, s: Pose) {
  const out: number[][] = [];
  function go(b: number[], moves: number) {
    const i = b.length;
    if (i === s.cells.length) {
      if (legal(q, s.cells, b)) out.push(b);
      return;
    }
    const start = xyz(s.cells[i]);
    for (let d = 0; d < 18; d++) {
      const n = moves + Number(s.cells[i] !== d);
      if (
        n > 2 ||
        xyz(d).reduce((sum, v, j) => sum + Math.abs(v - start[j]), 0) > 1
      )
        continue;
      go([...b, d], n);
    }
  }
  go([], 0);
  return out;
}
const choices = (s: Pose, target: number[]) =>
  s.fault
    ? [-1]
    : [-1, ...s.cells.flatMap((c, i) => (c === target[i] ? [] : [i]))];
export function auditStep(
  q: Script,
  m: any,
  s: Pose,
  t: number[],
  stall: number,
) {
  if (!legal(q, s.cells, t) || !choices(s, t).includes(stall))
    throw Error("Illegal instruction or receipt");
  const cells = t.slice();
  if (stall >= 0) cells[stall] = s.cells[stall];
  const tick = s.tick + 1,
    fault = s.fault || stall >= 0;
  if (tick > q.haze.length) throw Error("Beyond curtain");
  if (!legal(q, s.cells, cells)) return "collision";
  const wall = new Set(salt(cells)),
    both = new Set([...wall, ...salt(s.cells)]);
  if (q.seal.every((p) => both.has(p))) return "seal";
  const cue = q.cues.find((c) => c.tick === tick);
  if (cue) {
    const shadows = cells
      .map(xyz)
      .map(([x, y, z]) => [x + z * 3, y + z * 3, x + y * 3]);
    for (let i = 0; i < 3; i++) {
      const seen = new Set(shadows.map((v) => v[i]));
      if (
        cue.masks[i].length !== seen.size ||
        cue.masks[i].some((p) => !seen.has(p))
      )
        return "cue";
    }
  }
  if (tick === q.haze.length && !same(cells, q.home)) return "home";
  let energy = 0,
    movers = 0;
  for (let i = 0; i < t.length; i++) {
    if (t[i] !== s.cells[i])
      energy += xyz(t[i])[2] === xyz(s.cells[i])[2] ? 1 : 2;
    if (cells[i] !== s.cells[i]) movers++;
  }
  const w = m.w;
  const p =
    m.constant ??
    1 /
      (1 +
        Math.exp(
          -(
            w[0] +
            w[1] * ((20 * wall.size) / 100) +
            w[2] * ((100 - 20 * movers) / 100) +
            w[3] * (q.haze[tick - 1] / 25)
          ),
        ));
  if (!(p >= 0 && p <= 1)) throw Error("Invalid light");
  const cost: Cost = [energy, Math.round(1000 * (1 - p))];
  return { cells, tick, fault, cost };
}
export function verify(
  q: Script,
  m: any,
  cert: any,
  root: Pose = { cells: q.home, tick: 0, fault: false },
) {
  if (
    !legal(q, q.home, q.home) ||
    q.seal.every((p) => salt(q.home).includes(p))
  )
    throw Error("Invalid opening");
  const domains = new Map<number, number[][]>();
  // Independently test a universally losing continuation. Allow a last-beat stall. We cannot visit any matching pose and return, even ignoring obstacles.
  function impossible(s: Pose, t: number) {
    if (!Number.isInteger(t) || t <= s.tick || t > q.haze.length) return false;
    function enough(a: number[], b: number[], steps: number) {
      const ds = a.map((v, i) =>
        xyz(v).reduce((n, x, j) => n + Math.abs(x - xyz(b[i])[j]), 0),
      );
      return (
        Math.max(...ds) <= steps && ds.reduce((u, v) => u + v, 0) <= steps * 2
      );
    }
    // Consume no stall before closing. If one remains, closure must
    // already hold before the final instruction, or stall a returning cube.
    const budget = (beat: number) =>
      Math.max(0, q.haze.length - beat - Number(!s.fault));
    if (t === q.haze.length && !enough(s.cells, q.home, budget(s.tick)))
      return true;
    const cue = q.cues.find((c) => c.tick === t);
    if (!cue) return false;
    if (!domains.has(t)) {
      const domain: number[][] = [];
      function enumerate(a: number[]) {
        if (a.length === q.home.length) {
          const casts = a
            .map(xyz)
            .map(([x, y, z]) => [x + 3 * z, y + 3 * z, x + 3 * y]);
          if (
            cue!.masks.every((pixels, i) => {
              const seen = new Set(casts.map((v) => v[i]));
              return (
                seen.size === pixels.length && pixels.every((p) => seen.has(p))
              );
            })
          )
            domain.push(a);
          return;
        }
        for (let v = 0; v < 18; v++)
          if (!q.blocked.includes(v) && !a.includes(v)) enumerate([...a, v]);
      }
      enumerate([]);
      domains.set(t, domain);
    }
    return !domains
      .get(t)!
      .some(
        (b) => enough(s.cells, b, t - s.tick) && enough(b, q.home, budget(t)),
      );
  }
  const done = new Set<string>(),
    active = new Set<string>();
  function visit(id: string, s: Pose, winning: boolean): Cost | null {
    function fail(reason: string): never {
      throw Error(id + ": " + reason);
    }
    if (typeof id !== "string" || !Object.hasOwn(cert.nodes, id))
      fail("missing node");
    if (active.has(id)) fail("cycle");
    const n = cert.nodes[id];
    if (n.tick !== s.tick || !same(n.cells, s.cells) || n.fault !== s.fault)
      fail("state mismatch");
    if (winning !== (n.value !== null)) fail("success claim");
    if (done.has(id)) return n.value;
    active.add(id);
    if (!Array.isArray(n.edges)) fail("missing edges");
    let worst: Cost = [0, 0];
    if (s.tick === q.haze.length) {
      if (
        !winning ||
        n.edges.length ||
        n.target !== undefined ||
        !same(s.cells, q.home)
      )
        fail("bad closing");
    } else if (n.bound !== undefined) {
      if (
        winning ||
        n.target !== undefined ||
        n.edges.length ||
        !impossible(s, n.bound)
      )
        fail("invalid universal bound");
    } else {
      if (winning && !legal(q, s.cells, n.target)) fail("illegal target");
      if (!winning && n.target !== undefined) fail("choice at losing node");
      const required = winning
        ? choices(s, n.target).map((stall) => ({ target: n.target, stall }))
        : list(q, s).map((target) => ({ target, stall: undefined }));
      if (n.edges.length !== required.length) fail("branch count");
      for (const { target, stall } of required) {
        const e = n.edges.find(
          (e: any) =>
            same(e.target, target) &&
            (stall === undefined || e.stall === stall),
        );
        if (!e) fail("missing branch " + target + " / " + stall);
        const step = auditStep(q, m, s, target, e.stall);
        if (typeof step === "string") {
          if (winning || e.reason !== step || e.to !== undefined)
            fail("violation " + step);
        } else {
          if (e.reason !== undefined) fail("spurious violation");
          const future = visit(e.to, step, winning);
          if (future) {
            const cost = plus(step.cost, future);
            if (greater(cost, worst)) worst = cost;
          }
        }
      }
    }
    if (winning && !same(n.value, worst))
      fail("incorrect value, expected " + worst);
    done.add(id);
    active.delete(id);
    return winning ? worst : null;
  }
  const cost = visit(cert.root, root, cert.nodes[cert.root]?.value !== null);
  if (Object.keys(cert.nodes).length !== done.size)
    throw Error("Unreachable claims");
  return { cost, verified: done.size, feasible: cost !== null };
}
// Exhaustive label-ordered reference. No cue-distance or return pruning.
export function exhaust(q: Script, m: any) {
  type Best = { cost: Cost; target: number[] };
  const memo = new Map<string, Best | null>();
  function evaluate(s: Pose): Best | null {
    if (s.tick === q.haze.length)
      return same(s.cells, q.home) ? { cost: [0, 0], target: [] } : null;
    const key = [s.tick, s.fault, ...s.cells].join();
    if (memo.has(key)) return memo.get(key)!;
    let best: Best | null = null;
    attempt: for (const target of list(q, s)) {
      let cost: Cost = [0, 0];
      for (const stall of choices(s, target)) {
        const step = auditStep(q, m, s, target, stall);
        if (typeof step === "string") continue attempt;
        const tail = evaluate(step);
        if (!tail) continue attempt;
        const sum = plus(step.cost, tail.cost);
        if (greater(sum, cost)) cost = sum;
      }
      if (!best || greater(best.cost, cost)) best = { cost, target };
    }
    memo.set(key, best);
    return best;
  }
  return { evaluate, memo };
}
export function oracle(
  q: Script,
  m: any,
  initial: Pose = { tick: 0, cells: q.home, fault: false },
) {
  return exhaust(q, m).evaluate(initial);
}
export function verifyOptimal(q: Script, m: any, certificate: any) {
  const checked = verify(q, m, certificate);
  const { evaluate, memo } = exhaust(q, m);
  const initial = evaluate({ tick: 0, cells: q.home, fault: false });
  if (Boolean(initial) !== checked.feasible)
    throw Error("Feasibility disagrees with exhaustive search");
  if (initial) {
    for (const id of Object.keys(certificate.nodes)) {
      const n = certificate.nodes[id],
        best = evaluate(n);
      if (
        !best ||
        !same(n.value, best.cost) ||
        !same(n.target ?? [], best.target)
      )
        throw Error(id + ": legal but not preferred");
    }
  }
  return { ...checked, exhaustiveStates: memo.size, preferred: initial };
}
// Independent lower bound for scores containing a cue at beat one. Any
// global repair must at least permit one shared first image on every outcome.
export function openingBound(q: Script, m: any) {
  const s = { cells: q.home, tick: 0, fault: false };
  const c = q.cues.find((c) => c.tick === 1);
  if (!c) throw Error("Expected first-beat cue");
  const edits: number[][][] = [];
  attempt: for (const t of list(q, s)) {
    const rays = t
      .map(xyz)
      .map(([x, y, z]) => [x + 3 * z, y + 3 * z, x + 3 * y]);
    const masks = [0, 1, 2].map((k) => [...new Set(rays.map((r) => r[k]))]);
    const candidate = { ...q, cues: [{ tick: 1, masks }] };
    for (const stall of choices(s, t)) {
      if (typeof auditStep(candidate, m, s, t, stall) === "string")
        continue attempt;
    }
    const delta: number[][] = [];
    for (let i = 0; i < 3; i++)
      for (let p = 0; p < (i === 2 ? 9 : 6); p++)
        if (masks[i].includes(p) !== c.masks[i].includes(p))
          delta.push([1, i, p]);
    edits.push(delta);
  }
  return edits.sort(
    (a, b) =>
      a.length - b.length || a.flat().join().localeCompare(b.flat().join()),
  )[0];
}
