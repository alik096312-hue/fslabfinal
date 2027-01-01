import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from "@nestjs/common";
import {
  IsString,
  Length,
  Matches,
  Min,
  ValidateIf,
  IsInt,
  IsIn,
  IsArray,
  IsBoolean,
  IsObject,
  ArrayMinSize,
  ArrayMaxSize,
  Max,
} from "class-validator";
import {
  Position,
  score,
  model,
  analyse,
  inspect,
  withScore,
  validate,
  solve,
} from "./stage";
const optional = () => ValidateIf((_, v) => v !== undefined);
export class Login {
  @IsIn(["director", "operator", "critic"]) name!: string;
  @IsString() @Length(8, 120) password!: string;
}
export class Check {
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(4)
  @IsInt({ each: true })
  target!: number[];
  @optional() @IsInt() @Min(-1) @Max(3) stall?: number;
}
export class Proposal {
  @IsObject() score!: typeof score;
  @optional() @IsBoolean() repair?: boolean;
}
export class Command {
  @Matches(/^[A-Za-z0-9_-]{1,80}$/) key!: string;
  @IsInt() @Min(0) @Max(2147483646) version!: number;
  @IsIn(["open", "queue", "record", "submit", "publish"]) action!: string;
  @optional()
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(4)
  @IsInt({ each: true })
  @Min(0, { each: true })
  @Max(17, { each: true })
  target?: number[];
  @optional() @IsInt() @Min(-1) @Max(3) stall?: number;
  @optional() @IsObject() score?: typeof score;
  @optional() @Matches(/^[a-z0-9-]{1,40}$/) parent?: string;
  @optional() @IsString() @Length(1, 512) evidence?: string;
}
export function checkScore(input: typeof score) {
  try {
    validate(input);
  } catch (e) {
    throw new BadRequestException((e as Error).message);
  }
}
export function checkCommand(c: Command, actor: string) {
  if (
    (c.action === "queue") !== (c.target !== undefined) ||
    (c.action === "record") !== (c.stall !== undefined) ||
    (c.score !== undefined && c.action !== "open") ||
    (c.parent !== undefined && c.score === undefined)
  )
    throw new BadRequestException("Wrong payload for " + c.action);
  if (c.score) checkScore(c.score);
  const role =
    c.action === "record"
      ? "operator"
      : c.action === "publish"
        ? "critic"
        : "director";
  if (actor !== role) throw new ForbiddenException("Requires " + role);
}
export type State = Position & {
  phase: string;
  version: number;
  pending: number[];
  score: typeof score;
  model: typeof model;
  previous: number[];
  parent?: string;
  preferred: boolean;
  release: string;
};
export function opening(script = score, light = model): State {
  return {
    phase: "Dark",
    version: 0,
    pending: [],
    tick: 0,
    cells: script.home,
    previous: [],
    energy: 0,
    loss: 0,
    fault: false,
    score: script,
    model: light,
    preferred: true,
    release: process.env.RELEASE_ID || "local",
  };
}
export type Choice = { plan: null | { path: number[][] }; targets: number[][] };
export function decide(
  before: State,
  c: Command,
  actor: string,
  choice?: Choice,
) {
  checkCommand(c, actor);
  if (c.version !== before.version)
    throw new ConflictException("Version conflict");
  const s = structuredClone(before);
  return withScore(
    s.score,
    () => {
      if (s.phase === "Dark" && c.action === "open") {
        if (!(choice ?? solve(s)).plan)
          throw new ConflictException("Score cannot be guaranteed");
        s.phase = "Live";
        if (c.parent) s.parent = c.parent;
      } else if (
        s.phase === "Live" &&
        c.action === "queue" &&
        s.tick < s.score.haze.length
      ) {
        const result = choice ?? solve(s);
        if (!result.targets.some((t) => String(t) === String(c.target)))
          throw new ConflictException("Target has no guarantee");
        s.preferred &&= String(c.target) === String(result.plan?.path[0]);
        s.pending = c.target!;
        s.phase = "Pending";
      } else if (s.phase === "Pending" && c.action === "record") {
        const next = inspect(s, s.pending, c.stall);
        if (!next) throw new BadRequestException("Invalid outcome");
        Object.assign(s, next, {
          previous: before.cells,
          pending: [],
          phase: "Live",
        });
      } else if (
        s.phase === "Live" &&
        c.action === "submit" &&
        s.tick === s.score.haze.length
      )
        s.phase = "Review";
      else if (s.phase === "Review" && c.action === "publish")
        s.phase = "Published";
      else throw new ConflictException("Action unavailable");
      s.version++;
      return s;
    },
    s.model,
  );
}
export function view(s: State) {
  return withScore(s.score, () => ({ ...s, ...analyse(s) }), s.model);
}
