import type { AppConfig } from "./config";
import type { Clock } from "./clock";
import { DAY, HOUR, MINUTE } from "./clock";
import type { RecordSigner } from "./crypto";
import type { Database } from "./db/client";
import type { FormationInferenceProvider } from "../intelligence/runtime";
import type { IntentParser } from "../participant/intentParser";
import type { StreetSearch } from "../places/streets";
import type { AlloraRestClient } from "../intelligence/allora/client";

export interface Logger {
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
  error(obj: unknown, msg?: string): void;
  debug(obj: unknown, msg?: string): void;
}

/** Everything a service needs; built once at startup and replaced piecemeal in tests. */
export interface AppDeps {
  db: Database;
  config: AppConfig;
  clock: Clock;
  signer: RecordSigner;
  inference: FormationInferenceProvider;
  intentParser: IntentParser;
  /** Street and spot suggestions for the place picker; optional refinement over the bundled city list. */
  streets: StreetSearch;
  /** Allora network used for wallet keys, balances and transaction verification. */
  chain: AlloraRestClient;
  /** Allora network hosting the live topic shown on the network page. */
  showcase: AlloraRestClient;
  log: Logger;
}

export function commitmentWindowMs(config: AppConfig): number {
  return config.DEMO_SHORT_WINDOWS ? 10 * MINUTE : DAY;
}

export function disputeWindowMs(config: AppConfig, templateMinutes: number): number {
  return config.DEMO_SHORT_WINDOWS ? 2 * MINUTE : templateMinutes * MINUTE;
}

export function submissionGraceMs(config: AppConfig): number {
  return config.DEMO_SHORT_WINDOWS ? 30 * MINUTE : 48 * HOUR;
}
