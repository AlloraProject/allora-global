"use client";

import Link from "next/link";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { GuildDetailDto, MeDto, PublicConfigDto } from "@allora-global/shared/contracts";
import type { AssetCode } from "@allora-global/shared/domain";
import { api, ApiError, errorMessage } from "@/lib/api";
import { keys } from "@/lib/queries";
import { signArbitrary, WalletError } from "@/lib/wallet";
import { amount } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormError, Textarea } from "@/components/ui/form";
import { Notice } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";

type Pending = null | "commit" | "decline" | "deposit" | "cancel" | "evidence" | "dispute" | "resolve";

function walletMessage(error: unknown): string {
  if (error instanceof WalletError) {
    if (error.reason === "user_rejected") return "You rejected the signature in your wallet. Nothing was committed.";
    if (error.reason === "wallet_unavailable") return `${error.message}. Open the wallet extension you linked, or link this browser's wallet on the Wallet page.`;
    return error.message;
  }
  if (error instanceof ApiError && error.code === "WALLET_REQUIRED") return "Verify a wallet on the Wallet page before committing to a paid guild.";
  return errorMessage(error);
}

export function GuildActions({ guild, me, config }: { guild: GuildDetailDto; me: MeDto; config: PublicConfigDto }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const [dialog, setDialog] = useState<Pending>(null);
  const [reason, setReason] = useState("");
  const [attendance, setAttendance] = useState<Record<string, boolean>>({});
  const [resolution, setResolution] = useState<"upheld" | "rejected">("rejected");
  const mySlot = guild.slots.find((s) => s.isMe);
  const p = guild.permissions;

  const refresh = async (next?: GuildDetailDto) => {
    if (next) queryClient.setQueryData(keys.guild(guild.id), next);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: keys.guild(guild.id) }),
      queryClient.invalidateQueries({ queryKey: ["guilds"] }),
      queryClient.invalidateQueries({ queryKey: keys.wallet }),
      queryClient.invalidateQueries({ queryKey: keys.operations }),
    ]);
  };

  const action = useMutation({
    mutationFn: async (kind: Exclude<Pending, null>) => {
      switch (kind) {
        case "commit": {
          let walletProof = null;
          if (guild.isMaterial) {
            if (!me.wallet) throw new ApiError(403, "WALLET_REQUIRED", "Wallet required");
            const signed = await signArbitrary(me.wallet.provider, config.chain, me.wallet.address, guild.commitmentMessage ?? "");
            walletProof = { address: me.wallet.address, ...signed };
          }
          return api<GuildDetailDto>(`/api/guilds/${guild.id}/commit`, { method: "POST", body: { slotId: mySlot!.id, walletProof } });
        }
        case "decline":
          return api<GuildDetailDto>(`/api/guilds/${guild.id}/decline`, { method: "POST", body: { slotId: mySlot!.id } });
        case "cancel":
          return api<GuildDetailDto>(`/api/guilds/${guild.id}/cancel`, { method: "POST" });
        case "deposit": {
          const assets = new Set<AssetCode>((guild.vault?.myObligations ?? []).filter((o) => !o.satisfied).map((o) => o.asset));
          if (guild.isProposer && guild.assetTerms.sponsorPool) assets.add(guild.assetTerms.sponsorPool.asset);
          let latest: GuildDetailDto | undefined;
          for (const asset of assets) latest = (await api<{ guild: GuildDetailDto }>(`/api/guilds/${guild.id}/deposit`, { method: "POST", body: { asset } })).guild;
          return latest;
        }
        case "evidence":
          return api<GuildDetailDto>(`/api/guilds/${guild.id}/evidence`, {
            method: "POST",
            body: { attendance: guild.slots.filter((s) => s.status === "accepted").map((s) => ({ slotId: s.id, attended: attendance[s.id] ?? true })) },
          });
        case "dispute":
          return api<GuildDetailDto>(`/api/guilds/${guild.id}/dispute`, { method: "POST", body: { reason } });
        case "resolve": {
          const open = guild.disputes.find((d) => d.status === "open");
          await api(`/api/disputes/${open!.id}/resolve`, { method: "POST", body: { resolution, note: reason } });
          return undefined;
        }
      }
    },
    onSuccess: async (next, kind) => {
      setDialog(null);
      setReason("");
      await refresh(next ?? undefined);
      const messages: Record<string, string> = {
        commit: "Commitment recorded",
        decline: "Invitation declined",
        cancel: "Guild cancelled; any deposits were refunded",
        deposit: "Deposit recorded in the vault ledger (simulated custody)",
        evidence: "Completion evidence submitted",
        dispute: "Dispute opened; scoring and settlement wait for a steward",
        resolve: "Dispute resolved",
      };
      toast.push({ tone: "success", title: messages[kind] ?? "Done" });
    },
  });

  const costTerms = [
    guild.assetTerms.costShare && `cost share ${amount(guild.assetTerms.costShare.amount, guild.assetTerms.costShare.asset, 4)}`,
    guild.assetTerms.bond && `refundable bond ${amount(guild.assetTerms.bond.amount, guild.assetTerms.bond.asset, 4)}`,
    guild.isProposer && guild.assetTerms.sponsorPool && `sponsor pool ${amount(guild.assetTerms.sponsorPool.amount, guild.assetTerms.sponsorPool.asset, 4)}`,
  ].filter(Boolean);

  const anything = p.canCommit || p.canDecline || p.canDeposit || p.canCancel || p.canSubmitEvidence || p.canDispute || p.canResolveDispute;
  if (!anything) return null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      {p.canCommit && (
        <Button onClick={() => (guild.isMaterial ? setDialog("commit") : action.mutate("commit"))} loading={action.isPending && action.variables === "commit"}>
          {guild.isMaterial ? "Review and sign commitment" : `Commit as ${mySlot?.roleName ?? "participant"}`}
        </Button>
      )}
      {p.canDecline && (
        <Button variant="secondary" onClick={() => action.mutate("decline")} loading={action.isPending && action.variables === "decline"}>
          Decline
        </Button>
      )}
      {p.canDeposit && (
        <Button variant="pulse" onClick={() => setDialog("deposit")}>
          Deposit to vault
        </Button>
      )}
      {p.canSubmitEvidence && (
        <Button variant="signal" onClick={() => setDialog("evidence")}>
          Record attendance
        </Button>
      )}
      {p.canDispute && (
        <Button variant="ghost" onClick={() => setDialog("dispute")}>
          Raise a dispute
        </Button>
      )}
      {p.canResolveDispute && (
        <Button variant="secondary" onClick={() => setDialog("resolve")}>
          Resolve dispute
        </Button>
      )}
      {p.canCancel && (
        <Button variant="danger" onClick={() => setDialog("cancel")}>
          Cancel guild
        </Button>
      )}
      {action.error && !dialog && <p className="w-full text-sm text-bad">{walletMessage(action.error)}</p>}

      <Dialog
        open={dialog === "commit"}
        onClose={() => setDialog(null)}
        title="Sign your commitment"
        description="Paid guilds need a commitment signed by your verified wallet. Signing does not send a transaction or spend gas."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Back
            </Button>
            {me.wallet ? (
              <Button onClick={() => action.mutate("commit")} loading={action.isPending}>
                Sign with {me.wallet.provider === "dev" ? "development wallet" : me.wallet.provider}
              </Button>
            ) : (
              <Link href="/app/wallet" className="inline-flex h-10 items-center rounded-[10px] bg-pulse-400 px-4 text-sm font-medium text-ink-950">
                Verify a wallet first
              </Link>
            )}
          </>
        }
      >
        <p className="mb-2 text-sm text-fog-300">Terms: {costTerms.length ? costTerms.join(" · ") : "no payment"}. You will be asked to deposit after committing.</p>
        <pre className="max-h-56 overflow-auto rounded-[10px] border border-ink-700 bg-ink-950 p-3 font-mono text-[11px] leading-relaxed text-fog-200">{guild.commitmentMessage}</pre>
        <div className="mt-3">
          <FormError message={action.error ? walletMessage(action.error) : null} />
        </div>
      </Dialog>

      <Dialog
        open={dialog === "deposit"}
        onClose={() => setDialog(null)}
        title="Deposit into the Guild Vault"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Back
            </Button>
            <Button variant="pulse" onClick={() => action.mutate("deposit")} loading={action.isPending}>
              Confirm deposit
            </Button>
          </>
        }
      >
        <ul className="mb-3 flex flex-col gap-1 text-sm">
          {(guild.vault?.myObligations ?? [])
            .filter((o) => !o.satisfied)
            .map((o) => (
              <li key={o.kind} className="flex justify-between">
                <span className="text-fog-300">{o.kind === "costShare" ? "Cost share" : "Refundable bond"}</span>
                <span className="num">{amount(o.required, o.asset, 4)}</span>
              </li>
            ))}
          {guild.isProposer && guild.assetTerms.sponsorPool && (
            <li className="flex justify-between">
              <span className="text-fog-300">Sponsor pool (you proposed this guild)</span>
              <span className="num">{amount(guild.assetTerms.sponsorPool.amount, guild.assetTerms.sponsorPool.asset, 4)}</span>
            </li>
          )}
        </ul>
        <Notice tone="sim">
          Custody is simulated: the amount moves from your simulated balance into the vault ledger. No Guild Vault contract exists on Allora, so no tokens move on any chain.
          If the guild does not form, everything is refunded.
        </Notice>
        <div className="mt-3">
          <FormError message={action.error ? errorMessage(action.error) : null} />
        </div>
      </Dialog>

      <Dialog
        open={dialog === "evidence"}
        onClose={() => setDialog(null)}
        title="Record attendance"
        description="Attendance updates each person's role-specific reputation. Paid guilds then enter the dispute window before settlement."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Back
            </Button>
            <Button variant="signal" onClick={() => action.mutate("evidence")} loading={action.isPending}>
              Submit evidence
            </Button>
          </>
        }
      >
        <ul className="flex flex-col gap-2">
          {guild.slots
            .filter((s) => s.status === "accepted")
            .map((s) => (
              <li key={s.id}>
                <label className="flex items-center gap-2 text-sm text-fog-200">
                  <input type="checkbox" className="accent-signal-400" checked={attendance[s.id] ?? true} onChange={(e) => setAttendance((a) => ({ ...a, [s.id]: e.target.checked }))} />
                  @{s.handle} · {s.roleName}
                </label>
              </li>
            ))}
        </ul>
        <div className="mt-3">
          <FormError message={action.error ? errorMessage(action.error) : null} />
        </div>
      </Dialog>

      <Dialog
        open={dialog === "dispute" || dialog === "resolve"}
        onClose={() => setDialog(null)}
        title={dialog === "resolve" ? "Resolve the open dispute" : "Raise a dispute"}
        description={
          dialog === "resolve"
            ? "Upheld: the vault refunds (or the outcome is voided and never scored). Rejected: settlement or scoring proceeds."
            : "Use this if a commitment was made without your authorization or the settlement is wrong. Scoring and settlement pause until a steward resolves it."
        }
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Back
            </Button>
            <Button onClick={() => action.mutate(dialog === "resolve" ? "resolve" : "dispute")} loading={action.isPending} disabled={reason.trim().length < (dialog === "resolve" ? 5 : 10)}>
              {dialog === "resolve" ? "Record resolution" : "Open dispute"}
            </Button>
          </>
        }
      >
        {dialog === "resolve" && (
          <div className="mb-3 flex gap-2">
            {(["upheld", "rejected"] as const).map((r) => (
              <Button key={r} size="sm" variant={resolution === r ? "primary" : "secondary"} onClick={() => setResolution(r)}>
                {r === "upheld" ? "Uphold" : "Reject"}
              </Button>
            ))}
          </div>
        )}
        <Textarea aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={4} maxLength={500} placeholder="Describe what happened" />
        <div className="mt-3">
          <FormError message={action.error ? errorMessage(action.error) : null} />
        </div>
      </Dialog>

      <Dialog
        open={dialog === "cancel"}
        onClose={() => setDialog(null)}
        title="Cancel this guild?"
        description="Invitations are withdrawn and any deposits are refunded. Cancellations count as not formed (F = 0) for the formation topic."
        footer={
          <>
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Keep it
            </Button>
            <Button variant="danger" onClick={() => action.mutate("cancel")} loading={action.isPending}>
              Cancel guild
            </Button>
          </>
        }
      />
    </div>
  );
}
