import { migrate } from "./migrate";
import { Calculator } from "./calculation";
import { replay } from "./audit";
import { isDeepStrictEqual as same } from "node:util";
import { createHash } from "node:crypto";
import {
  DataSource,
  Entity,
  Column,
  PrimaryColumn,
  PrimaryGeneratedColumn,
  Index,
} from "typeorm";
import {
  Injectable,
  ConflictException,
  BadRequestException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { createClient } from "redis";
import { Command, State, decide, opening, view, checkCommand } from "./show";
import { Counter } from "prom-client";
@Entity()
export class Show {
  @PrimaryColumn() id!: string;
  @Column("simple-json") state!: State;
}
@Entity()
@Index(["show", "version"], { unique: true })
@Index(["show", "actor", "key"], { unique: true })
export class Decision {
  @PrimaryGeneratedColumn() seq!: number;
  @Column() show!: string;
  @Column() version!: number;
  @Column() actor!: string;
  @Column() key!: string;
  @Column("simple-json") command!: Command;
  @Column("simple-json") snapshot!: State;
  @Column("simple-json", { nullable: true }) response?: ReturnType<typeof view>;
  @Column("varchar", { nullable: true }) request?: string;
  @Column() at!: string;
}
@Entity()
export class Revoked {
  @PrimaryColumn() id!: string;
  @Column("bigint") expiry!: number;
}
const url = process.env.DATABASE_URL;
const common = { entities: [Show, Decision, Revoked], synchronize: !url };
export const db = new DataSource(
  url
    ? {
        type: "postgres",
        url,
        extra: { connectionTimeoutMillis: 3000 },
        ...common,
      }
    : {
        type: "sqljs",
        location: process.env.DB_FILE || "parallax.sqlite",
        autoSave: true,
        ...common,
      },
);
const hits = new Counter({
  name: "parallax_cache_reads_total",
  help: "Read paths",
  labelNames: ["result"],
});
const commits = new Counter({
  name: "parallax_decisions_total",
  help: "Decisions",
  labelNames: ["action"],
});
const cache = process.env.REDIS_URL
  ? createClient({ url: process.env.REDIS_URL, disableOfflineQueue: true })
  : null;
cache?.on("error", () => console.warn("Cache offline"));
export async function init() {
  await db.initialize();
  if (url) await migrate(db);
  if (cache)
    void cache.connect().catch(() => console.warn("Cache unavailable"));
}
const restore = (s: State) => ({ ...opening(s.score, s.model), ...s });
@Injectable()
export class Ledger {
  constructor(private readonly calculator: Calculator) {}
  private tail = Promise.resolve();
  async events(id: string) {
    return db
      .getRepository(Decision)
      .find({ where: { show: id }, order: { version: "ASC" } });
  }
  async read(id: string, cut?: number, trace?: (result: string) => void) {
    // Always resolve the head from the authority. Immutable cache addresses isolate old reads.
    const head = (await db.getRepository(Show).findOneBy({ id }))?.state;
    const latest = head?.version ?? 0;
    if (
      cut !== undefined &&
      (!Number.isSafeInteger(cut) || cut < 0 || cut > latest)
    )
      throw new BadRequestException("Unknown version");
    const n = cut ?? latest;
    const fingerprint = createHash("sha256")
      .update(JSON.stringify(head ?? opening()))
      .digest("hex");
    const key = "stage:v2:" + id + ":" + n + ":" + fingerprint;
    let path = cache?.isReady ? "miss" : "fallback";
    const cached = cache?.isReady
      ? await cache.get(key).catch(() => {
          path = "fallback";
          return null;
        })
      : null;
    if (cached) path = "hit";
    trace?.(path);
    hits.inc({ result: path });
    if (cached) return JSON.parse(cached) as ReturnType<typeof view>;
    let state = head ? restore(head) : opening();
    if (n === 0)
      state = { ...opening(state.score, state.model), release: state.release };
    else if (n !== latest) {
      const row = await db
        .getRepository(Decision)
        .findOneBy({ show: id, version: n });
      if (!row) throw new ServiceUnavailableException("Incomplete history");
      state = restore(row.snapshot);
    }
    const data = view(state);
    if (cache?.isReady)
      await cache.set(key, JSON.stringify(data), { EX: 20 }).catch(() => null);
    return data;
  }
  private async certify(rows: Decision[], current: State) {
    const start = {
      ...opening(current.score, current.model),
      release: current.release,
    };
    try {
      if (!same(replay(rows, start), current))
        throw Error("Head differs from journal");
      await this.calculator.run(start, false, true);
      let prior = start;
      for (const row of rows) {
        const choice =
          row.command.action === "queue" || row.command.action === "open"
            ? await this.calculator.run(prior)
            : undefined;
        prior = decide(prior, row.command, row.actor, choice);
        if (!same(prior, row.snapshot))
          throw Error("Policy discrepancy at " + row.version);
      }
    } catch (e) {
      throw new ConflictException((e as Error).message);
    }
  }
  async apply(id: string, input: Command, actor: string, request: string) {
    const c: Command = JSON.parse(JSON.stringify(input));
    checkCommand(c, actor);
    if (c.parent === id) throw new BadRequestException("Parent must differ");
    let accepted = false;
    const run = () =>
      db.transaction(async (manager) => {
        const repo = manager.getRepository(Show),
          journal = manager.getRepository(Decision);
        if (url) {
          await manager.query("SET LOCAL lock_timeout = '4s'");
          await manager.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
            id,
          ]);
        }
        let show = await repo.findOne({
          where: { id },
          ...(url ? { lock: { mode: "pessimistic_write" as const } } : {}),
        });
        const prev = await journal.findOneBy({ show: id, key: c.key, actor });
        if (prev) {
          if (!same(prev.command, c)) throw new ConflictException("Key taken");
          return prev.response ?? view(restore(prev.snapshot));
        }
        if (!show) show = repo.create({ id, state: opening(c.score) });
        const before = restore(show.state);
        if (before.version !== c.version)
          throw new ConflictException("Version conflict");
        const result =
          c.action === "queue" || c.action === "open"
            ? await this.calculator.run(before)
            : undefined;
        if (c.action === "publish" && before.phase === "Review")
          await this.certify(
            await journal.find({
              where: { show: id },
              order: { version: "ASC" },
            }),
            before,
          );
        show.state = decide(before, c, actor, result);
        const response = view(show.state);
        await repo.save(show);
        await journal.insert({
          show: id,
          version: show.state.version,
          key: c.key,
          actor,
          command: c,
          snapshot: show.state,
          response,
          request,
          at: new Date().toISOString(),
        } as Decision);
        accepted = true;
        return response;
      });
    const op = url ? run() : this.tail.then(run);
    if (!url)
      this.tail = op.then(
        () => {},
        () => {},
      );
    const state = await op;
    if (accepted) commits.inc({ action: c.action });
    return state;
  }
}
