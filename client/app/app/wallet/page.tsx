"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Droplets, ExternalLink, Unlink } from "lucide-react";
import { useRef, useState, useSyncExternalStore } from "react";
import type { OperationDto, WalletChallengeDto, WalletLinkDto } from "@allora-global/shared/contracts";
import type { WalletProvider } from "@allora-global/shared/domain";
import { api, ApiError, errorMessage, newIdempotencyKey } from "@/lib/api";
import { amount, shortAddress, when } from "@/lib/format";
import { keys, useConfig, useMe, useOperations, useWallet } from "@/lib/queries";
import { resolveWalletConnectProjectId } from "@/lib/appkit";
import { WalletPicker } from "@/components/app/wallet-picker";
import { connectWallet, disconnectProvider, providerLabel, signAndBroadcastFundTopic, signArbitrary, WalletError, type WalletChoice } from "@/lib/wallet";
import { Badge, ExecutionBadge, LiveTag, OperationStatusBadge, SimulatedTag } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, FormError, Input } from "@/components/ui/form";
import { HashText, KeyValue } from "@/components/ui/data";
import { EmptyState, ErrorState, Notice, SkeletonList } from "@/components/ui/feedback";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/panel";
import { useToast } from "@/components/ui/toast";

function walletErrorText(error: unknown) {
  if (error instanceof WalletError) return error.message;
  if (error instanceof ApiError && error.code === "INVALID_SIGNATURE") return "The wallet signature did not verify. Make sure you signed with the address shown.";
  if (error instanceof ApiError && error.code === "WALLET_IN_USE") return "This address is already linked to another account.";
  return errorMessage(error);
}

export default function WalletPage() {
  const me = useMe();
  const config = useConfig();
  const wallet = useWallet();
  const operations = useOperations();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [fundOpen, setFundOpen] = useState(false);
  const [fundAmount, setFundAmount] = useState("1");
  const [liveStep, setLiveStep] = useState<string | null>(null);
  const fundKey = useRef(newIdempotencyKey());
  const chain = config.data?.chain;
  const browser = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
  const walletConnectProjectId = resolveWalletConnectProjectId(browser ? (config.data?.walletConnectProjectId ?? null) : null);
  const session = { walletConnectProjectId };

  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.wallet }),
      queryClient.invalidateQueries({ queryKey: keys.operations }),
      queryClient.invalidateQueries({ queryKey: keys.me }),
    ]);

  const link = useMutation({
    mutationFn: async (provider: WalletProvider) => {
      if (!chain) throw new Error("Configuration not loaded");
      const connected = await connectWallet(provider, chain, session);
      const challenge = await api<WalletChallengeDto>("/api/wallet/challenge", { method: "POST", body: { address: connected.address, provider } });
      const signed = await signArbitrary(provider, chain, connected.address, challenge.message, session);
      return api<WalletLinkDto>("/api/wallet/verify", { method: "POST", body: { challengeId: challenge.challengeId, ...signed } });
    },
    onSuccess: async (linked) => {
      await invalidate();
      toast.push({ tone: "success", title: "Wallet verified", description: `${shortAddress(linked.address)} is now linked to your account.` });
    },
  });

  const unlink = useMutation({
    mutationFn: async (link: { id: string; provider: WalletChoice["provider"] }) => {
      await api(`/api/wallet/${link.id}`, { method: "DELETE" });
      await disconnectProvider(link.provider, session).catch(() => undefined);
    },
    onSuccess: async () => {
      await invalidate();
      toast.push({ tone: "info", title: "Wallet unlinked" });
    },
  });

  const faucet = useMutation({
    mutationFn: () => api<{ operations: OperationDto[] }>("/api/wallet/faucet", { method: "POST" }),
    onSuccess: async () => {
      await invalidate();
      toast.push({ tone: "success", title: "Simulated funds credited", description: "50 ALLO and 100 USDC·sim, for simulation only." });
    },
    onError: (e) => toast.push({ tone: "error", title: "Faucet unavailable", description: errorMessage(e) }),
  });

  const fund = useMutation({
    mutationFn: async () => {
      const op = await api<OperationDto>("/api/operations/topic-fund", { method: "POST", body: { amount: fundAmount.trim() }, idempotencyKey: fundKey.current });
      if (op.executionMode === "simulation" || op.status !== "prepared") return op;
      if (!me.data?.wallet || !chain) throw new Error("Wallet not available");
      setLiveStep("Waiting for your wallet signature…");
      await api(`/api/operations/${op.id}/signing`, { method: "POST" });
      let txHash: string;
      try {
        txHash = await signAndBroadcastFundTopic(me.data.wallet.provider, chain, op, session);
      } catch (error) {
        const reason = error instanceof WalletError && error.reason === "user_rejected" ? "user_rejected" : error instanceof WalletError && error.reason === "wrong_network" ? "wrong_network" : "broadcast_failed";
        await api(`/api/operations/${op.id}/rejected`, { method: "POST", body: { reason, message: (error as Error).message.slice(0, 280) } });
        throw error;
      }
      setLiveStep("Submitted. Waiting for the server to find it on chain…");
      return api<OperationDto>(`/api/operations/${op.id}/submitted`, { method: "POST", body: { txHash } });
    },
    onSuccess: async (op) => {
      fundKey.current = newIdempotencyKey();
      setLiveStep(null);
      setFundOpen(false);
      await invalidate();
      toast.push({
        tone: op.status === "failed" ? "error" : "success",
        title: op.executionMode === "simulation" ? "Simulated inference fee recorded" : op.status === "confirmed" ? "Confirmed on chain" : `Transaction ${op.status}`,
        description: op.executionMode === "simulation" ? "No transaction was sent; the fee is recorded against the formation topic as simulated." : undefined,
      });
    },
    onError: async () => {
      setLiveStep(null);
      fundKey.current = newIdempotencyKey();
      await invalidate();
    },
  });

  if (wallet.isLoading || config.isLoading) return <SkeletonList rows={3} />;
  if (wallet.error) return <ErrorState error={wallet.error} onRetry={() => wallet.refetch()} />;
  const w = wallet.data!;
  const isSimulation = w.executionMode === "simulation";

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        eyebrow="Execution plane"
        title="Wallet and ALLO operations"
        description="Connect with WalletConnect. The list includes the extensions in this browser and the rest of the directory: MetaMask, Phantom, Rabby, Coinbase, Trust, Keplr, OKX, Bitget, Solflare, Unisat, Xverse, TronLink, and more."
        actions={<ExecutionBadge mode={w.executionMode} />}
      />

      <div className="grid gap-5 xl:grid-cols-2">
        <Panel>
          <PanelHeader title="Wallet" description="WalletConnect opens the wallet you pick. An installed extension connects directly. Everything else pairs from the list." />
          {browser && walletConnectProjectId ? <WalletPicker projectId={walletConnectProjectId} /> : <p className="text-sm text-fog-400">WalletConnect needs a project id on this deployment.</p>}
          {w.link ? (
            <div className="flex flex-col gap-4">
              <KeyValue
                items={[
                  ["Address", <HashText key="a" value={w.link.address} label="address" head={14} />],
                  ["Provider", providerLabel[w.link.provider]],
                  ["Key network", w.link.chainId],
                  ["Verified", when(w.link.verifiedAt)],
                ]}
              />
              {w.link.provider === "dev" && <Notice tone="warn">Development wallet: a throwaway key stored in this browser. Never send real funds to it.</Notice>}
              <div>
                <Button variant="ghost" size="sm" onClick={() => unlink.mutate(w.link!)} loading={unlink.isPending} icon={<Unlink className="size-3.5" />}>
                  Unlink wallet
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {config.data?.features.devWallet && (
                <div role="group" aria-label="Development wallet" className="flex items-center justify-between gap-3 rounded-[12px] border border-ink-750 p-3">
                  <div>
                    <p className="text-sm font-medium text-fog-100">Development wallet</p>
                    <p className="text-xs text-fog-400">A throwaway key kept in this browser. Real signatures, never real funds.</p>
                  </div>
                  <Button size="sm" variant="secondary" loading={link.isPending && link.variables === "dev"} onClick={() => link.mutate("dev")}>
                    Connect and verify
                  </Button>
                </div>
              )}
              <FormError message={link.error ? walletErrorText(link.error) : null} />
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHeader title="Balances" />
          <div className="flex flex-col gap-4">
            <div className="rounded-[12px] border border-ink-750 p-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-medium text-fog-100">Simulated custody</p>
                <SimulatedTag />
              </div>
              <ul className="flex flex-col gap-1 text-sm">
                {w.simulatedBalances.map((b) => (
                  <li key={b.asset} className="flex justify-between">
                    <span className="text-fog-400">{b.asset === "USDC_SIM" ? "USDC·sim" : "ALLO (simulated)"}</span>
                    <span className="num text-fog-100">{amount(b.amount, b.asset, 4)}</span>
                  </li>
                ))}
              </ul>
              {isSimulation && (
                <Button className="mt-3" size="sm" variant="secondary" onClick={() => faucet.mutate()} loading={faucet.isPending} disabled={!w.link} icon={<Droplets className="size-3.5" />}>
                  Simulation faucet
                </Button>
              )}
              {!w.link && <p className="mt-2 text-xs text-fog-500">Verify a wallet to use the faucet, as on a real testnet.</p>}
            </div>
            <div className="rounded-[12px] border border-ink-750 p-3">
              <div className="mb-2 flex items-center justify-between">
                <p className="text-sm font-medium text-fog-100">On-chain ALLO ({w.onChain.chainId})</p>
                {w.onChain.status === "ok" && <LiveTag />}
              </div>
              {w.onChain.status === "unavailable" && <p className="text-xs text-fog-400">Link a wallet to read its balance from the chain.</p>}
              {w.onChain.status === "error" && <p className="text-xs text-warn">Could not reach the Allora REST API: {w.onChain.error}</p>}
              {w.onChain.status === "ok" && (
                <p className="num text-lg text-fog-50">
                  {amount(w.onChain.amount, "ALLO", 6)} <span className="text-xs text-fog-500">read {when(w.onChain.fetchedAt)}</span>
                </p>
              )}
              {config.data?.links.faucet && w.onChain.chainId.includes("testnet") && (
                <a href={config.data.links.faucet} target="_blank" rel="noreferrer" className="mt-2 inline-flex items-center gap-1 text-xs text-fog-400 hover:text-fog-100">
                  Official Allora testnet faucet <ExternalLink className="size-3" />
                </a>
              )}
            </div>
          </div>
        </Panel>
      </div>

      <Panel>
        <PanelHeader
          title="Pay formation-topic inference fees"
          description="Allora Global creates demand for the formation topic by paying inference fees in ALLO with the chain's FundTopic message."
          actions={
            <Button variant="pulse" disabled={!w.link} onClick={() => setFundOpen(true)}>
              Pay inference fee
            </Button>
          }
        />
        {!w.link && <p className="text-sm text-fog-400">A verified wallet is required for this operation.</p>}
        {isSimulation && w.link && <p className="text-sm text-fog-400">Simulation mode: the fee is debited from your simulated ALLO and recorded against the topic; no transaction is created.</p>}
      </Panel>

      <Panel>
        <PanelHeader title="Operation history" description="Every ALLO operation with its execution mode. Only the server can mark an operation confirmed." />
        {operations.isLoading && <SkeletonList rows={2} />}
        {operations.data?.items.length === 0 && <EmptyState title="No operations yet" />}
        {operations.data && operations.data.items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-xs">
              <thead className="text-fog-500">
                <tr>
                  <th className="py-1.5 text-left font-normal">When</th>
                  <th className="text-left font-normal">Operation</th>
                  <th className="text-left font-normal">Mode</th>
                  <th className="text-right font-normal">Amount</th>
                  <th className="text-left font-normal pl-4">Status</th>
                  <th className="text-left font-normal">Transaction</th>
                </tr>
              </thead>
              <tbody>
                {operations.data.items.map((op) => (
                  <tr key={op.id} className="border-t border-ink-800 align-top">
                    <td className="py-2 text-fog-400">{when(op.createdAt)}</td>
                    <td className="text-fog-200">
                      {op.kind === "topic_fund" ? "Inference fee (FundTopic)" : op.kind === "vault_deposit" ? "Vault deposit" : "Simulation faucet"}
                      {op.errorMessage && <p className="mt-0.5 max-w-xs text-[11px] text-bad">{op.errorMessage}</p>}
                    </td>
                    <td>
                      <ExecutionBadge mode={op.executionMode} />
                    </td>
                    <td className="num text-right text-fog-100">{amount(op.amount, op.asset, 4)}</td>
                    <td className="pl-4">
                      <OperationStatusBadge status={op.status} />
                    </td>
                    <td>
                      {op.txHash ? (
                        op.explorerUrl ? (
                          <a href={op.explorerUrl} target="_blank" rel="noreferrer" className="num inline-flex items-center gap-1 text-pulse-300 hover:underline">
                            {op.txHash.slice(0, 10)}… <ExternalLink className="size-3" />
                          </a>
                        ) : (
                          <span className="num">{op.txHash.slice(0, 10)}…</span>
                        )
                      ) : (
                        <span className="text-fog-500">{op.executionMode === "simulation" ? "none (simulated)" : "–"}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <Dialog
        open={fundOpen}
        onClose={() => !fund.isPending && setFundOpen(false)}
        title="Pay an inference fee"
        description={isSimulation ? "Simulation mode: no transaction will be created." : "Your wallet will ask you to approve a real transaction."}
        footer={
          <>
            <Button variant="ghost" onClick={() => setFundOpen(false)} disabled={fund.isPending}>
              Back
            </Button>
            <Button variant="pulse" onClick={() => fund.mutate()} loading={fund.isPending}>
              {isSimulation ? "Record simulated fee" : "Continue to wallet"}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <Field label="Amount (ALLO)">
            {(a) => <Input {...a} inputMode="decimal" value={fundAmount} onChange={(e) => setFundAmount(e.target.value)} />}
          </Field>
          <KeyValue
            items={[
              ["Message", <code key="m" className="num text-xs">/emissions.v10.FundTopicRequest</code>],
              ["Topic", isSimulation ? "formation topic (simulated runtime)" : `Allora topic ${config.data?.fundTopicId}`],
              ["Network", isSimulation ? <SimulatedTag key="s" label="none" /> : <Badge key="n" tone="pulse">{chain?.chainId}</Badge>],
              ["From", shortAddress(w.link?.address)],
              ["Memo", "allora-global:op:<operation id> (binds the tx to this request)"],
              ["Gas price", isSimulation ? "–" : `${chain?.gasPrice.amount} ${chain?.gasPrice.denom}`],
            ]}
          />
          {liveStep && <Notice>{liveStep}</Notice>}
          <FormError message={fund.error ? walletErrorText(fund.error) : null} />
        </div>
      </Dialog>
    </div>
  );
}
