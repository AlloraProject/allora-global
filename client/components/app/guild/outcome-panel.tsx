import type { GuildDetailDto } from "@allora-global/shared/contracts";
import { Badge, SimulatedTag } from "@/components/ui/badges";
import { Countdown, HashText } from "@/components/ui/data";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { fixed, titleCase } from "@/lib/format";

export function OutcomePanel({ guild }: { guild: GuildDetailDto }) {
  const o = guild.outcome;
  if (!o) return null;
  const losses = o.score?.losses;
  const rows: Array<[string, number | undefined]> = losses
    ? [
        ["Network inference", losses.network],
        ["Naive network", losses.naive],
        ["Equal weights", losses.equal],
        ["Context-aware pool", losses.contextPool],
      ]
    : [];
  const best = rows.length ? Math.min(...rows.map((r) => r[1] ?? Infinity)) : null;
  return (
    <Panel>
      <PanelHeader
        eyebrow="How it turned out"
        title={o.value === 1 ? "It came together" : "It didn't fill"}
        description={o.evidence.rule}
        actions={
          <div className="flex gap-1.5">
            {o.containsSimulatedEvidence && <SimulatedTag label="Simulated evidence" title="Includes commitments from simulated demo participants" />}
            <Badge tone={o.status === "final" ? "ok" : o.status === "disputed" ? "warn" : o.status === "void" ? "bad" : "info"}>{o.status}</Badge>
          </div>
        }
      />
      <div className="grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-2 text-xs">
          {o.evidence.roleCoverage.map((r) => (
            <div key={r.role} className="flex justify-between">
              <span className="text-fog-300">{titleCase(r.role)}</span>
              <span className={`num ${r.committed >= r.required ? "text-ok" : "text-bad"}`}>
                {r.committed}/{r.required}
              </span>
            </div>
          ))}
          <p className="mt-1 text-fog-400">
            {o.evidence.committedSlots} signed commitment(s), {o.evidence.simulatedCommitments} from simulated participants
            {o.evidence.vaultState ? `; vault ${o.evidence.vaultState}` : ""}.
          </p>
          {o.status === "provisional" && (
            <p className="text-fog-300">
              Truth lag: scoring happens after the dispute window closes in <Countdown to={o.disputeEndsAt} />.
            </p>
          )}
          <span className="flex items-center gap-2 text-fog-500">
            evidence <HashText value={o.evidenceHash} label="evidence hash" />
          </span>
        </div>
        {losses ? (
          <details>
            <summary className="cursor-pointer text-sm text-fog-200">For the curious: how each forecast scored</summary>
            <p className="eyebrow mb-2 mt-3">Brier loss for this outcome (lower is better)</p>
            <ul className="flex flex-col gap-1.5 text-xs">
              {rows.map(([label, v]) => (
                <li key={label} className="flex items-center gap-3">
                  <span className="w-36 text-fog-300">{label}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink-750">
                    <div className={`h-full rounded-full ${v === best ? "bg-signal-400" : "bg-ink-500"}`} style={{ width: `${Math.min(1, (v ?? 0) / 0.5) * 100}%` }} />
                  </div>
                  <span className="num w-14 text-right text-fog-100">{fixed(v, 4)}</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[11px] leading-relaxed text-fog-500">
              Each model&apos;s weight for the next forecast moves with these scores. One outcome is noise; “How it predicts” adds them all up.
            </p>
          </details>
        ) : (
          <p className="text-xs text-fog-400">Scores appear once the outcome is final.</p>
        )}
      </div>
    </Panel>
  );
}
