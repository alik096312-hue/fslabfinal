const fs = require("node:fs"),
  { execFileSync } = require("node:child_process"),
  assert = require("node:assert/strict");
const { chromium } = require("playwright");
const data = require("../evidence/loss.json");
async function run() {
  const from = Date.parse(data.raw[0].at) - 10000,
    to = Date.now();
  const panels = {};
  for (const p of require("../ops/board.json").panels) {
    const params = new URLSearchParams({
      query: p.targets[0].expr,
      start: String(from / 1000),
      end: String(to / 1000),
      step: "2",
    });
    const r = await fetch("http://127.0.0.1:9090/api/v1/query_range?" + params);
    const json = await r.json();
    assert.equal(json.status, "success");
    panels[p.title] = json.data.result;
  }
  const row = data.raw.find(
    (r) => r.kind === "open" && r.ok && r.at > data.summary.incident.stopped,
  );
  const log = execFileSync(
    "docker",
    ["compose", "logs", "--no-log-prefix", row.node],
    { encoding: "utf8", maxBuffer: 1e8 },
  )
    .split("\n")
    .find((l) => l.includes(row.request));
  const entry = data.reconciliation.find((r) => r.request === row.request);
  assert(log && entry?.accepted);
  fs.writeFileSync(
    "evidence/telemetry.json",
    JSON.stringify({ row, log: JSON.parse(log), entry, panels }, null, 2),
  );
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1500, height: 1600 },
    });
    const base = "http://127.0.0.1:3100";
    const auth = await page.request.post(base + "/login", {
      data: { user: "admin", password: process.env.GRAFANA_PASSWORD },
    });
    assert(auth.ok());
    await page.goto(
      base +
        "/d/parallax/parallax-network?from=" +
        from +
        "&to=" +
        to +
        "&kiosk",
    );
    await page
      .getByText("Traffic by replica", { exact: true })
      .first()
      .waitFor();
    await page.waitForTimeout(4000);
    await page.screenshot({ path: "evidence/dashboard.png" });
  } finally {
    await browser.close();
  }
}
run();
