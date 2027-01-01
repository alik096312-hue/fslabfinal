const { spawn } = require("node:child_process");
const { mkdtempSync, rmSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { setTimeout: wait } = require("node:timers/promises");
const assert = require("node:assert/strict");
const dir = mkdtempSync(join(tmpdir(), "stage-expiry-"));
const port = process.env.EXPIRY_PORT || 3427;
const server = spawn(process.execPath, ["dist/main.js"], {
  env: {
    PATH: process.env.PATH,
    PORT: String(port),
    DB_FILE: join(dir, "expiry.sqlite"),
    SESSION_SECONDS: "2",
  },
  stdio: "ignore",
});
const base = "http://127.0.0.1:" + port;
(async () => {
  try {
    for (let i = 0; i < 100; i++) {
      if (server.exitCode !== null) throw Error("Isolated server failed");
      if ((await fetch(base + "/health").catch(() => null))?.ok) break;
      await wait(100);
    }
    const role = "critic";
    const login = await fetch(base + "/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: role, password: role + "-local" }),
    });
    const { token } = await login.json();
    async function status() {
      return (
        await fetch(base + "/api/score", {
          headers: { Authorization: "Bearer " + token },
        })
      ).status;
    }
    const before = await status();
    await wait(2200);
    const after = await status();
    assert.equal(before, 200);
    assert.equal(after, 401);
    console.log({ profile: "isolated SQL.js", seconds: 2, before, after });
  } finally {
    server.kill();
    rmSync(dir, { recursive: true, force: true });
  }
})();
