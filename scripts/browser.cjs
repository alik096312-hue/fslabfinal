// Start an isolated orbit service before running. BASE_URL selects Compose.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { login, request } = require("./rehearsal.cjs");
const base = process.env.BASE_URL || "http://127.0.0.1:3000";
const id = "browser-" + Date.now();
const button = (p, name) =>
  p.getByRole("button", { name, exact: typeof name === "string" });
const phase = (p, value) =>
  p
    .getByTestId("phase")
    .getByText(value, { exact: true })
    .or(p.getByTestId("phase").filter({ hasText: value }))
    .first()
    .waitFor({ timeout: 10000 });
const path = "api/show/" + id;
async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME || "/usr/bin/chromium",
    args: ["--no-sandbox"],
  });
  const errors = [];
  try {
    async function desk(role, width) {
      const p = await browser.newPage({ viewport: { width, height: 900 } });
      p.on("pageerror", (e) => errors.push(e.message));
      p.setDefaultTimeout(12000);
      await p.goto(base + "/#stage?show=" + id);
      await p.getByLabel("Desk").selectOption(role);
      await p
        .getByLabel("Access phrase")
        .fill(process.env[role.toUpperCase() + "_PASSWORD"] || role + "-local");
      await button(p, "Enter studio").click();
      await p.getByTestId("phase").waitFor();
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      return p;
    }
    const director = await desk("director", 1280);
    await button(director, "Open show").click();
    await phase(director, "Live · v1");
    await button(director, /Level 0 0 fresh A/).click();
    await button(director, "Private removal of A").click();
    await button(director, "Restore").click();
    await button(director, "Calculate route").click();
    await director
      .locator("nav")
      .getByRole("link", { name: "Policy", exact: true })
      .click();
    await director.getByText("Worst witness", { exact: true }).waitFor();
    await director
      .locator("summary:visible")
      .filter({ hasText: "Stall A" })
      .first()
      .click();
    await director.locator(".branch details[open] .branch").first().waitFor();
    const [proof] = await Promise.all([
      director.waitForEvent("download"),
      director.getByRole("link", { name: "Export proof" }).click(),
    ]);
    const { score, model, certificate } = JSON.parse(
      require("node:fs").readFileSync(await proof.path(), "utf8"),
    );
    assert.equal(
      require("../dist/verify").verify(score, model, certificate).feasible,
      true,
    );
    console.log(
      "PASS policy · expand stall branch, export opening proof and independently verify",
    );
    await director
      .locator("nav")
      .getByRole("link", { name: "Stage", exact: true })
      .click();
    await button(director, /Use preferred/).click();
    await button(director, "Preview").click();
    await director.locator("#preview").waitFor();
    await phase(director, "Live · v1");
    await button(director, "Queue frame").click();
    await phase(director, "Pending · v2");
    console.log(
      "PASS director · open, remove privately, calculate, preview without write and queue v2",
    );
    const operator = await desk("operator", 390);
    await operator.getByLabel("Private outcome").selectOption("2");
    await button(operator, "Preview").click();
    await operator
      .locator("#preview")
      .getByText(/Only a moving label may stall/)
      .waitFor();
    await phase(operator, "Pending · v2");
    console.log(
      "PASS refusal · stationary cube stall preview rejected without advancing Pending",
    );

    assert.equal(await button(operator, "Queue frame").count(), 0);
    await button(operator, "Record · Stall A").click();
    await phase(operator, "Live · v3");
    await operator.getByText("Stall used", { exact: true }).waitFor();
    await phase(director, "Live · v3");
    console.log(
      "PASS operator · mobile receipt, stall consumed, cross-desk update within 10s",
    );
    await operator.getByLabel("Version").selectOption("2");
    await phase(operator, "Pending · v2");
    await operator.context().setOffline(true);
    await operator.getByText(/Offline or service/).waitFor();
    await operator.context().setOffline(false);
    await operator.getByText(/Offline or service/).waitFor({ state: "hidden" });
    await phase(operator, "Pending · v2");
    assert.ok(await button(operator, "Record · Full execution").isDisabled());
    console.log(
      "PASS history · pending v2 preserved through offline and reconnect, writes disabled",
    );
    await button(operator, "Step").click();
    await phase(operator, "Live · v3");
    await button(operator, "Back").click();
    await phase(operator, "Pending · v2");
    await button(operator, "Replay").click();
    await phase(operator, "Dark · v0");
    await button(operator, "Pause").click();
    assert.equal(await button(operator, "Pause").isDisabled(), true);
    console.log(
      "PASS playback · step, back, replay and pause from historical state",
    );
    const d = await login("director"),
      o = await login("operator");
    let state = await request(path, d);
    async function commit(action, extra = {}) {
      state = await request(path, action === "record" ? o : d, {
        version: state.version,
        key: crypto.randomUUID(),
        action,
        ...extra,
      });
    }
    while (state.tick < state.score.haze.length) {
      const { plan } = await request(path + "/plan", d);
      await commit("queue", { target: plan.path[0] });
      await commit("record", { stall: -1 });
    }
    await commit("submit");
    const critic = await desk("critic", 1024);
    await critic.getByRole("link", { name: "Journal", exact: true }).click();
    await critic.getByText(/Critic report ·/).waitFor();
    await critic.getByRole("link", { name: "Stage", exact: true }).click();
    await button(critic, "Verify and publish").click();
    await phase(critic, "Published · v19");
    await button(critic, "Sign out").click();
    await button(critic, "Enter studio").waitFor();
    console.log(
      "PASS critic · inspect report, verify and publish v19, log out",
    );
    await director.getByRole("link", { name: "Score", exact: true }).click();
    const draft = director.getByLabel("Private score");
    const q = JSON.parse(await draft.inputValue());
    q.cues[0].tick = 1;
    await draft.fill(JSON.stringify(q));
    await button(director, "Find minimum repair").click();
    await director.getByText("Proposed changes").waitFor({ timeout: 90000 });
    await director.getByLabel("New show linked").fill(id + "-copy");
    await button(director, "Accept and open revision").click();
    await phase(director, "Live · v1");
    assert.equal((await request(path, d)).phase, "Published");
    assert.equal((await request(path + "-copy", d)).parent, id);
    console.log(
      "PASS editor · private Matinee challenge, proposal, explicit consent, linked show, publication unchanged",
    );
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
