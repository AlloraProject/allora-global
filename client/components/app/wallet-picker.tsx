"use client";

import { useAppKit, useAppKitAccount, useAppKitNetwork } from "@reown/appkit/react";
import { useEffect, useRef, useState } from "react";
import { disconnectWalletModal, ensureWalletModal } from "@/lib/appkit";
import { shortAddress } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";

function ConnectedWallet({ projectId }: { projectId: string }) {
  ensureWalletModal(projectId);
  const { open } = useAppKit();
  const account = useAppKitAccount();
  const network = useAppKitNetwork();
  const toast = useToast();
  const [pending, setPending] = useState<"connect" | "disconnect" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const wasConnected = useRef(false);

  useEffect(() => {
    if (account.isConnected && !wasConnected.current && account.address) {
      toast.push({ tone: "success", title: "Wallet connected", description: shortAddress(account.address, 8, 6) });
    }
    wasConnected.current = account.isConnected;
  }, [account.address, account.isConnected, toast]);

  async function connect() {
    setError(null);
    setPending("connect");
    try {
      await open();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The wallet list could not be opened");
    } finally {
      setPending(null);
    }
  }

  async function disconnect() {
    setError(null);
    setPending("disconnect");
    try {
      await disconnectWalletModal();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The wallet could not be disconnected");
    } finally {
      setPending(null);
    }
  }

  if (account.isConnected && account.address) {
    const chain = network.caipNetwork?.name ?? network.caipNetworkId ?? "WalletConnect";
    return (
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-3 rounded-[12px] border border-ink-750 p-3">
          <div className="min-w-0">
            <p className="text-sm font-medium text-fog-100">{chain}</p>
            <p className="num truncate text-xs text-fog-400">{account.address}</p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => void disconnect()} loading={pending === "disconnect"}>
            Disconnect
          </Button>
        </div>
        <FormError message={error} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 rounded-[12px] border border-ink-750 p-3">
        <div>
          <p className="text-sm font-medium text-fog-100">WalletConnect</p>
          <p className="text-xs text-fog-400">MetaMask, Phantom, Rabby, Coinbase, Trust, Keplr, OKX, Bitget, Solflare, Unisat, Xverse, TronLink, and more.</p>
        </div>
        <Button size="sm" variant="pulse" onClick={() => void connect()} loading={pending === "connect" || account.status === "connecting"}>
          Connect
        </Button>
      </div>
      <FormError message={error} />
    </div>
  );
}

export function WalletPicker({ projectId }: { projectId: string }) {
  let failure: string | null = null;
  try {
    ensureWalletModal(projectId);
  } catch (caught) {
    failure = caught instanceof Error ? caught.message : "WalletConnect could not start";
  }
  if (failure) return <FormError message={failure} />;
  return <ConnectedWallet projectId={projectId} />;
}
