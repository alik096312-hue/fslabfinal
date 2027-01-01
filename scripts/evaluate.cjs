const { probability, solve, withScore } = require("../dist/stage");
const {
  model,
  selection,
  evaluation,
  poor,
  prevalence,
} = require("../data/calibration-v2.json");
const rows = require("../data/studio.json");
const assert = require("node:assert/strict");
const score = require("../data/orbit.json");
const maxError = Math.max(
  ...rows.map(({ contrast, focus, haze }) => {
    const [b, c, f, h] = model.w;
    return Math.abs(
      probability({ contrast, focus, haze }) -
        1 /
          (1 +
            Math.exp(
              -(b + (c * contrast) / 100 + (f * focus) / 100 + (h * haze) / 25),
            )),
    );
  }),
);
assert(maxError < 1e-12);
const comparison = [model, { constant: prevalence, version: "prior-v2" }].map(
  (m) =>
    withScore(
      score,
      () => {
        const { plan, geometric, targets, worst, uninterrupted } = solve({
          tick: 0,
          cells: score.home,
          fault: false,
          energy: 0,
          loss: 0,
        });
        return {
          model: m,
          plan,
          geometric,
          guaranteed: targets.length,
          worst,
          uninterrupted,
        };
      },
      m,
    ),
);
console.log(
  JSON.stringify(
    { maxError, n: rows.length, selection, evaluation, poor, comparison },
    null,
    2,
  ),
);
