const { test } = require("node:test");
const assert = require("node:assert/strict");
const { login } = require("../scripts/rehearsal.cjs");
const { replay } = require("../dist/audit");
const { opening } = require("../dist/show");
const base = process.env.BASE_URL;
const id = "test-" + Date.now();
const path = "/api/show/" + id;
const command = (action, version, fields = {}) => ({
  action,
  version,
  key: crypto.randomUUID(),
  ...fields,
});
async function send(token, path, input, expected = 200) {
  const r = await fetch(base + path, {
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    method: input ? "POST" : "GET",
    body: input && JSON.stringify(input),
  });
  const body = await r.json();
  assert.ok(r.headers.get("X-Request-Id"));
  if (expected)
    assert.equal(r.status, expected, JSON.stringify(body).slice(0, 300));
  return {
    body,
    status: r.status,
    node: r.headers.get("X-Node"),
    cache: r.headers.get("X-Cache"),
  };
}
test("HTTP contract (set BASE_URL to run)", { skip: !base }, async (t) => {
  const [d, o, c] = await Promise.all(
    ["director", "operator", "critic"].map(login),
  );
  const open = command("open", 0, { evidence: "private rehearsal" });
  await t.test("requires session", () => send("", path, null, 401));
  await t.test("requires director", () => send(c, path, open, 403));
  await t.test("rejects unknown evidence fields", () =>
    send(d, path, { ...open, other: 1 }, 400),
  );
  await t.test("rejects misplaced stall", () =>
    send(d, path, { ...open, stall: -1 }, 400),
  );
  await t.test("rejects null optional", () =>
    send(d, path, { ...open, score: null }, 400),
  );
  await t.test("zero history survives refusals", async () =>
    assert.deepEqual((await send(c, path + "/events")).body, []),
  );
  await t.test("simultaneous first decisions", async () => {
    const responses = await Promise.all(
      [open, command("open", 0)].map((cmd) =>
        send(d, path + "-race", cmd, null),
      ),
    );
    assert.deepEqual(responses.map((r) => r.status).sort(), [201, 409]);
  });
  const script = (await send(c, path)).body.score;
  await t.test("rejects surplus solve fields", () =>
    send(c, "/api/solve", { score: script, version: 0 }, 400),
  );
  await t.test("rejects nonboolean repair", () =>
    send(c, "/api/solve", { score: script, repair: "true" }, 400),
  );
  await t.test("rejects duplicate cue pixel", () =>
    send(
      c,
      "/api/solve",
      { score: { ...script, cues: [{ tick: 1, masks: [[1, 1], [], []] }] } },
      400,
    ),
  );
  await t.test("impossible cue reaches analysis", async () => {
    const impossible = { ...script, cues: [{ tick: 1, masks: [[], [], []] }] };
    const result = await send(c, "/api/solve", { score: impossible }, 201);
    assert.equal(result.body.plan, null);
    await send(d, path, command("open", 0, { score: impossible }), 409);
    assert.equal((await send(o, path)).body.version, 0);
  });
  const original = await send(d, path, open, 201);
  await t.test("evidence identity", () =>
    send(d, path, { ...open, evidence: "changed" }, 409),
  );
  const analysis = (await send(c, path + "/plan")).body;
  const target = analysis.plan.path[0];
  await t.test("versioned planner", () => {
    assert.equal(analysis.version, 1);
    assert.ok(analysis.geometric >= analysis.targets.length);
  });
  await t.test("private check leaves Live untouched", async () => {
    assert.equal(
      (await send(o, path + "/check", { target, stall: -1 }, 201)).body
        .guaranteed,
      true,
    );
    assert.equal((await send(c, path)).body.phase, "Live");
  });
  const q = command("queue", 1, { target });
  await t.test("missing target", () => send(d, path, command("queue", 1), 400));
  await t.test("competing queues serialize", async () => {
    const response = await Promise.all(
      [q, { ...q, key: "competing" }].map((v) => send(d, path, v, null)),
    );
    assert.deepEqual(response.map((r) => r.status).sort(), [201, 409]);
  });
  await t.test("retry returns historical response", async () =>
    assert.deepEqual((await send(d, path, open, 201)).body, original.body),
  );
  await t.test("future version", () => send(d, path + "?at=3", null, 400));
  await t.test("pending operator duty", () =>
    send(d, path, command("record", 2, { stall: -1 }), 403),
  );
  const record = command("record", 2, { stall: -1, key: open.key });
  await t.test("same key in operator scope", async () =>
    assert.equal((await send(o, path, record, 201)).body.tick, 1),
  );
  await t.test("changed outcome under old key", () =>
    send(o, path, { ...record, stall: 0 }, 409),
  );
  await t.test("pinned view after Live", async () => {
    assert.equal((await send(d, path)).body.phase, "Live");
    const held = await send(c, path + "?at=2");
    assert.deepEqual(held.body.pending, target);
    const repeat = await send(o, path + "?at=2");
    assert.deepEqual(repeat.body, held.body);
    if (process.env.EXPECT_REDIS) assert.equal(repeat.cache, "hit");
  });
  const rows = (await send(c, path + "/events")).body;
  const start = {
    ...opening(rows[0].snapshot.score, rows[0].snapshot.model),
    release: rows[0].snapshot.release,
  };
  await t.test("replay without future", () =>
    assert.deepEqual(replay(rows.slice(0, 2), start), rows[1].snapshot),
  );
  await t.test("replay earliest discrepancy", () => {
    const tampered = structuredClone(rows);
    tampered[1].snapshot.energy++;
    tampered[2].snapshot.tick++;
    assert.throws(() => replay(tampered, start), /Version 2/);
  });
  await t.test("shared logout", async () => {
    await send(c, "/api/logout", {}, 201);
    await send(c, path, null, 401);
  });
});
