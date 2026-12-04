"use client";

/**
 * WalletConnect (Reown AppKit). One modal lists the wallets in this browser and the rest of the
 * WalletConnect directory: MetaMask, Phantom, Rabby, Coinbase, Trust, Keplr, OKX, Bitget,
 * Solflare, Unisat, Xverse, TronLink, and the others. Connecting does not require an Allora address.
 */
import { BitcoinAdapter } from "@reown/appkit-adapter-bitcoin";
import { SolanaAdapter } from "@reown/appkit-adapter-solana";
import { TronAdapter } from "@reown/appkit-adapter-tron";
import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
import { createAppKit, type AppKit } from "@reown/appkit/react";
import { arbitrum, base, bitcoin, mainnet, optimism, polygon, solana, tronMainnet, type AppKitNetwork } from "@reown/appkit/networks";
import { TronLinkAdapter } from "@tronweb3/tronwallet-adapter-tronlink";

/** Reown's published demo id. Their examples use it for localhost only. */
const LOCAL_DEMO_PROJECT_ID = "b56e18d47c72ab683b10814fe9495694";

const FEATURED = [
  "c57ca95b47569778a828d19178114f4db188b89b763c899ba0be274e97267d96", // MetaMask
  "a797aa35c0fadbfc1a53e7f675162ed5226968b44a19ee3d24385c64d1d3c393", // Phantom
  "18388be9ac2d02726dbac9777c96efaac06d744b2f6d580fccdd4127a6d01fd1", // Rabby
  "d0ca99ff52b99abc48743dad0f7fc891e041be73574f7fac4afe5d4bb83845c8", // Coinbase Wallet
  "4622a2b2d6af1c9844944291e5e7351a6aa24cd7b23099efac1b2fd875da31a0", // Trust
  "6adb6082c909901b9e7189af3a4a0223102cd6f8d5c39e39f3d49acb92b578bb", // Keplr
  "971e689d0a5be527bac79629b4ee9b925e82208e5168b733496a09c0faed0709", // OKX
  "38f5d18bd8522c244bdd70cb4a68e0e718865155811c043f052fb9f1c51de662", // Bitget
  "1ca0bdd4747578705b1939af023d120677c64fe6ca76add81fda36e350605e79", // Solflare
  "2a87d74ae02e10bdd1f51f7ce6c4e1cc53cd5f2c0b6b5ad0d7b3007d2b13de7b", // Xverse
];

const evm = [mainnet, polygon, arbitrum, base, optimism] as unknown as AppKitNetwork[];
const networks = [mainnet, polygon, arbitrum, base, optimism, solana, bitcoin, tronMainnet] as unknown as [AppKitNetwork, ...AppKitNetwork[]];

let kit: AppKit | undefined;

export function resolveWalletConnectProjectId(configured: string | null | undefined): string | null {
  const explicit = configured?.trim();
  if (explicit) return explicit;
  if (typeof window === "undefined") return null;
  const host = window.location.hostname;
  if (host === "localhost" || host === "127.0.0.1") return LOCAL_DEMO_PROJECT_ID;
  return null;
}

export function ensureWalletModal(projectId: string): AppKit {
  if (kit) return kit;
  const origin = window.location.origin;
  const wagmi = new WagmiAdapter({ projectId, networks: evm });
  kit = createAppKit({
    adapters: [
      wagmi,
      new SolanaAdapter(),
      new BitcoinAdapter(),
      new TronAdapter({ walletAdapters: [new TronLinkAdapter({ checkTimeout: 3000, openAppWithDeeplink: false })] }),
    ],
    networks,
    defaultNetwork: mainnet,
    projectId,
    metadata: {
      name: "Allora Global",
      description: "Plans that actually happen, on the Allora Network.",
      url: origin,
      icons: [`${origin}/favicon.ico`],
    },
    themeMode: "dark",
    themeVariables: { "--w3m-accent": "#ff6200" },
    featuredWalletIds: FEATURED,
    allWallets: "SHOW",
    enableEIP6963: true,
    enableInjected: true,
    enableWalletConnect: true,
    features: { analytics: false, email: false, socials: false, swaps: false, onramp: false, history: false },
  });
  return kit;
}

export async function disconnectWalletModal() {
  await kit?.disconnect();
}
