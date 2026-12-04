"use client";

/**
 * Allora wallet adapters. An Allora address is a Cosmos address (`allo…`, coin type 118).
 * Keplr, Leap, Cosmostation, OKX, Bitget, Ctrl, Coin98, Compass and Station expose that API
 * in the browser. WalletConnect covers every other wallet that can sign the same chain,
 * including mobile wallets. The development wallet is an in-browser key for local testing:
 * real signatures, never meant to hold real funds.
 *
 * Ethereum and Solana wallets are not offered. Their signatures cannot prove an `allo` address.
 */
import { Secp256k1HdWallet, type StdSignDoc } from "@cosmjs/amino";
import { Bip39, Random } from "@cosmjs/crypto";
import { toBase64, toUtf8 } from "@cosmjs/encoding";
import { DirectSecp256k1HdWallet, Registry, type OfflineSigner } from "@cosmjs/proto-signing";
import { GasPrice, SigningStargateClient, defaultRegistryTypes } from "@cosmjs/stargate";
import { FUND_TOPIC_TYPE_URL, FundTopicRequestType } from "@allora-global/shared/allora";
import type { ChainConfigDto, OperationDto } from "@allora-global/shared/contracts";
import type { WalletProvider } from "@allora-global/shared/domain";

export interface InjectedWallet {
  enable(chainId: string): Promise<void>;
  experimentalSuggestChain?(chainInfo: unknown): Promise<void>;
  getKey(chainId: string): Promise<{ bech32Address: string; pubKey: Uint8Array; name: string; isNanoLedger: boolean }>;
  signArbitrary(chainId: string, signer: string, data: string): Promise<{ pub_key: { type: string; value: string }; signature: string }>;
  getOfflineSigner(chainId: string): OfflineSigner;
}

interface ExtensionWallet {
  provider: Exclude<WalletProvider, "dev" | "walletconnect">;
  label: string;
  site: string;
  /** Property paths on `window`, first match that implements the Keplr API wins. */
  paths: string[][];
}

const EXTENSIONS: ExtensionWallet[] = [
  { provider: "keplr", label: "Keplr", site: "https://www.keplr.app/", paths: [["keplr"]] },
  { provider: "leap", label: "Leap", site: "https://www.leapwallet.io/", paths: [["leap"]] },
  { provider: "cosmostation", label: "Cosmostation", site: "https://www.cosmostation.io/", paths: [["cosmostation", "providers", "keplr"]] },
  { provider: "okx", label: "OKX Wallet", site: "https://web3.okx.com/", paths: [["okxwallet", "keplr"]] },
  { provider: "bitget", label: "Bitget Wallet", site: "https://web3.bitget.com/", paths: [["bitgetWallet", "keplr"], ["bitkeep", "keplr"]] },
  { provider: "ctrl", label: "Ctrl Wallet", site: "https://ctrl.xyz/", paths: [["xfi", "keplr"]] },
  { provider: "coin98", label: "Coin98", site: "https://coin98.com/wallet", paths: [["coin98", "keplr"]] },
  { provider: "compass", label: "Compass", site: "https://compasswallet.io/", paths: [["compass"]] },
  { provider: "station", label: "Station", site: "https://station.terra.money/", paths: [["station", "keplr"]] },
];

export class WalletError extends Error {
  constructor(
    readonly reason: "user_rejected" | "wallet_unavailable" | "wrong_network" | "broadcast_failed" | "ledger_unsupported",
    message: string,
  ) {
    super(message);
    this.name = "WalletError";
  }
}

export interface ConnectedWallet {
  provider: WalletProvider;
  address: string;
  pubKey: string;
  label: string;
}

export interface WalletChoice {
  provider: WalletProvider;
  label: string;
  installed: boolean;
  site: string | null;
  blurb: string;
}

export interface WalletSessionOptions {
  walletConnectProjectId?: string | null;
}

const DEV_KEY = "allora-global:dev-wallet-mnemonic";

function readPath(path: string[]): unknown {
  let current: unknown = window;
  for (const key of path) {
    if (!current || typeof current !== "object") return undefined;
    try {
      current = (current as Record<string, unknown>)[key];
    } catch {
      return undefined;
    }
  }
  return current;
}

function isInjected(value: unknown): value is InjectedWallet {
  if (!value || typeof value !== "object") return false;
  const wallet = value as Partial<InjectedWallet>;
  return typeof wallet.enable === "function" && typeof wallet.getKey === "function" && typeof wallet.signArbitrary === "function" && typeof wallet.getOfflineSigner === "function";
}

function extension(provider: WalletProvider): ExtensionWallet | undefined {
  return EXTENSIONS.find((item) => item.provider === provider);
}

export function findInjected(provider: WalletProvider): InjectedWallet | undefined {
  if (typeof window === "undefined") return undefined;
  const entry = extension(provider);
  if (!entry) return undefined;
  for (const path of entry.paths) {
    const found = readPath(path);
    if (isInjected(found)) return found;
  }
  return undefined;
}

export function detectProviders(devEnabled: boolean, walletConnectProjectId: string | null, probeExtensions = true): WalletChoice[] {
  const extensions = EXTENSIONS.map((item) => ({
    provider: item.provider,
    label: item.label,
    installed: probeExtensions && Boolean(findInjected(item.provider)),
    site: item.site,
    blurb: "Adds Allora in the wallet, then signs a one-time challenge. No transaction, no fee.",
  }));
  const ready = extensions.filter((item) => item.installed);
  const missing = extensions.filter((item) => !item.installed);
  const walletConnect: WalletChoice = {
    provider: "walletconnect",
    label: "WalletConnect",
    installed: Boolean(walletConnectProjectId?.trim()),
    site: null,
    blurb: walletConnectProjectId?.trim()
      ? "Any other wallet that can sign for Allora, including mobile wallets. Scan the code it shows."
      : "Mobile and other WalletConnect wallets need a project id on this deployment.",
  };
  const dev: WalletChoice[] = devEnabled
    ? [{ provider: "dev", label: "Development wallet", installed: true, site: null, blurb: "A throwaway key kept in this browser. Real signatures, never real funds." }]
    : [];
  return [walletConnect, ...ready, ...missing, ...dev];
}

function chainInfo(chain: ChainConfigDto) {
  const gas = Number(chain.gasPrice.amount);
  const currency = { coinDenom: chain.displayDenom, coinMinimalDenom: chain.baseDenom, coinDecimals: chain.decimals };
  return {
    chainId: chain.chainId,
    chainName: chain.chainName,
    rpc: chain.rpcUrl,
    rest: chain.restUrl,
    bip44: { coinType: chain.coinType },
    bech32Config: {
      bech32PrefixAccAddr: chain.bech32Prefix,
      bech32PrefixAccPub: `${chain.bech32Prefix}pub`,
      bech32PrefixValAddr: `${chain.bech32Prefix}valoper`,
      bech32PrefixValPub: `${chain.bech32Prefix}valoperpub`,
      bech32PrefixConsAddr: `${chain.bech32Prefix}valcons`,
      bech32PrefixConsPub: `${chain.bech32Prefix}valconspub`,
    },
    currencies: [currency],
    feeCurrencies: [{ ...currency, gasPriceStep: { low: gas, average: gas, high: Math.round(gas * 1.2) } }],
    stakeCurrency: currency,
    features: [],
  };
}

function isRejection(error: unknown): boolean {
  const msg = String((error as Error)?.message ?? error).toLowerCase();
  return msg.includes("rejected") || msg.includes("denied") || msg.includes("cancel");
}

function devMnemonic(): string {
  let mnemonic = localStorage.getItem(DEV_KEY);
  if (!mnemonic) {
    mnemonic = Bip39.encode(Random.getBytes(16)).toString();
    localStorage.setItem(DEV_KEY, mnemonic);
  }
  return mnemonic;
}

export function forgetDevWallet() {
  localStorage.removeItem(DEV_KEY);
}

/** ADR-036 sign document, identical to the one the server reconstructs for verification. */
export function adr36SignDoc(signer: string, data: string): StdSignDoc {
  return {
    chain_id: "",
    account_number: "0",
    sequence: "0",
    fee: { gas: "0", amount: [] },
    msgs: [{ type: "sign/MsgSignData", value: { signer, data: toBase64(toUtf8(data)) } }],
    memo: "",
  };
}

function requireAllo(address: string, chain: ChainConfigDto, label: string) {
  if (!address.startsWith(`${chain.bech32Prefix}1`)) throw new WalletError("wrong_network", `${label} returned an address that is not an Allora address`);
}

async function connectInjected(provider: ExtensionWallet["provider"], chain: ChainConfigDto): Promise<ConnectedWallet> {
  const entry = extension(provider)!;
  const wallet = findInjected(provider);
  if (!wallet) throw new WalletError("wallet_unavailable", `${entry.label} is not installed in this browser`);
  try {
    if (wallet.experimentalSuggestChain) {
      try {
        await wallet.experimentalSuggestChain(chainInfo(chain));
      } catch (error) {
        if (isRejection(error)) throw new WalletError("user_rejected", "Adding Allora was rejected in the wallet");
      }
    }
    await wallet.enable(chain.chainId);
    const key = await wallet.getKey(chain.chainId);
    requireAllo(key.bech32Address, chain, entry.label);
    return { provider, address: key.bech32Address, pubKey: toBase64(key.pubKey), label: key.name || entry.label };
  } catch (error) {
    if (error instanceof WalletError) throw error;
    if (isRejection(error)) throw new WalletError("user_rejected", "The connection request was rejected in the wallet");
    throw new WalletError("wallet_unavailable", (error as Error).message);
  }
}

export async function connectWallet(provider: WalletProvider, chain: ChainConfigDto, options?: WalletSessionOptions): Promise<ConnectedWallet> {
  if (provider === "dev") {
    const wallet = await Secp256k1HdWallet.fromMnemonic(devMnemonic(), { prefix: chain.bech32Prefix });
    const [account] = await wallet.getAccounts();
    return { provider, address: account!.address, pubKey: toBase64(account!.pubkey), label: "Development wallet (throwaway key)" };
  }
  if (provider === "walletconnect") {
    const { connectWalletConnect } = await import("@/lib/walletconnect");
    return connectWalletConnect(chain, options?.walletConnectProjectId);
  }
  return connectInjected(provider, chain);
}

/** Sign arbitrary text with ADR-036 (no transaction, no fee). */
export async function signArbitrary(provider: WalletProvider, chain: ChainConfigDto, address: string, data: string, options?: WalletSessionOptions): Promise<{ pubKey: string; signature: string }> {
  if (provider === "dev") {
    const wallet = await Secp256k1HdWallet.fromMnemonic(devMnemonic(), { prefix: chain.bech32Prefix });
    const [account] = await wallet.getAccounts();
    if (account!.address !== address) throw new WalletError("wallet_unavailable", "This browser's development wallet is not the linked address");
    const { signature } = await wallet.signAmino(address, adr36SignDoc(address, data));
    return { pubKey: signature.pub_key.value as string, signature: signature.signature };
  }
  if (provider === "walletconnect") {
    const { signWalletConnect } = await import("@/lib/walletconnect");
    return signWalletConnect(chain, address, data, options?.walletConnectProjectId);
  }
  const wallet = findInjected(provider);
  const label = extension(provider)?.label ?? "The wallet";
  if (!wallet) throw new WalletError("wallet_unavailable", `${label} is not available in this browser`);
  try {
    const result = await wallet.signArbitrary(chain.chainId, address, data);
    return { pubKey: result.pub_key.value, signature: result.signature };
  } catch (error) {
    if (isRejection(error)) throw new WalletError("user_rejected", "The signature request was rejected in the wallet");
    throw new WalletError("wallet_unavailable", (error as Error).message);
  }
}

/**
 * Sign and broadcast the exact FundTopic message the server prepared. Only the server can mark the
 * operation confirmed, after it finds the transaction on chain.
 */
export async function signAndBroadcastFundTopic(provider: WalletProvider, chain: ChainConfigDto, op: OperationDto, options?: WalletSessionOptions): Promise<string> {
  const prepared = op.preparedMessage;
  if (!prepared) throw new WalletError("broadcast_failed", "This operation has no prepared message");
  if (prepared.chainId !== chain.chainId) throw new WalletError("wrong_network", `Prepared for ${prepared.chainId}, but the app is configured for ${chain.chainId}`);
  let signer: OfflineSigner;
  if (provider === "dev") {
    signer = await DirectSecp256k1HdWallet.fromMnemonic(devMnemonic(), { prefix: chain.bech32Prefix });
  } else if (provider === "walletconnect") {
    const { walletConnectSigner } = await import("@/lib/walletconnect");
    signer = await walletConnectSigner(chain, prepared.value.sender!, options?.walletConnectProjectId);
  } else {
    const wallet = findInjected(provider);
    const label = extension(provider)?.label ?? "The wallet";
    if (!wallet) throw new WalletError("wallet_unavailable", `${label} is not available in this browser`);
    const key = await wallet.getKey(chain.chainId);
    if (key.isNanoLedger) throw new WalletError("ledger_unsupported", "FundTopic has no amino encoding, so Ledger signing is not supported yet");
    signer = wallet.getOfflineSigner(chain.chainId);
  }
  const registry = new Registry([...defaultRegistryTypes, [FUND_TOPIC_TYPE_URL, FundTopicRequestType]]);
  try {
    const client = await SigningStargateClient.connectWithSigner(chain.rpcUrl, signer, { registry, gasPrice: GasPrice.fromString(prepared.gasPrice) });
    const result = await client.signAndBroadcast(
      prepared.value.sender!,
      [{ typeUrl: prepared.typeUrl, value: { sender: prepared.value.sender, topicId: BigInt(prepared.value.topicId!), amount: prepared.value.amount } }],
      "auto",
      prepared.memo,
    );
    return result.transactionHash;
  } catch (error) {
    if (error instanceof WalletError) throw error;
    if (isRejection(error)) throw new WalletError("user_rejected", "The transaction was rejected in the wallet");
    throw new WalletError("broadcast_failed", (error as Error).message);
  }
}

export async function disconnectProvider(provider: WalletProvider, options?: WalletSessionOptions) {
  if (provider !== "walletconnect") return;
  const { disconnectWalletConnect } = await import("@/lib/walletconnect");
  await disconnectWalletConnect(options?.walletConnectProjectId);
}

export const providerLabel: Record<WalletProvider, string> = {
  keplr: "Keplr",
  leap: "Leap",
  cosmostation: "Cosmostation",
  okx: "OKX Wallet",
  bitget: "Bitget Wallet",
  ctrl: "Ctrl Wallet",
  coin98: "Coin98",
  compass: "Compass",
  station: "Station",
  walletconnect: "WalletConnect",
  dev: "Development wallet",
};
