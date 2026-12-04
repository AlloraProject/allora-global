"use client";

/**
 * WalletConnect for any wallet that can sign the Allora chain: Keplr mobile, Leap mobile,
 * Cosmostation, and the rest of the Cosmos wallets in the WalletConnect registry.
 * The session is held by the Sign Client. Ownership is still proved with ADR-036 (`cosmos_signAmino`),
 * and FundTopic is signed with `cosmos_signDirect` and broadcast by this app.
 */
import { encodeSecp256k1Signature } from "@cosmjs/amino";
import { fromBase64, toBase64 } from "@cosmjs/encoding";
import type { OfflineDirectSigner } from "@cosmjs/proto-signing";
import type { ChainConfigDto } from "@allora-global/shared/contracts";
import { WalletError, adr36SignDoc, type ConnectedWallet } from "@/lib/wallet";

interface WcSession {
  topic: string;
  namespaces: { cosmos?: { accounts?: string[] } };
}

interface WcClient {
  session: { getAll(): WcSession[] };
  connect(options: {
    requiredNamespaces: Record<string, { methods: string[]; chains: string[]; events: string[] }>;
  }): Promise<{ uri?: string; approval(): Promise<WcSession> }>;
  request<T>(args: { topic: string; chainId: string; request: { method: string; params: unknown } }): Promise<T>;
  disconnect(args: { topic: string; reason: { code: number; message: string } }): Promise<void>;
}

interface WcModal {
  openModal(options: { uri: string }): Promise<void>;
  closeModal(): void;
  subscribeModal(callback: (state: { open: boolean }) => void): void;
}

const clients = new Map<string, Promise<WcClient>>();

function requireProjectId(projectId: string | null | undefined): string {
  const id = projectId?.trim();
  if (!id) throw new WalletError("wallet_unavailable", "WalletConnect is not configured for this deployment");
  return id;
}

async function clientFor(projectId: string): Promise<WcClient> {
  let pending = clients.get(projectId);
  if (!pending) {
    pending = (async () => {
      const { default: SignClient } = await import("@walletconnect/sign-client");
      const client = await SignClient.init({
        projectId,
        metadata: {
          name: "Allora Global",
          description: "Plans that actually happen, on the Allora Network.",
          url: window.location.origin,
          icons: [`${window.location.origin}/favicon.ico`],
        },
      });
      return client as unknown as WcClient;
    })();
    clients.set(projectId, pending);
  }
  return pending;
}

function caip(chainId: string) {
  return `cosmos:${chainId}`;
}

function addressOn(session: WcSession, chainId: string): string | null {
  const prefix = `${caip(chainId)}:`;
  const account = session.namespaces.cosmos?.accounts?.find((entry) => entry.startsWith(prefix));
  return account ? account.slice(prefix.length) : null;
}

function sessionFor(client: WcClient, chainId: string, address?: string): WcSession | undefined {
  return client.session.getAll().find((session) => {
    const found = addressOn(session, chainId);
    return Boolean(found && (!address || found === address));
  });
}

async function pair(client: WcClient, projectId: string, chainId: string): Promise<WcSession> {
  const { WalletConnectModal } = await import("@walletconnect/modal");
  const modal = new WalletConnectModal({
    projectId,
    themeMode: "dark",
    themeVariables: { "--wcm-accent-color": "#ff6200", "--wcm-background-color": "#1b1611" },
  }) as unknown as WcModal;
  const { uri, approval } = await client.connect({
    requiredNamespaces: {
      cosmos: {
        methods: ["cosmos_getAccounts", "cosmos_signAmino", "cosmos_signDirect"],
        chains: [caip(chainId)],
        events: ["chainChanged", "accountsChanged"],
      },
    },
  });
  if (uri) await modal.openModal({ uri });
  let opened = false;
  const closed = new Promise<never>((_, reject) => {
    modal.subscribeModal((state) => {
      if (state.open) opened = true;
      else if (opened) reject(new WalletError("user_rejected", "The wallet connection was closed"));
    });
  });
  try {
    return await Promise.race([approval(), closed]);
  } finally {
    modal.closeModal();
  }
}

function alloAddress(address: string, chain: ChainConfigDto): string {
  if (!address.startsWith(`${chain.bech32Prefix}1`)) {
    throw new WalletError("wrong_network", "That wallet approved an address that is not an Allora address");
  }
  return address;
}

export async function connectWalletConnect(chain: ChainConfigDto, projectId: string | null | undefined): Promise<ConnectedWallet> {
  const id = requireProjectId(projectId);
  const client = await clientFor(id);
  const existing = sessionFor(client, chain.chainId);
  const session = existing ?? (await pair(client, id, chain.chainId));
  const address = addressOn(session, chain.chainId);
  if (!address) throw new WalletError("wrong_network", "The wallet did not approve an account on Allora");
  return { provider: "walletconnect", address: alloAddress(address, chain), pubKey: "", label: "WalletConnect" };
}

interface AminoSignature {
  signature?: { signature?: string; pub_key?: { value?: string } };
}

export async function signWalletConnect(chain: ChainConfigDto, address: string, data: string, projectId: string | null | undefined): Promise<{ pubKey: string; signature: string }> {
  const id = requireProjectId(projectId);
  const client = await clientFor(id);
  const session = sessionFor(client, chain.chainId, address);
  if (!session) throw new WalletError("wallet_unavailable", "The WalletConnect session expired. Connect the wallet again.");
  try {
    const result = await client.request<AminoSignature>({
      topic: session.topic,
      chainId: caip(chain.chainId),
      request: { method: "cosmos_signAmino", params: { signerAddress: address, signDoc: adr36SignDoc(address, data) } },
    });
    const signature = result.signature?.signature;
    const pubKey = result.signature?.pub_key?.value;
    if (!signature || !pubKey) throw new WalletError("wallet_unavailable", "The wallet returned an incomplete signature");
    return { pubKey, signature };
  } catch (error) {
    if (error instanceof WalletError) throw error;
    const message = String((error as Error)?.message ?? error);
    if (/reject|denied|cancel/i.test(message)) throw new WalletError("user_rejected", "The signature request was rejected in the wallet");
    throw new WalletError("wallet_unavailable", message);
  }
}

interface DirectSignature {
  signature?: { signature?: string };
}

export async function walletConnectSigner(chain: ChainConfigDto, address: string, projectId: string | null | undefined): Promise<OfflineDirectSigner> {
  const id = requireProjectId(projectId);
  const client = await clientFor(id);
  const session = sessionFor(client, chain.chainId, address);
  if (!session) throw new WalletError("wallet_unavailable", "The WalletConnect session expired. Connect the wallet again.");
  const listed = await client.request<unknown>({
    topic: session.topic,
    chainId: caip(chain.chainId),
    request: { method: "cosmos_getAccounts", params: {} },
  });
  const accounts = (Array.isArray(listed) ? listed : listed && typeof listed === "object" && Array.isArray((listed as { accounts?: unknown }).accounts) ? (listed as { accounts: unknown[] }).accounts : []).filter(
    (item): item is { address?: string; pubkey?: string; pubKey?: string } => Boolean(item) && typeof item === "object",
  );
  const matched = accounts.find((item) => item.address === address) ?? accounts[0];
  const pubKeyValue = matched?.pubkey ?? matched?.pubKey;
  if (!pubKeyValue) throw new WalletError("wallet_unavailable", "The wallet did not share the public key for this address");
  const pubkey = fromBase64(pubKeyValue);
  return {
    async getAccounts() {
      return [{ address, algo: "secp256k1" as const, pubkey }];
    },
    async signDirect(signerAddress, signDoc) {
      const result = await client.request<DirectSignature>({
        topic: session.topic,
        chainId: caip(chain.chainId),
        request: {
          method: "cosmos_signDirect",
          params: {
            signerAddress,
            signDoc: {
              chainId: signDoc.chainId,
              accountNumber: signDoc.accountNumber.toString(),
              authInfoBytes: toBase64(signDoc.authInfoBytes),
              bodyBytes: toBase64(signDoc.bodyBytes),
            },
          },
        },
      });
      const signature = result.signature?.signature;
      if (!signature) throw new WalletError("broadcast_failed", "The wallet returned no transaction signature");
      return { signed: signDoc, signature: encodeSecp256k1Signature(pubkey, fromBase64(signature)) };
    },
  };
}

export async function disconnectWalletConnect(projectId: string | null | undefined) {
  const id = projectId?.trim();
  if (!id) return;
  const client = await clientFor(id);
  await Promise.all(
    client.session.getAll().map((session) => client.disconnect({ topic: session.topic, reason: { code: 6000, message: "Unlinked in Allora Global" } }).catch(() => undefined)),
  );
}
