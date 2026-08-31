import clsx from "clsx";
import { CheckCircle2, TriangleAlert } from "lucide-react";
import type { VaultDto } from "@allora-global/shared/contracts";
import type { VaultState } from "@allora-global/shared/domain";
import { ExecutionBadge, SimulatedTag } from "@/components/ui/badges";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { amount, when } from "@/lib/format";

const FLOW: VaultState[] = ["created", "funded", "active", "submitted", "settled"];

export function VaultPanel({ vault }: { vault: VaultDto }) {
  const reachedIndex = FLOW.indexOf(vault.state);
  const branch = vault.state === "refunded" || vault.state === "disputed";
  return (
    <Panel>
      <PanelHeader
        eyebrow="Execution plane"
        title="Guild Vault"
        description="Created → Funded → Active → Submitted → Settled, with refund and dispute branches (paper Eqs. 7.1–7.2)."
        actions={
          <div className="flex gap-1.5">
            <ExecutionBadge mode={vault.executionMode} />
            <SimulatedTag label="Simulated custody" title="No Guild Vault contract is deployed; balances are an application ledger" />
          </div>
        }
      />
      <ol className="mb-4 flex flex-wrap items-center gap-1 text-[11px]" aria-label="Vault state">
        {FLOW.map((state, i) => (
          <li key={state} className="flex items-center gap-1">
            <span
              className={clsx(
                "rounded-full border px-2 py-0.5 capitalize",
                vault.state === state ? "border-ember-400 bg-ember-400/15 text-ember-200" : i < reachedIndex ? "border-ok/40 text-ok" : "border-ink-600 text-fog-500",
              )}
              aria-current={vault.state === state ? "step" : undefined}
            >
              {state}
            </span>
            {i < FLOW.length - 1 && <span className="text-fog-500">→</span>}
          </li>
        ))}
        {branch && <li className="ml-2 rounded-full border border-warn/50 bg-warn/10 px-2 py-0.5 capitalize text-warn">{vault.state}</li>}
      </ol>

      <table className="w-full text-xs">
        <caption className="mb-2 text-left text-fog-400">Per-asset ledger: deposits = payouts + refunds + fees + balance (Eq. 7.3)</caption>
        <thead className="text-fog-500">
          <tr>
            <th className="py-1 text-left font-normal">Asset</th>
            <th className="text-right font-normal">Deposits</th>
            <th className="text-right font-normal">Out</th>
            <th className="text-right font-normal">Balance</th>
            <th className="text-right font-normal">Conserved</th>
          </tr>
        </thead>
        <tbody>
          {vault.balances.map((b) => (
            <tr key={b.asset} className="border-t border-ink-800">
              <td className="py-1.5 text-fog-200">{b.asset === "USDC_SIM" ? "USDC·sim" : b.asset}</td>
              <td className="num text-right">{amount(b.deposits, b.asset, 4)}</td>
              <td className="num text-right text-fog-400">{amount((BigInt(b.payouts) + BigInt(b.refunds) + BigInt(b.fees)).toString(), b.asset, 4)}</td>
              <td className="num text-right">{amount(b.balance, b.asset, 4)}</td>
              <td className="text-right">{b.conserved ? <CheckCircle2 className="ml-auto size-3.5 text-ok" /> : <TriangleAlert className="ml-auto size-3.5 text-bad" />}</td>
            </tr>
          ))}
        </tbody>
      </table>

      {vault.myObligations.length > 0 && (
        <div className="mt-4 rounded-[12px] border border-ink-750 p-3">
          <p className="eyebrow mb-2">Your obligations</p>
          <ul className="flex flex-col gap-1 text-sm">
            {vault.myObligations.map((o) => (
              <li key={`${o.kind}-${o.asset}`} className="flex justify-between">
                <span className="text-fog-300">{o.kind === "costShare" ? "Cost share" : "Commitment bond"}</span>
                <span className={clsx("num", o.satisfied ? "text-ok" : "text-ember-300")}>
                  {amount(o.required, o.asset, 4)} {o.satisfied ? "· deposited" : "· due"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <p className="mt-3 text-xs text-fog-500">
        Funding closes {when(vault.fundingDeadline)} · activation needs p ≥ {(vault.activationThreshold * 100).toFixed(0)}% · evidence due {when(vault.submissionDeadline)}
        {vault.disputeEndsAt ? ` · dispute window ends ${when(vault.disputeEndsAt)}` : ""}
      </p>

      {(vault.entries.length > 0 || vault.transitions.length > 0) && (
        <details className="mt-3 rounded-[12px] border border-ink-750 p-3">
          <summary className="cursor-pointer text-sm text-fog-200">Ledger entries and transitions</summary>
          <ul className="mt-3 flex flex-col gap-1 text-xs">
            {vault.transitions.map((t) => (
              <li key={t.id} className="text-fog-300">
                <span className="num text-fog-500">{when(t.createdAt)}</span> · {t.fromState} → <span className="text-fog-100">{t.toState}</span> · {t.reason}
              </li>
            ))}
            {vault.entries.map((e) => (
              <li key={e.id} className="text-fog-300">
                <span className="num text-fog-500">{when(e.createdAt)}</span> · <span className="capitalize">{e.kind}</span> {amount(e.amount, e.asset, 4)} · {e.note}
                {e.partyHandle ? ` · @${e.partyHandle}` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}
