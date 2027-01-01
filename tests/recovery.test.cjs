const { test } = require("node:test"),
  assert = require("node:assert/strict");
const { replay } = require("../dist/audit"),
  { opening, decide } = require("../dist/show");
const score = {
  title: "Receipt test",
  home: [0, 2],
  blocked: [],
  seal: [9],
  haze: [1, 1, 1, 1],
  cues: [],
};
function history() {
  const start = opening(score, { version: "fixed", constant: 0.5 });
  let state = start;
  const rows = [
    { action: "open" },
    { action: "queue", target: [3, 2] },
    { action: "record", stall: 0 },
  ].map((input, i) => {
    const command = { ...input, key: "key-" + i, version: i },
      actor = i === 2 ? "operator" : "director";
    state = decide(state, command, actor);
    return {
      command,
      snapshot: state,
      version: i + 1,
      actor,
      show: "new",
      key: command.key,
    };
  });
  return { rows, start };
}
test("independent replay accepts a safe alternative and charges once", () => {
  const { rows, start } = history(),
    s = replay(rows, start, 3, true);
  assert.deepEqual(
    [s.preferred, s.energy, s.loss, s.fault],
    [false, 1, 500, true],
  );
});
test("independent replay detects forged preference at reservation", () => {
  const { rows, start } = history();
  rows[1].snapshot.preferred = true;
  assert.throws(() => replay(rows, start, 3, true), /Version 2 .*preferred/);
});
test("independent replay ignores later data at a pending cutoff", () => {
  const { rows, start } = history();
  rows[2] = null;
  assert.deepEqual(replay(rows, start, 2, true).pending, [3, 2]);
});
test("independent replay rejects duplicate command identity", () => {
  const { rows, start } = history();
  rows[1].key = rows[1].command.key = rows[0].key;
  assert.throws(() => replay(rows, start, 3, true), /Version 2 .*duplicate/);
});
