const rows = require("../data/studio.json"),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const fit = rows.filter((r) => r.batch <= 75),
  dev = rows.filter((r) => r.batch > 75 && r.batch <= 90),
  test = rows.filter((r) => r.batch > 90);
for (let i = 1; i <= 140; i++)
  assert.equal(rows.filter((r) => r.batch === i).length, 20);
assert.equal(rows.length, 2800);
const avg = (a) => a.reduce((n, v) => n + v, 0) / a.length;
const rate = (a) => avg(a.map((r) => r.visible));
const features = (r) => [1, r.contrast / 100, r.focus / 100, r.haze / 25];
const w = [0, 0, 0, 0];
const logistic = (r) =>
  1 / (1 + Math.exp(-features(r).reduce((n, v, i) => n + w[i] * v, 0)));
// Full batch ascent on mean Bernoulli log likelihood
for (let k = 0; k < 1500; k++) {
  const g = [0, 0, 0, 0];
  for (const r of fit) {
    const d = r.visible - logistic(r);
    features(r).forEach((v, i) => (g[i] += v * d));
  }
  g.forEach((v, i) => (w[i] += v / fit.length));
}
function assess(rows, predict) {
  const bins = Array.from({ length: 5 }, () => []);
  const mse = avg(
    rows.map((r) => {
      const p = predict(r);
      bins[Math.min(4, Math.floor(p * 5))].push({ p, y: r.visible });
      return (p - r.visible) ** 2;
    }),
  );
  return {
    n: rows.length,
    mse,
    bands: bins.map((b, i) => ({
      interval: "[" + i / 5 + "," + (i + 1) / 5 + (i === 4 ? "]" : ")"),
      n: b.length,
      predicted: b.length ? avg(b.map((s) => s.p)) : null,
      observed: b.length ? avg(b.map((s) => s.y)) : null,
    })),
  };
}
const prevalence = rate(fit),
  low = rate(fit.filter((r) => r.haze < 13)),
  high = rate(fit.filter((r) => r.haze >= 13));
const methods = {
  prevalence: () => prevalence,
  logistic,
  hazeStump: (r) => (r.haze < 13 ? low : high),
};
const compare = (set) =>
  Object.fromEntries(
    Object.entries(methods).map(([k, f]) => [k, assess(set, f)]),
  );
const selection = compare(dev);
const winner = Object.keys(methods).sort(
  (a, b) => selection[a].mse - selection[b].mse,
)[0];
assert.equal(
  winner,
  "logistic",
  "reassess model adapter following change in selection",
);
const evaluation = compare(test);
const sessions = Array.from({ length: 50 }, (_, i) => ({
  batch: 91 + i,
  ...assess(
    test.filter((r) => r.batch === 91 + i),
    logistic,
  ),
})).sort((a, b) => b.mse - a.mse);
const poor = test.filter((r) => r.batch === sessions[0].batch);
const model = {
  version: "logit-2",
  w,
  trainingRows: fit.length,
  features: ["1", "contrast/100", "focus/100", "haze/25"],
};
const report = {
  model,
  prevalence,
  low,
  high,
  selection,
  winner,
  evaluation,
  poor: {
    ...sessions[0],
    predicted: avg(poor.map(logistic)),
    observed: rate(poor),
    largestErrors: poor
      .map((r) => ({ ...r, p: logistic(r) }))
      .sort((a, b) => Math.abs(b.p - b.visible) - Math.abs(a.p - a.visible))
      .slice(0, 4),
  },
};
for (const [file, v] of Object.entries({ model, "calibration-v2": report }))
  fs.writeFileSync("data/" + file + ".json", JSON.stringify(v, null, 2) + "\n");
console.log(winner, evaluation[winner].mse, report.poor);
