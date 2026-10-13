/**
 * Periodic lifecycle work. Every task is idempotent and guarded by row locks and state checks
 * inside its own transactions, so overlapping ticks or several API instances cannot double-apply
 * a transition.
 */
import type { AppDeps } from "./context";
import { processSimulatedResponses } from "../application/simulation";
import { processDeadlines, processPendingEvaluations, processVaultTimers } from "../application/guilds";
import { finalizeDueOutcomes } from "../execution/outcomes";
import { processPendingOperations } from "../execution/operations";
import { expireIntents } from "../participant/intents";
import { completeDueMeetups, refreshStaleForecasts, resolveDueMeetups } from "../application/social/meetups";
import { showcaseActivity } from "../application/social/showcase";

type Task = { name: string; run: (deps: AppDeps) => Promise<number> };

export function schedulerTasks(deps: AppDeps): Task[] {
  const tasks: Task[] = [
    { name: "simulated-responses", run: processSimulatedResponses },
    { name: "deadlines", run: processDeadlines },
    { name: "outcomes", run: (d) => finalizeDueOutcomes(d.db, d.clock.now()) },
    { name: "vault-timers", run: processVaultTimers },
    { name: "operations", run: processPendingOperations },
    { name: "intents", run: (d) => expireIntents(d.db, d.clock.now()) },
    { name: "meetup-resolution", run: resolveDueMeetups },
    { name: "meetup-completion", run: completeDueMeetups },
    { name: "meetup-forecasts", run: refreshStaleForecasts },
  ];
  if (deps.config.DEMO_PARTICIPANT_SIMULATION) tasks.push({ name: "showcase-activity", run: showcaseActivity });
  if (deps.inference.kind === "allora") tasks.push({ name: "pending-evaluations", run: processPendingEvaluations });
  return tasks;
}

/** Run every task once; failures are logged per task and do not stop the others. */
export async function runSchedulerOnce(deps: AppDeps): Promise<Record<string, number>> {
  const summary: Record<string, number> = {};
  for (const task of schedulerTasks(deps)) {
    try {
      summary[task.name] = await task.run(deps);
    } catch (error) {
      summary[task.name] = -1;
      deps.log.error({ err: error, task: task.name }, "scheduler task failed");
    }
  }
  return summary;
}

export function startScheduler(deps: AppDeps): { stop(): Promise<void> } {
  let running: Promise<unknown> | null = null;
  const timer = setInterval(() => {
    if (running) return;
    running = runSchedulerOnce(deps).finally(() => {
      running = null;
    });
  }, deps.config.SCHEDULER_INTERVAL_MS);
  timer.unref();
  return {
    async stop() {
      clearInterval(timer);
      if (running) await running;
    },
  };
}
