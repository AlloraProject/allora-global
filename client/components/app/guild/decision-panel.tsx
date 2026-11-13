import { CheckCircle2, XCircle } from "lucide-react";
import type { DecisionDto } from "@allora-global/shared/contracts";
import { Badge } from "@/components/ui/badges";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { fixed } from "@/lib/format";

const actionTone = { expose: "ok", explore: "info", hold: "warn", reject: "bad" } as const;
const actionText = {
  expose: "Picked for you: a strong bet",
  explore: "Wildcard pick: worth a try",
  hold: "On hold: not shown to others yet",
  reject: "Doesn't fit everyone",
} as const;
const actionHelp = {
  expose: "It fits everyone's time, place and limits, and the odds are good.",
  explore: "It fits everyone, and now and then we offer a group the models are unsure about, so they keep learning.",
  hold: "It fits, but the odds or the risk weren't good enough to send invites yet.",
  reject: "Someone's time, distance, budget or limits ruled it out.",
} as const;

export function DecisionPanel({ decision }: { decision: DecisionDto | null }) {
  if (!decision) return null;
  return (
    <Panel>
      <PanelHeader title={actionText[decision.action]} description={actionHelp[decision.action]} actions={<Badge tone={actionTone[decision.action]}>Why this group</Badge>} />
      {decision.reasons.length > 0 && (
        <ul className="list-disc space-y-1 pl-5 text-sm text-fog-200">
          {decision.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      <details className="mt-4 rounded-[12px] border border-ink-750 p-4">
        <summary className="cursor-pointer text-sm text-fog-200">For the curious: every check and the numbers</summary>
        <div className="mt-4 grid gap-5 md:grid-cols-2">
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
                <p className="eyebrow">Expected gain</p>
                <p className="num text-fog-50">{fixed(decision.expectedGain, 2)}</p>
              </div>
              <div>
                <p className="eyebrow">Downside risk</p>
                <p className="num text-fog-50">{fixed(decision.cvar, 2)}</p>
              </div>
              <div>
                <p className="eyebrow">Score</p>
                <p className={`num ${decision.score !== null && decision.score >= 0 ? "text-ok" : "text-warn"}`}>{fixed(decision.score, 2)}</p>
              </div>
            </div>
            <p className="text-xs text-fog-400">
              Policy {decision.policyVersion} · logged propensity <span className="num text-fog-200">{fixed(decision.propensity, 2)}</span>
              {decision.explorationDraw !== null && (
                <>
                  {" "}
                  · exploration draw <span className="num text-fog-200">{fixed(decision.explorationDraw, 3)}</span>
                </>
              )}
              . Hard checks always come first and can&apos;t be traded for a better score.
            </p>
          </div>
        </div>
      </details>
    </Panel>
  );
}
