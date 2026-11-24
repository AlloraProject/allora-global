import { alloraNetwork, walletNetwork, type AppConfig } from "./config";
import { systemClock, type Clock } from "./clock";
import { createRecordSigner } from "./crypto";
import { createDatabase, type DatabaseHandle } from "./db/client";
import type { AppDeps, Logger } from "./context";
import { AlloraRestClient } from "../intelligence/allora/client";
import { AlloraNetworkProvider } from "../intelligence/allora/provider";
import { SimulatedTopicRuntime, type FormationInferenceProvider } from "../intelligence/runtime";
import { LocalIntentParser, OpenAiIntentParser, type IntentParser } from "../participant/intentParser";
import { createStreetSearch } from "../places/streets";

export interface BuiltDeps {
  deps: AppDeps;
  database: DatabaseHandle;
}

/** Wire integrations from configuration; anything unconfigured falls back to its local implementation. */
export function buildDeps(config: AppConfig, log: Logger, overrides: Partial<AppDeps> & { clock?: Clock } = {}): BuiltDeps {
  const database = createDatabase(config.DATABASE_URL, config.DATABASE_POOL_MAX, (error) =>
    log.error({ err: error.message, code: (error as NodeJS.ErrnoException).code }, "PostgreSQL connection lost; the pool reconnects on the next query"),
  );
  const chainNetwork = walletNetwork(config);
  const chain = new AlloraRestClient(chainNetwork, config.ALLORA_EMISSIONS_API_VERSION, config.ALLORA_HTTP_TIMEOUT_MS);
  const showcase =
    config.ALLORA_SHOWCASE_NETWORK === chainNetwork.network
      ? chain
      : new AlloraRestClient(alloraNetwork(config, config.ALLORA_SHOWCASE_NETWORK), config.ALLORA_EMISSIONS_API_VERSION, config.ALLORA_HTTP_TIMEOUT_MS);

  const inference: FormationInferenceProvider =
    config.FORMATION_INFERENCE_PROVIDER === "allora" && config.FORMATION_ALLORA_TOPIC_ID
      ? new AlloraNetworkProvider(chain, config.FORMATION_ALLORA_TOPIC_ID)
      : new SimulatedTopicRuntime();

  const local = new LocalIntentParser();
  const intentParser: IntentParser =
    config.INTENT_PARSER === "openai" && config.OPENAI_API_KEY && config.OPENAI_MODEL
      ? new OpenAiIntentParser({ apiKey: config.OPENAI_API_KEY, baseUrl: config.OPENAI_BASE_URL, model: config.OPENAI_MODEL, timeoutMs: 15_000 }, local)
      : local;

  const deps: AppDeps = {
    db: database.db,
    config,
    clock: systemClock,
    signer: createRecordSigner(config.RUNTIME_SIGNING_SECRET),
    inference,
    intentParser,
    streets: createStreetSearch({ baseUrl: config.NODE_ENV === "test" || config.PLACE_SEARCH_URL === "off" ? null : config.PLACE_SEARCH_URL }),
    chain,
    showcase,
    log,
    ...overrides,
  };
  return { deps, database };
}

export const consoleLogger: Logger = {
  info: (obj, msg) => console.log(msg ?? "", obj),
  warn: (obj, msg) => console.warn(msg ?? "", obj),
  error: (obj, msg) => console.error(msg ?? "", obj),
  debug: () => undefined,
};
