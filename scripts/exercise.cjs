// Only run on a disposable Compose deployment, no other users.
const { execFileSync } = require("node:child_process"),
  { login } = require("./rehearsal.cjs"),
  assert = require("node:assert/strict"),
  fs = require("node:fs");
const dc = (...args) =>
  execFileSync("docker", ["compose", ...args], { encoding: "utf8" }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pub = require("../evidence/premiere.json")[0].show;
const id = "cache-" + Date.now();
async function run() {
  const token = await login("director");
  const data = [];
  async function send(show = id, body) {
    const start = performance.now();
    const r = await fetch(process.env.BASE_URL + "/api/show/" + show, {
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      method: body ? "POST" : "GET",
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10000),
    });
    const text = await r.text();
    let value = {};
    try {
      value = JSON.parse(text);
    } catch {}
    const { version, phase, cells } = value;
    const row = {
      show,
      at: new Date().toISOString(),
      ms: performance.now() - start,
      status: r.status,
      node: r.headers.get("x-node"),
      cache: r.headers.get("x-cache"),
      request: r.headers.get("x-request-id"),
      version,
      phase,
      cells,
    };
    data.push(row);
    return row;
  }
  try {
    assert.equal((await send()).cache, "miss");
    assert.equal((await send()).cache, "hit");
    assert.equal(
      (await send(id, { action: "open", version: 0, key: "open" })).version,
      1,
    );
    assert.equal((await send()).version, 1);
    const seen = new Set();
    for (let i = 0; i < 15 && seen.size < 2; i++) {
      const r = await send(pub + "?at=19");
      assert.equal(r.phase, "Published");
      seen.add(r.node);
    }
    assert.equal(seen.size, 2);
    const old = dc("ps", "-q", "east");
    dc("up", "-d", "--force-recreate", "--wait", "--no-deps", "east");
    assert.notEqual(dc("ps", "-q", "east"), old);
    let restored = false;
    for (let i = 0; i < 40 && !restored; i++) {
      const r = await send(pub + "?at=19");
      restored = r.node === "east" && r.phase === "Published";
      if (!restored) await sleep(400);
    }
    assert(restored);
    try {
      dc("stop", "cache");
      await sleep(500);
      assert.equal((await send()).cache, "fallback");
      assert.equal(
        (
          await send(id + "-offline", {
            action: "open",
            version: 0,
            key: "open",
          })
        ).version,
        1,
      );
      assert.equal((await send(id + "-offline")).version, 1);
    } finally {
      dc("up", "-d", "--wait", "cache");
    }
    try {
      dc("stop", "db");
      const outage = await send();
      assert.equal(outage.status, 503);
    } finally {
      dc("up", "-d", "--wait", "db");
    }
    await sleep(1500);
    assert.equal((await send()).version, 1);
    assert.equal((await send(pub + "?at=2")).phase, "Pending");
    assert.equal((await send(pub)).phase, "Published");
    console.log(
      "PASS cache miss, hit, commit, pins, replacement, Redis outage, DB outage and recovery",
    );
  } finally {
    fs.writeFileSync("evidence/exercise.json", JSON.stringify(data, null, 2));
  }
}
run();
