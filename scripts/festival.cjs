const { login, request } = require("./rehearsal.cjs");
const assert = require("node:assert/strict"),
  fs = require("node:fs");
const { verify } = require("../dist/verify");
const { replay } = require("../dist/audit");
const { opening } = require("../dist/show");
const { project, withScore, preview } = require("../dist/stage");
const save = (name, v) =>
  fs.writeFileSync("evidence/" + name + ".json", JSON.stringify(v, null, 2));
async function run(name) {
  const desk = {};
  for (const role of ["director", "operator", "critic"])
    desk[role] = await login(role);
  const id = name + "-" + Date.now(),
    path = "api/show/" + id;
  const get = (suffix = "") => request(path + suffix, desk.critic);
  const initial = await get();
  const { score, model } = initial;
  assert.deepEqual(
    score,
    require("../data/" + (name === "encore" ? "tide" : "orbit") + ".json"),
  );
  const start = await get("/plan");
  const proof = verify(score, model, start.certificate);
  assert(proof.feasible);
  const preferred = name === "preferred";
  const commands = preferred
    ? [
        { action: "open" },
        ...start.worst.flatMap((r) => [
          { action: "queue", target: r.target },
          { action: "record", stall: r.stall },
        ]),
        { action: "submit" },
        { action: "publish" },
      ]
    : require("../data/" + name + ".json");
  let state = initial,
    full = opening(score, model),
    divergence = null,
    reunion = null;
  const frames = [],
    checks = [];
  for (const [i, cmd] of commands.entries()) {
    let details = {};
    if (cmd.action === "queue") {
      const p = await get("/plan");
      assert(p.targets.some((t) => String(t) === String(cmd.target)));
      details = {
        preferred: p.plan.path[0],
        cost: p.plan.cost,
        guaranteed: p.targets.length,
        geometric: p.geometric,
      };
    }
    if (cmd.action === "record") {
      const frame = await request(path + "/check", desk.operator, {
        target: state.pending,
        stall: cmd.stall,
      });
      const { contrast, focus, haze } = frame.features;
      const [a, b, c, d] = model.w;
      const offline =
        1 /
        (1 +
          Math.exp(
            -(a + (b * contrast) / 100 + (c * focus) / 100 + (d * haze) / 25),
          ));
      assert(Math.abs(offline - frame.p) < 1e-12);
      checks.push({
        tick: state.tick + 1,
        offline,
        service: frame.p,
        features: frame.features,
      });
      if (full)
        full = withScore(
          score,
          () => preview(full, state.pending, -1).frame,
          model,
        );
      details = {
        planned: state.pending,
        full: full?.cells,
        fullFault: full?.fault,
      };
    }
    const actor =
      cmd.action === "publish"
        ? "critic"
        : cmd.action === "record"
          ? "operator"
          : "director";
    state = await request(path, desk[actor], {
      ...cmd,
      key: "beat-" + i,
      version: i,
    });
    if (cmd.action === "record" && full) {
      if (!divergence && String(state.cells) !== String(full.cells))
        divergence = state.tick;
      if (divergence && !reunion && String(state.cells) === String(full.cells))
        reunion = state.tick;
    }
    const {
      version,
      phase,
      tick,
      cells,
      previous,
      fault,
      energy,
      loss,
      masks,
      wall,
      pending,
    } = state;
    assert.deepEqual(masks, project(cells));
    frames.push({
      version,
      phase,
      tick,
      cells,
      previous,
      fault,
      energy,
      loss,
      masks,
      wall,
      pending,
      ...details,
    });
  }
  assert.equal(state.phase, "Published");
  assert.deepEqual(await get(), state);
  const rows = await get("/events");
  const root = { ...opening(score, model), release: initial.release };
  assert.deepEqual(replay(rows, root), rows.at(-1).snapshot);
  const altered = structuredClone(rows);
  altered[2].snapshot.energy++;
  assert.throws(() => replay(altered, root), /Version 3/);
  save(name, rows);
  save(name + "-report", {
    id,
    score,
    model,
    release: state.release,
    proof,
    preferred: state.preferred,
    divergence,
    reunion,
    checks,
    frames,
  });
  save(name + "-policy", { score, model, ...start });
  console.log(
    id,
    state.release,
    state.phase,
    state.version,
    state.energy,
    state.loss,
    { divergence, reunion, preferred: state.preferred },
  );
}
fs.mkdirSync("evidence", { recursive: true });
run(process.argv[2] || "premiere");
