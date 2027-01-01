import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import {
  Body,
  Controller,
  Get,
  Post,
  UseGuards,
  Module,
  Param,
  Query,
  Req,
  Injectable,
  ExecutionContext,
  BadRequestException,
  UnauthorizedException,
  ValidationPipe,
  Header,
  Res,
  HttpException,
  Catch,
  ArgumentsHost,
} from "@nestjs/common";
import { static as files, Request, Response, NextFunction } from "express";
import { compare, hashSync } from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID, randomBytes } from "node:crypto";
import { hostname } from "node:os";
import {
  collectDefaultMetrics,
  register,
  Histogram,
  Counter,
} from "prom-client";
import { init, db, Ledger, Revoked } from "./store";
import { Command, Login, Check, Proposal, checkScore, opening } from "./show";
import { score, model, preview, withScore } from "./stage";
import { Calculator } from "./calculation";
const node = process.env.INSTANCE_ID || hostname();
const requests = new Counter({
  name: "parallax_requests_total",
  help: "Transport requests",
  labelNames: ["status"],
});
const secret = process.env.JWT_SECRET || randomBytes(48).toString("hex");
if (
  process.env.DATABASE_URL &&
  (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32)
)
  throw new Error("Set a shared signing key");
const credentials = new Map(
  ["director", "operator", "critic"].map((role) => {
    const pass = process.env[role.toUpperCase() + "_PASSWORD"];
    if (process.env.DATABASE_URL && !pass)
      throw new Error("Configure role passwords");
    return [role, hashSync(pass || role + "-local", 10)];
  }),
);
const auth = { issuer: "parallax", audience: "console" };
const latency = new Histogram({
  name: "parallax_http_seconds",
  help: "HTTP latency",
  labelNames: ["method", "status"],
  buckets: [0.005, 0.02, 0.05, 0.1, 0.25, 0.5, 1, 2, 5],
});
collectDefaultMetrics();
@Injectable()
class Session {
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest();
    try {
      if (!req.headers.authorization?.startsWith("Bearer ")) throw Error();
      const payload = jwt.verify(
        (req.headers.authorization || "").replace(/^Bearer /, ""),
        secret,
        { ...auth, algorithms: ["HS256"] },
      );
      if (
        typeof payload === "string" ||
        !payload.jti ||
        !payload.exp ||
        !payload.sub
      )
        throw Error();
      req.actor = payload.sub;
      req.jti = payload.jti;
      req.exp = payload.exp;
    } catch {
      throw new UnauthorizedException();
    }
    if (await db.getRepository(Revoked).exist({ where: { id: req.jti } }))
      throw new UnauthorizedException();
    if (req.params.id && !/^[a-z0-9-]{1,40}$/.test(req.params.id))
      throw new BadRequestException("Invalid show");
    return true;
  }
}
@Controller()
class Public {
  @Get("health") async health() {
    await db.query("SELECT 1");
    return { ok: true, node, release: process.env.RELEASE_ID || "local" };
  }
  @Get("metrics")
  @Header("Content-Type", "text/plain; version=0.0.4")
  metrics() {
    return register.metrics();
  }
  @Post("login") async login(@Body() input: Login) {
    if (!(await compare(input.password, credentials.get(input.name)!)))
      throw new UnauthorizedException();
    return {
      role: input.name,
      token: jwt.sign({}, secret, {
        ...auth,
        subject: input.name,
        jwtid: randomUUID(),
        expiresIn: Number(process.env.SESSION_SECONDS || 2700),
      }),
    };
  }
}

function version(at?: string) {
  if (at === undefined) return;
  if (typeof at !== "string" || !/^(0|[1-9][0-9]*)$/.test(at))
    throw new BadRequestException("Invalid version");
  return Number(at);
}
@Controller("api")
@UseGuards(Session)
class ConsoleApi {
  constructor(
    private readonly ledger: Ledger,
    private readonly calculator: Calculator,
  ) {}
  @Post("logout") async logout(
    @Req() req: Request & { jti: string; exp: number },
  ) {
    await db.getRepository(Revoked).save({ id: req.jti, expiry: req.exp });
    return { signedOut: true };
  }
  @Get("score") score() {
    return { ...score, model };
  }
  @Get(["show/:id/plan", "show/:id/analysis"]) async plan(
    @Param("id") id: string,
    @Query("at") at?: string,
  ) {
    const s = await this.ledger.read(id, version(at));
    return {
      ...(await this.calculator.run(s)),
      show: id,
      version: s.version,
      score: s.score,
      model: s.model,
    };
  }
  @Post("solve") async solve(@Body() input: Proposal) {
    checkScore(input.score);
    const s = opening(input.score);
    return {
      ...(await this.calculator.run(s, input.repair)),
      version: 0,
      score: s.score,
      model: s.model,
    };
  }
  @Post("show/:id/check") async check(
    @Param("id") id: string,
    @Body() input: Check,
    @Query("at") at?: string,
  ) {
    const s = await this.ledger.read(id, version(at));
    const detail = withScore(
      s.score,
      () => preview(s, input.target, input.stall ?? -1),
      s.model,
    );
    return {
      ...detail,
      version: s.version,
      guaranteed: (await this.calculator.run(s)).targets.some(
        (t) => String(t) === String(input.target),
      ),
    };
  }
  @Get("show/:id") state(
    @Param("id") id: string,
    @Res({ passthrough: true }) res: Response,
    @Query("at") at?: string,
  ) {
    return this.ledger.read(id, version(at), (v) =>
      res.setHeader("X-Cache", v),
    );
  }
  @Get("show/:id/events") async events(
    @Param("id") id: string,
    @Query("at") at?: string,
  ) {
    const cut = version(at),
      rows = await this.ledger.events(id);
    if (cut !== undefined && cut > rows.length)
      throw new BadRequestException("Unknown version");
    return rows.slice(0, cut);
  }
  @Post("show/:id") command(
    @Param("id") id: string,
    @Body() c: Command,
    @Req() req: Request & { actor: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.ledger.apply(
      id,
      c,
      req.actor,
      String(res.getHeader("X-Request-Id")),
    );
  }
}
@Catch()
class Errors {
  catch(e: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const status = e instanceof HttpException ? e.getStatus() : 503;
    const detail =
      e instanceof HttpException ? e.getResponse() : "Service unavailable";
    const message =
      typeof detail === "string"
        ? detail
        : (detail as { message: string }).message;
    res.status(status).json({
      statusCode: status,
      message,
      request: res.getHeader("X-Request-Id"),
    });
  }
}
@Module({
  controllers: [Public, ConsoleApi],
  providers: [Session, Ledger, Calculator],
})
class App {}
async function main() {
  checkScore(score);
  await init();
  const app = await NestFactory.create(App);
  app.useGlobalFilters(new Errors());
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.use((req: Request, res: Response, next: NextFunction) => {
    const request = randomUUID(),
      stop = latency.startTimer();
    res.setHeader("X-Request-Id", request);
    res.setHeader("X-Node", node);
    res.setHeader("Cache-Control", "no-store");
    res.on("finish", () => {
      requests.inc({ status: String(res.statusCode) });
      const seconds = stop({
        method: req.method,
        status: String(res.statusCode),
      });
      console.log(
        JSON.stringify({
          request,
          node,
          method: req.method,
          path: req.route?.path || "static",
          status: res.statusCode,
          seconds,
        }),
      );
    });
    next();
  });
  app.use(files("public"));
  await app.listen(
    Number(process.env.PORT || 3000),
    process.env.HOST || "127.0.0.1",
  );
}
void main();
