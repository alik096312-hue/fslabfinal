const { field, login, request } = require("./rehearsal.cjs"),
  assert = require("node:assert/strict");
async function smoke() {
  const expected = process.env.RELEASE_ID;
  const health = await request("health", "");
  if (expected) assert.equal(health.release, expected);
  const critic = await login("critic");
  if (process.env.CHECK_SHOW) {
    const previous = await request(
      "api/show/" + process.env.CHECK_SHOW,
      critic,
    );
    assert.equal(previous.phase, "Published");
    const events = await request(
      "api/show/" + process.env.CHECK_SHOW + "/events",
      critic,
    );
    assert.equal(previous.version, events.length);
    assert.deepEqual(events.at(-1).response, previous);
    console.log(
      "Verified previous publication",
      process.env.CHECK_SHOW,
      previous.version,
    );
  }
  if (process.env.CHECK_ONLY) return;
  const id = "smoke-" + Date.now();
  const rows = await field(require("../data/premiere.json"), id);
  const last = rows.at(-1).snapshot;
  assert.equal(last.phase, "Published");
  assert.equal(last.release, health.release);
  console.log(
    JSON.stringify({
      release: last.release,
      model: last.model.version,
      id,
      version: last.version,
      energy: last.energy,
      loss: last.loss,
    }),
  );
  if (process.env.RECORD_SHOW)
    require("node:fs").writeFileSync(process.env.RECORD_SHOW, id);
}
smoke();
