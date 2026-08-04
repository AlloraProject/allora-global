"use client";

/**
 * Allora wallet adapters. Keplr and Leap expose the same injected API (window.keplr / window.leap);
 * the development wallet is an in-browser key for local testing that produces real signatures and
 * is never meant to hold real funds. Chain parameters come from GET /api/config/public, which
 * mirrors the Cosmos chain registry entries for allora-testnet-1 / allora-mainnet-1.
 */
import { Secp256k1HdWallet, type StdSignDoc } from "@cosmjs/amino";
import { Bip39, Random } from "@cosmjs/crypto";
import { toBase64, toUtf8 } from "@cosmjs/encoding";
import { DirectSecp256k1HdWallet, Registry, type OfflineSigner } from "@cosmjs/proto-signing";
import { GasPrice, SigningStargateClient, defaultRegistryTypes } from "@cosmjs/stargate";
import { FUND_TOPIC_TYPE_URL, FundTopicRequestType } from "@allora-global/shared/allora";
import type { ChainConfigDto, OperationDto } from "@allora-global/shared/contracts";
import type { WalletProvider } from "@allora-global/shared/domain";

interface InjectedWallet {
  enable(chainId: string): Promise<void>;
  experimentalSuggestChain(chainInfo: unknown): Promise<void>;
  getKey(chainId: string): Promise<{ bech32Address: string; pubKey: Uint8Array; name: string; isNanoLedger: boolean }>;
  signArbitrary(chainId: string, signer: string, data: string): Promise<{ pub_key: { type: string; value: string }; signature: string }>;
  getOfflineSigner(chainId: string): OfflineSigner;
}

declare global {
  interface Window {
    keplr?: InjectedWallet;
    leap?: InjectedWallet;
  }
}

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

const DEV_KEY = "allora-global:dev-wallet-mnemonic";

function injected(provider: WalletProvider): InjectedWallet | undefined {
  if (typeof window === "undefined") return undefined;
  return provider === "keplr" ? window.keplr : provider === "leap" ? window.leap : undefined;
}

export function detectProviders(devEnabled: boolean): Array<{ provider: WalletProvider; installed: boolean }> {
  return [
    { provider: "keplr" as const, installed: Boolean(injected("keplr")) },
    { provider: "leap" as const, installed: Boolean(injected("leap")) },
    ...(devEnabled ? [{ provider: "dev" as const, installed: true }] : []),
  ];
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

export async function connectWallet(provider: WalletProvider, chain: ChainConfigDto): Promise<ConnectedWallet> {
  if (provider === "dev") {
    const wallet = await Secp256k1HdWallet.fromMnemonic(devMnemonic(), { prefix: chain.bech32Prefix });
    const [account] = await wallet.getAccounts();
    return { provider, address: account!.address, pubKey: toBase64(account!.pubkey), label: "Development wallet (throwaway key)" };
  }
  const w = injected(provider);
  if (!w) throw new WalletError("wallet_unavailable", `${provider === "keplr" ? "Keplr" : "Leap"} is not installed in this browser`);
  try {
    await w.experimentalSuggestChain(chainInfo(chain));
    await w.enable(chain.chainId);
    const key = await w.getKey(chain.chainId);
    if (!key.bech32Address.startsWith(`${chain.bech32Prefix}1`)) throw new WalletError("wrong_network", "The wallet returned an address for a different network");
    return { provider, address: key.bech32Address, pubKey: toBase64(key.pubKey), label: key.name || provider };
  } catch (error) {
    if (error instanceof WalletError) throw error;
    if (isRejection(error)) throw new WalletError("user_rejected", "The connection request was rejected in the wallet");
    throw new WalletError("wallet_unavailable", (error as Error).message);
  }
}

/** Sign arbitrary text with ADR-036 (no transaction, no fee). */
export async function signArbitrary(provider: WalletProvider, chain: ChainConfigDto, address: string, data: string): Promise<{ pubKey: string; signature: string }> {
  if (provider === "dev") {
    const wallet = await Secp256k1HdWallet.fromMnemonic(devMnemonic(), { prefix: chain.bech32Prefix });
    const [account] = await wallet.getAccounts();
    if (account!.address !== address) throw new WalletError("wallet_unavailable", "This browser's development wallet is not the linked address");
    const { signature } = await wallet.signAmino(address, adr36SignDoc(address, data));
    return { pubKey: signature.pub_key.value as string, signature: signature.signature };
  }
  const w = injected(provider);
  if (!w) throw new WalletError("wallet_unavailable", "The linked wallet extension is not available in this browser");
  try {
    const result = await w.signArbitrary(chain.chainId, address, data);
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
export async function signAndBroadcastFundTopic(provider: WalletProvider, chain: ChainConfigDto, op: OperationDto): Promise<string> {
  const prepared = op.preparedMessage;
  if (!prepared) throw new WalletError("broadcast_failed", "This operation has no prepared message");
  if (prepared.chainId !== chain.chainId) throw new WalletError("wrong_network", `Prepared for ${prepared.chainId}, but the app is configured for ${chain.chainId}`);
  let signer: OfflineSigner;
  if (provider === "dev") {
    signer = await DirectSecp256k1HdWallet.fromMnemonic(devMnemonic(), { prefix: chain.bech32Prefix });
  } else {
    const w = injected(provider);
    if (!w) throw new WalletError("wallet_unavailable", "The linked wallet extension is not available");
    const key = await w.getKey(chain.chainId);
    if (key.isNanoLedger) throw new WalletError("ledger_unsupported", "FundTopic has no amino encoding, so Ledger signing is not supported yet");
    signer = w.getOfflineSigner(chain.chainId);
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
    if (isRejection(error)) throw new WalletError("user_rejected", "The transaction was rejected in the wallet");
    throw new WalletError("broadcast_failed", (error as Error).message);
  }
}

export const providerLabel: Record<WalletProvider, string> = { keplr: "Keplr", leap: "Leap", dev: "Development wallet" };
