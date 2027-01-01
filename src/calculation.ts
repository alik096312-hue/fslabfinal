import { verify } from "./verify";
import { Worker, isMainThread, parentPort } from "node:worker_threads";
import {
  Injectable,
  ServiceUnavailableException,
  ConflictException,
} from "@nestjs/common";
import { State } from "./show";
import { solve, withScore, repair } from "./stage";

type Result = ReturnType<typeof solve> & { repair?: ReturnType<typeof repair> };
if (!isMainThread) {
  const plans = new Map<string, ReturnType<typeof solve>>();
  parentPort!.on(
    "message",
    ({ s, fix, certify }: { s: State; fix: boolean; certify: boolean }) => {
      try {
        const key = JSON.stringify([
          s.score,
          s.model,
          s.tick,
          s.cells,
          s.fault,
        ]);
        let answer = plans.get(key);
        if (!answer) {
          answer = withScore(s.score, () => solve(s), s.model);
          if (plans.size >= 32) plans.delete(plans.keys().next().value!);
          plans.set(key, answer);
        }
        if (certify) verify(s.score, s.model, answer.certificate);
        parentPort!.postMessage({
          result:
            fix && !answer.plan
              ? {
                  ...answer,
                  repair: withScore(s.score, () => repair(s.score), s.model),
                }
              : answer,
        });
      } catch (e) {
        parentPort!.postMessage({ error: (e as Error).message });
      }
    },
  );
}
@Injectable()
export class Calculator {
  private worker?: Worker;
  private tail = Promise.resolve();
  run(s: State, fix = false, certify = false) {
    const perform = () =>
      new Promise<Result>((resolve, reject) => {
        const worker = (this.worker ??= new Worker(__filename));
        const fail = () => {
          this.worker = undefined;
          reject(new ServiceUnavailableException("Analysis unavailable"));
        };
        worker.once("error", fail);
        worker.once("message", ({ error, result }) => {
          worker.off("error", fail);
          if (error) reject(new ConflictException(error));
          else resolve(result);
        });
        worker.postMessage({ s, fix, certify });
      });
    const op = this.tail.then(perform);
    this.tail = op.then(
      () => {},
      () => {},
    );
    return op;
  }
}
