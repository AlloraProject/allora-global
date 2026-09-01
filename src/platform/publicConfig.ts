import type { PublicConfigDto } from "@allora-global/shared/contracts";
import { alloraNetwork, walletNetwork, type AppConfig } from "./config";

export const INDEPENDENCE_NOTICE =
  "Allora Global is an independent application-layer project built on the Allora Network. It is not an official product of, endorsed by, or affiliated with the Allora Foundation or Allora Labs. ALLO is the native token of the Allora Network.";

/** Only values that are safe for browsers; secrets and privileged settings never leave the server. */
export function publicConfig(cfg: AppConfig): PublicConfigDto {
  const net = walletNetwork(cfg);
  const [amount, denom] = [net.gasPrice.replace(/uallo$/, ""), "uallo" as const];
  return {
    executionMode: cfg.ALLORA_EXECUTION_MODE,
    inferenceProvider: cfg.FORMATION_INFERENCE_PROVIDER,
    chain: {
      network: net.network,
      chainId: net.chainId,
      chainName: net.network === "mainnet" ? "Allora" : "Allora Testnet",
      rpcUrl: net.rpcUrl,
      restUrl: net.restUrl,
      explorerUrl: net.explorerUrl,
      faucetUrl: net.faucetUrl,
      bech32Prefix: "allo",
      coinType: 118,
      baseDenom: "uallo",
      displayDenom: "ALLO",
      decimals: 18,
      gasPrice: { amount, denom },
    },
    fundTopicId: cfg.ALLORA_EXECUTION_MODE === "simulation" ? null : (cfg.ALLORA_FUND_TOPIC_ID ?? null),
    showcaseTopic: { id: cfg.ALLORA_SHOWCASE_TOPIC_ID, network: cfg.ALLORA_SHOWCASE_NETWORK },
    features: {
      devWallet: cfg.DEV_WALLET_ENABLED,
      simulationLab: cfg.SIMULATION_LAB_ENABLED,
      demoParticipants: cfg.DEMO_PARTICIPANT_SIMULATION,
      shortWindows: cfg.DEMO_SHORT_WINDOWS,
      intentParser: cfg.INTENT_PARSER,
      embeddedDatabase: cfg.databaseDriver === "embedded",
    },
    links: {
      website: "https://www.allora.network/",
      docs: "https://docs.allora.network/",
      whitepaper: "https://doi.org/10.70235/allora.0x10001",
      explorer: net.explorerUrl,
      developerPortal: "https://developer.allora.network",
      networks: "https://docs.allora.network/reference/networks",
      faucet: alloraNetwork(cfg, "testnet").faucetUrl,
    },
    independenceNotice: INDEPENDENCE_NOTICE,
  };
}
