// No planner imports. Recreate accepted observations with integer coordinates.
import { isDeepStrictEqual as same } from "node:util";
import { auditStep, exhaust } from "./verify";
import type { State, Command } from "./show";
type Entry = {
  show: string;
  actor: string;
  command: Command;
  snapshot: State;
  version: number;
  key: string;
  at: string;
};
const xyz = (n: number) => [n % 3, Math.floor(n / 3) % 3, Math.floor(n / 9)];
const wall = (cells: number[]) =>
  new Set(
    cells.map((n) => {
      const [x, y, z] = xyz(n);
      return x + y + 5 * z;
    }),
  );
export function replay(
  events: Entry[],
  initial: State,
  cut = events.length,
  exhaustive = false,
) {
  if (!Number.isInteger(cut) || cut < 0 || cut > events.length)
    throw Error("Unknown decision");
  const s = structuredClone(initial),
    script = s.score;
  const reference = exhaustive ? exhaust(script, s.model) : undefined;
  const seen = new Set<string>();
  for (let i = 0; i < cut; i++) {
    const e = events[i],
      c = e.command;
    const check = (ok: boolean, message: string) => {
      if (!ok) throw Error("Version " + (i + 1) + " • " + message);
    };
    check(
      e.version === i + 1 &&
        c.version === i &&
        e.key === c.key &&
        events[0].show === e.show,
      "identity/order",
    );
    check(
      e.actor ===
        (c.action === "publish"
          ? "critic"
          : c.action === "record"
            ? "operator"
            : "director"),
      "authority",
    );
    const id = JSON.stringify([e.actor, e.key]);
    check(!seen.has(id), "duplicate key");
    seen.add(id);
    if (c.action === "open" && s.phase === "Dark") {
      if (reference) check(!!reference.evaluate(s), "opening guarantee");
      if (c.score) check(same(c.score, script), "opening score");
      if (c.parent) s.parent = c.parent;
      s.phase = "Live";
    } else if (c.action === "queue" && s.phase === "Live") {
      const target = c.target!;
      check(
        s.tick < script.haze.length &&
          target.length === s.cells.length &&
          new Set(target).size === target.length,
        "target size or collision",
      );
      let movers = 0;
      target.forEach((n, j) => {
        check(
          Number.isInteger(n) &&
            n >= 0 &&
            n < 18 &&
            !script.blocked.includes(n),
          "cell",
        );
        const distance = xyz(n).reduce(
          (d, v, k) => d + Math.abs(v - xyz(s.cells[j])[k]),
          0,
        );
        check(
          distance <= 1 &&
            (!distance || target[s.cells.indexOf(n)] !== s.cells[j]),
          "trajectory",
        );
        movers += distance;
      });
      check(movers <= 2, "motors");
      if (reference) {
        const chosen = reference.evaluate(s);
        check(!!chosen, "unwinnable state");
        s.preferred &&= same(target, chosen?.target);
        for (const outcome of [
          -1,
          ...(s.fault
            ? []
            : target.flatMap((n, j) => (n === s.cells[j] ? [] : [j]))),
        ]) {
          const next = auditStep(script, s.model, s, target, outcome);
          check(
            typeof next !== "string" && !!reference.evaluate(next),
            "unguaranteed outcome " + outcome,
          );
        }
      }
      s.pending = target;
      s.phase = "Pending";
    } else if (c.action === "record" && s.phase === "Pending") {
      const stall = c.stall!;
      check(
        stall === -1 ||
          (!s.fault &&
            Number.isInteger(stall) &&
            stall >= 0 &&
            stall < s.pending.length &&
            s.pending[stall] !== s.cells[stall]),
        "stall",
      );
      s.previous = s.cells;
      s.cells = s.pending.map((v, j) => {
        if (v !== s.previous[j])
          s.energy += Math.abs(v - s.previous[j]) === 9 ? 2 : 1;
        return j === stall ? s.previous[j] : v;
      });
      check(new Set(s.cells).size === s.cells.length, "collision");
      s.tick++;
      s.fault ||= stall !== -1;
      s.pending = [];
      s.phase = "Live";
      const marks = wall(s.cells),
        old = wall(s.previous);
      check(!script.seal.every((n) => marks.has(n) || old.has(n)), "seal");
      const cue = script.cues.find((c) => c.tick === s.tick);
      cue?.masks.forEach((m, k) => {
        const actual = new Set(
          s.cells.map((n) => {
            const [x, y, z] = xyz(n);
            return [x + 3 * z, y + 3 * z, x + 3 * y][k];
          }),
        );
        check(m.length === actual.size && m.every((n) => actual.has(n)), "cue");
      });
      const moved = s.cells.filter((v, j) => v !== s.previous[j]).length;
      const features = [
        1,
        (marks.size * 20) / 100,
        (100 - moved * 20) / 100,
        script.haze[s.tick - 1] / 25,
      ];
      const light: any = s.model;
      const p =
        light.constant ??
        1 /
          (1 + Math.exp(-features.reduce((a, n, j) => a + n * light.w[j], 0)));
      s.loss += Math.floor(1000 * (1 - p) + 0.5);
      if (s.tick === script.haze.length)
        check(same(script.home, s.cells), "closing labels");
    } else if (
      c.action === "submit" &&
      s.phase === "Live" &&
      s.tick === script.haze.length
    )
      s.phase = "Review";
    else if (c.action === "publish" && s.phase === "Review")
      s.phase = "Published";
    else check(false, "phase");
    s.version++;
    // Preferred is independently checked by the publication service against each policy.
    if (!reference) s.preferred = e.snapshot.preferred;
    for (const k of Object.keys(s) as (keyof State)[])
      check(same(s[k], e.snapshot[k]), "snapshot " + k);
  }
  return s;
}
