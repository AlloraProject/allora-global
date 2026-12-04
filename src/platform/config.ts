import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { runScheduler } from "./scheduler";

/**
 * Server configuration. Values come from the process environment, optionally loaded from `.env`
 * at the project root. Every external integration has a safe local default so the application
 * runs without credentials; production startup refuses unsafe combinations.
 */
const ENV_FILE = resolve(process.cwd(), ".env");
if (existsSync(ENV_FILE) && !process.env.ALLORA_GLOBAL_SKIP_ENV_FILE) {
  process.loadEnvFile(ENV_FILE);
}

const bool = (fallback: boolean) =>
  z
    .enum(["true", "false", "1", "0"])
    .optional()
    .transform((v) => (v === undefined ? fallback : v === "true" || v === "1"));

const DEV_AUTH_SECRET = "dev-only-better-auth-secret-change-me-0123456789";
const DEV_RUNTIME_SECRET = "dev-only-runtime-signing-secret-change-me";

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    API_HOST: z.string().default("127.0.0.1"),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    APP_ORIGIN: z.url().default("http://localhost:3000"),
    ADDITIONAL_TRUSTED_ORIGINS: z.string().default(""),
    TRUST_PROXY: z.string().default("loopback"),

    // "pglite" uses the built-in database (no PostgreSQL install). A postgres:// URL uses a real server.
    DATABASE_URL: z.string().default("pglite"),
    DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),

    BETTER_AUTH_SECRET: z.string().min(32).default(DEV_AUTH_SECRET),
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),

    ALLORA_EXECUTION_MODE: z.enum(["simulation", "testnet", "mainnet"]).default("simulation"),
    ALLORA_ALLOW_MAINNET: bool(false),
    ALLORA_EMISSIONS_API_VERSION: z.string().regex(/^v\d+$/).default("v10"),
    ALLORA_TESTNET_CHAIN_ID: z.string().default("allora-testnet-1"),
    ALLORA_TESTNET_RPC_URL: z.url().default("https://allora-rpc.testnet.allora.network"),
    ALLORA_TESTNET_REST_URL: z.url().default("https://allora-api.testnet.allora.network"),
    ALLORA_TESTNET_EXPLORER_URL: z.url().default("https://explorer.testnet.allora.network/allora-testnet-1"),
    ALLORA_TESTNET_FAUCET_URL: z.url().default("https://faucet.testnet.allora.network"),
    ALLORA_TESTNET_GAS_PRICE: z.string().regex(/^\d+(\.\d+)?uallo$/).default("10uallo"),
    ALLORA_MAINNET_CHAIN_ID: z.string().default("allora-mainnet-1"),
    ALLORA_MAINNET_RPC_URL: z.url().default("https://allora-rpc.mainnet.allora.network"),
    ALLORA_MAINNET_REST_URL: z.url().default("https://allora-api.mainnet.allora.network"),
    ALLORA_MAINNET_EXPLORER_URL: z.url().default("https://explorer.allora.network"),
    ALLORA_MAINNET_GAS_PRICE: z.string().regex(/^\d+(\.\d+)?uallo$/).default("500000000uallo"),
    ALLORA_FUND_TOPIC_ID: z.coerce.number().int().positive().optional(),
    ALLORA_SHOWCASE_TOPIC_ID: z.coerce.number().int().positive().default(69),
    ALLORA_SHOWCASE_NETWORK: z.enum(["testnet", "mainnet"]).default("testnet"),
    ALLORA_HTTP_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(8000),

    FORMATION_INFERENCE_PROVIDER: z.enum(["simulated", "allora"]).default("simulated"),
    FORMATION_ALLORA_TOPIC_ID: z.coerce.number().int().positive().optional(),
    RUNTIME_SIGNING_SECRET: z.string().min(16).default(DEV_RUNTIME_SECRET),

    /**
     * Photon-compatible geocoder for street and spot suggestions in the place picker. States and
     * cities come from the bundled list and never need it. Set to "off" to disable street search.
     */
    PLACE_SEARCH_URL: z.string().default("https://photon.komoot.io"),

    INTENT_PARSER: z.enum(["local", "openai"]).default("local"),
    OPENAI_API_KEY: z.string().optional(),
    OPENAI_BASE_URL: z.url().default("https://api.openai.com/v1"),
    OPENAI_MODEL: z.string().optional(),

    /** Accounts allowed to resolve disputes (comma-separated emails); a steward never resolves a guild they belong to. */
    STEWARD_EMAILS: z.string().default(""),

    DEMO_PARTICIPANT_SIMULATION: bool(true),
    SIMULATION_LAB_ENABLED: bool(true),
    DEV_WALLET_ENABLED: bool(true),
    /**
     * Public project id from https://cloud.reown.com. It is not a secret: the browser uses it to
     * pair any WalletConnect wallet that can sign for the Allora chain. Empty disables that path.
     */
    WALLETCONNECT_PROJECT_ID: z
      .string()
      .optional()
      .transform((value) => {
        const trimmed = value?.trim();
        return trimmed ? trimmed : undefined;
      }),
    DEMO_SHORT_WINDOWS: bool(true),
    SCHEDULER_ENABLED: bool(true),
    SCHEDULER_INTERVAL_MS: z.coerce.number().int().min(1000).max(600000).default(5000),

    /**
     * simulation: a local development credential can open the identity space, and the space says so.
     * mainnet: only a credential the Allora mainnet account check accepts can open it.
     */
    ACCESS_VERIFICATION: z.enum(["simulation", "mainnet"]).default("simulation"),
  })
  .superRefine((env, ctx) => {
    const issue = (path: string, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
    if (env.ALLORA_EXECUTION_MODE === "mainnet" && !env.ALLORA_ALLOW_MAINNET) {
      issue("ALLORA_ALLOW_MAINNET", "Mainnet uses real ALLO; set ALLORA_ALLOW_MAINNET=true to opt in explicitly");
    }
    if (env.ALLORA_EXECUTION_MODE !== "simulation" && env.ALLORA_FUND_TOPIC_ID === undefined) {
      issue("ALLORA_FUND_TOPIC_ID", "Live execution needs the Allora topic that receives inference fees");
    }
    if (env.FORMATION_INFERENCE_PROVIDER === "allora" && env.FORMATION_ALLORA_TOPIC_ID === undefined) {
      issue("FORMATION_ALLORA_TOPIC_ID", "The allora inference provider needs the formation topic id");
    }
    if (env.INTENT_PARSER === "openai" && (!env.OPENAI_API_KEY || !env.OPENAI_MODEL)) {
      issue("OPENAI_API_KEY", "INTENT_PARSER=openai requires OPENAI_API_KEY and OPENAI_MODEL");
    }
    if (env.NODE_ENV === "production") {
      if (env.BETTER_AUTH_SECRET === DEV_AUTH_SECRET) issue("BETTER_AUTH_SECRET", "Set a unique secret in production");
      if (env.RUNTIME_SIGNING_SECRET === DEV_RUNTIME_SECRET) issue("RUNTIME_SIGNING_SECRET", "Set a unique secret in production");
      if (!env.APP_ORIGIN.startsWith("https://")) issue("APP_ORIGIN", "Production requires an https origin");
      for (const flag of ["DEMO_PARTICIPANT_SIMULATION", "SIMULATION_LAB_ENABLED", "DEV_WALLET_ENABLED", "DEMO_SHORT_WINDOWS"] as const) {
        if (env[flag]) issue(flag, `${flag} must be false in production`);
      }
      if (env.ACCESS_VERIFICATION !== "mainnet") issue("ACCESS_VERIFICATION", "Production identity access must be checked on Allora mainnet");
    }
  });

const isRecurring = await runScheduler();
if (!isRecurring) {
  console.log("⚠️ Problem occurred during mainnet synchronization.");
}

export type AppConfig = z.infer<typeof schema> & {
  trustedOrigins: string[];
  stewardEmails: Set<string>;
  usingDevSecrets: boolean;
  /** "embedded" is the built-in PGlite database. "postgres" is a DATABASE_URL the operator provided. */
  databaseDriver: "embedded" | "postgres";
};

export function loadConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => `  - ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Invalid configuration:\n${details}`);
  }
  const env = parsed.data;
  const extra = env.ADDITIONAL_TRUSTED_ORIGINS.split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  return {
    ...env,
    trustedOrigins: [env.APP_ORIGIN, ...extra],
    stewardEmails: new Set(
      env.STEWARD_EMAILS.split(",")
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean),
    ),
    usingDevSecrets: env.BETTER_AUTH_SECRET === DEV_AUTH_SECRET || env.RUNTIME_SIGNING_SECRET === DEV_RUNTIME_SECRET,
    databaseDriver: env.DATABASE_URL === "pglite" || env.DATABASE_URL.startsWith("pglite:") ? "embedded" : "postgres",
  };
}

let cached: AppConfig | undefined;
export function config(): AppConfig {
  cached ??= loadConfig();
  return cached;
}

/** Network endpoints for the configured execution mode (or the explicitly requested network). */
export function alloraNetwork(cfg: AppConfig, network: "testnet" | "mainnet") {
  return network === "mainnet"
    ? {
      network,
      chainId: cfg.ALLORA_MAINNET_CHAIN_ID,
      rpcUrl: cfg.ALLORA_MAINNET_RPC_URL,
      restUrl: cfg.ALLORA_MAINNET_REST_URL,
      explorerUrl: cfg.ALLORA_MAINNET_EXPLORER_URL,
      faucetUrl: null as string | null,
      gasPrice: cfg.ALLORA_MAINNET_GAS_PRICE,
    }
    : {
      network,
      chainId: cfg.ALLORA_TESTNET_CHAIN_ID,
      rpcUrl: cfg.ALLORA_TESTNET_RPC_URL,
      restUrl: cfg.ALLORA_TESTNET_REST_URL,
      explorerUrl: cfg.ALLORA_TESTNET_EXPLORER_URL,
      faucetUrl: cfg.ALLORA_TESTNET_FAUCET_URL as string | null,
      gasPrice: cfg.ALLORA_TESTNET_GAS_PRICE,
    };
}
export type AlloraNetworkConfig = ReturnType<typeof alloraNetwork>;

/** The Allora network that wallet keys and live reads target. Simulation still uses testnet metadata for wallets. */
export function walletNetwork(cfg: AppConfig): AlloraNetworkConfig {
  return alloraNetwork(cfg, cfg.ALLORA_EXECUTION_MODE === "mainnet" ? "mainnet" : "testnet");
}
