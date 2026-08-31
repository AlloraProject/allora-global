import { CheckCircle2, XCircle } from "lucide-react";
import type { DecisionDto } from "@allora-global/shared/contracts";
import { Badge } from "@/components/ui/badges";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { fixed } from "@/lib/format";

const actionTone = { expose: "ok", explore: "info", hold: "warn", reject: "bad" } as const;
const actionText = {
  expose: "Exposed to participants",
  explore: "Exposed for safe exploration",
  hold: "Held: not shown to participants",
  reject: "Rejected: failed a hard predicate",
} as const;

export function DecisionPanel({ decision }: { decision: DecisionDto | null }) {
  if (!decision) return null;
  return (
    <Panel>
      <PanelHeader
        eyebrow="Decision policy"
        title={actionText[decision.action]}
        description="Hard eligibility predicates are evaluated first and can never be traded against expected value; then S = E[ΔU] − λ·CVaR."
        actions={<Badge tone={actionTone[decision.action]}>{decision.policyVersion}</Badge>}
      />
      <div className="grid gap-5 md:grid-cols-2">
        <ul className="flex flex-col gap-1.5 text-xs">
          {decision.eligibility.map((c) => (
            <li key={c.predicate} className="flex items-start gap-2">
              {c.passed ? <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-ok" /> : <XCircle className="mt-0.5 size-3.5 shrink-0 text-bad" />}
              <span>
                <span className="font-mono text-fog-300">{c.predicate}</span> <span className="text-fog-400">· {c.detail}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-3 rounded-[12px] border border-ink-750 p-3">
            <div>
              <p className="eyebrow">E[ΔU]</p>
              <p className="num text-fog-50">{fixed(decision.expectedGain, 2)}</p>
            </div>
            <div>
              <p className="eyebrow">CVaR</p>
              <p className="num text-fog-50">{fixed(decision.cvar, 2)}</p>
            </div>
            <div>
              <p className="eyebrow">Score S</p>
              <p className={`num ${decision.score !== null && decision.score >= 0 ? "text-ok" : "text-warn"}`}>{fixed(decision.score, 2)}</p>
            </div>
          </div>
          <p className="text-xs text-fog-400">
            Logged propensity <span className="num text-fog-200">{fixed(decision.propensity, 2)}</span>
            {decision.explorationDraw !== null && (
              <>
                {" "}
                · exploration draw <span className="num text-fog-200">{fixed(decision.explorationDraw, 3)}</span>
              </>
            )}
            . Propensities make later off-policy evaluation possible (paper Assumption 3.4).
          </p>
          <ul className="list-disc space-y-1 pl-4 text-xs text-fog-300">
            {decision.reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      </div>
    </Panel>
  );
}
