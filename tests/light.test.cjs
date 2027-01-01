const test = require("node:test"),
  assert = require("node:assert/strict");
const { selection, evaluation, model } = require("../data/calibration-v2.json");
const { probability } = require("../dist/stage");
for (const [split, t, n] of [
  ["validation", selection, 300],
  ["test", evaluation, 1000],
]) {
  test(split + " bands cover every row", () => {
    for (const r of Object.values(t)) {
      assert.equal(r.bands.length, 5);
      assert.equal(
        r.bands.reduce((s, v) => s + v.n, 0),
        n,
      );
      assert(
        r.bands.every(
          (b) => b.n > 0 || (b.predicted === null && b.observed === null),
        ),
      );
    }
  });
}
test("selected by held-out sessions", () =>
  assert.equal(
    selection.logistic.mse,
    Math.min(...Object.values(selection).map((r) => r.mse)),
  ));
test("independent mean squared probability error", () => {
  const rows = require("../data/studio.json").filter((x) => x.batch >= 91);
  assert.equal(model.trainingRows, 1500);
  assert(
    Math.abs(
      rows.reduce((a, r) => a + (r.visible - probability(r)) ** 2, 0) /
        rows.length -
        evaluation.logistic.mse,
    ) < 1e-12,
  );
});
