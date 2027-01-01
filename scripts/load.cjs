const { login, request } = require("./rehearsal.cjs"),
  fs = require("node:fs"),
  os = require("node:os");
const { execFileSync } = require("node:child_process");
const compose = (...args) =>
  execFileSync("docker", ["compose", ...args], { encoding: "utf8" }).trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const loss = process.argv.includes("--loss"),
  seed = 241889;
const prefix = (loss ? "l" : "h") + Date.now() + "-";
const stamp = () => new Date().toISOString();
async function main() {
  const token = await login("director");
  async function op(i, id, kind) {
    const show = prefix + id;
    const body =
      kind === "open" || kind === "conflict"
        ? { version: 0, key: kind + "-" + id, action: "open" }
        : undefined;
    const row = { i, show, kind, key: body?.key, at: stamp() };
    const t = performance.now();
    try {
      const r = await fetch(base + "/api/show/" + show, {
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        method: body ? "POST" : "GET",
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(8000),
      });
      const raw = await r.text();
      row.ms = performance.now() - t;
      row.status = r.status;
      row.node = r.headers.get("x-node");
      row.request = r.headers.get("x-request-id");
      row.version = JSON.parse(raw).version;
      row.ok = kind === "conflict" ? r.status === 409 : r.ok;
    } catch (e) {
      row.error = e.name;
      row.ms = performance.now() - t;
      row.ok = false;
    }
    return row;
  }
  const warm = [],
    raw = [],
    incident = {};
  for (let i = 0; i < 100; i++) warm.push(await op(i, i, "warm"));
  const run = (start, end) =>
    Promise.all(
      Array.from({ length: 20 }, async (_, client) => {
        for (let k = start; k < end; k++) {
          const i = k * 20 + client,
            id = client * 5 + Math.floor(k / 10);
          const kind = k % 10 === 0 ? "open" : k === 49 ? "conflict" : "read";
          raw.push(
            await op(i, kind === "read" ? (i * 37 + seed) % 100 : id, kind),
          );
        }
      }),
    );
  const start = performance.now();
  await run(0, 5);
  if (loss) {
    incident.stopRequested = stamp();
    compose("stop", "-t", "1", "west");
    incident.stopped = stamp();
  }
  try {
    await run(5, 50);
  } finally {
    incident.end = stamp();
  }
  const elapsed = (performance.now() - start) / 1000;
  if (loss) {
    await sleep(10500);
    incident.alerts = (
      await (await fetch("http://127.0.0.1:9090/api/v1/alerts")).json()
    ).data.alerts;
    incident.startRequested = stamp();
    compose("up", "-d", "--no-deps", "--wait", "west");
    for (let i = 0; i < 40; i++) {
      const sample = await op(i, 0, "probe");
      if (sample.node === "west" && sample.ok) {
        incident.recovered = sample;
        break;
      }
      await sleep(300);
    }
    incident.outageMs = incident.recovered
      ? Date.parse(incident.recovered.at) - Date.parse(incident.stopped)
      : null;
  }
  const reconciliation = [];
  for (const row of raw.filter((x) => x.kind === "open")) {
    const events = await request("api/show/" + row.show + "/events", token);
    reconciliation.push({
      show: row.show,
      ack: row.ok,
      accepted: events.length === 1 && events[0].key === row.key,
      request: events[0]?.request,
      key: events[0]?.key,
      version: events[0]?.version,
      at: events[0]?.at,
    });
  }
  function stats(a) {
    const times = a
      .filter((r) => r.ok && r.kind !== "conflict")
      .map((r) => r.ms)
      .sort((a, b) => a - b);
    return {
      n: a.length,
      success: times.length,
      p50: times[Math.ceil(times.length * 0.5) - 1],
      p95: times[Math.ceil(times.length * 0.95) - 1],
      fail: a.filter((r) => !r.ok).length,
      timeouts: a.filter((r) => r.error === "TimeoutError").length,
    };
  }
  const summary = {
    prefix,
    seed,
    clients: 20,
    cpu: os.cpus()[0].model,
    parallelism: os.availableParallelism(),
    ram: os.totalmem(),
    platform: os.release(),
    elapsed,
    opsPerSecond: 1000 / elapsed,
    all: stats(raw),
    live: stats(raw.filter((r) => r.kind === "read")),
    decisions: stats(raw.filter((r) => r.kind === "open")),
    conflicts: raw.filter((r) => r.status === 409).length,
    accepted: reconciliation.filter((r) => r.accepted).length,
    instances: Object.fromEntries(
      Object.entries(Object.groupBy(raw, (r) => r.node)).map(([k, v]) => [
        k,
        v.length,
      ]),
    ),
    incident,
  };
  fs.mkdirSync("evidence", { recursive: true });
  fs.writeFileSync(
    "evidence/" + (loss ? "loss" : "healthy") + ".json",
    JSON.stringify({ summary, warm, raw, reconciliation }, null, 2),
  );
  console.log(summary);
  if (
    summary.accepted !== 100 ||
    summary.all.fail >= 10 ||
    (!loss && summary.live.p95 >= 500) ||
    (loss && !incident.recovered)
  )
    process.exitCode = 1;
}
main();
