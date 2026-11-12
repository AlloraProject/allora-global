import type { FormationRunDto } from "@allora-global/shared/contracts";
import { GuildCard } from "./guild-card";
import { EmptyState } from "@/components/ui/feedback";
import { titleCase } from "@/lib/format";

const REASON_TEXT: Record<string, string> = {
  member_time_window: "availability windows did not cover the slot",
  member_travel_radius: "venue outside someone's travel radius",
  member_risk_boundary: "above someone's risk-tier boundary",
  member_budget: "cost share above someone's stated budget",
  member_interest: "template outside someone's stated interests",
  member_double_booked: "person already committed to an overlapping guild",
  blocked_pair: "a block between two people",
  too_soon: "too close to the start for a fair commitment window",
  no_matching_template: "no template matches your mode, roles and risk tier",
  no_venue_in_radius: "no suitable venue within your radius",
  window_too_short_or_too_soon: "your window is too short or starts too soon",
  min_size: "not enough people for the template's minimum size",
  capacity: "venue capacity exceeded",
};

function reasonText(key: string) {
  if (key.startsWith("role_coverage:")) return `nobody available to cover the ${titleCase(key.split(":")[1] ?? "")} role`;
  return REASON_TEXT[key] ?? titleCase(key);
}

/** Result of a formation run: the candidates created and the logged reasons other combinations failed. */
export function FormationResult({ run }: { run: FormationRunDto }) {
  const reasons = Object.entries(run.rejections).sort((a, b) => b[1] - a[1]);
  return (
    <div className="flex flex-col gap-4 animate-rise">
      <p className="text-fog-300">
        We tried <span className="font-semibold text-fog-50">{run.considered}</span> mixes of time, place and people. <span className="font-semibold text-fog-50">{run.feasible}</span> worked for everyone
        {run.generated.length > 0 ? (
          <>
            , and here {run.generated.length === 1 ? "is the best one" : <>are the best <span className="font-semibold text-fog-50">{run.generated.length}</span></>}, each with its chance of coming together.
          </>
        ) : (
          "."
        )}
      </p>
      {run.generated.length > 0 ? (
        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
          {run.generated.map((g) => (
            <GuildCard key={g.id} guild={g} />
          ))}
        </div>
      ) : (
        <EmptyState title="Nothing fits right now" description="Try a wider time window, a bigger radius, or another kind of plan. The reasons are below." />
      )}
      {reasons.length > 0 && (
        <details className="panel-muted p-4">
          <summary className="cursor-pointer text-sm text-fog-200">Why nothing else fit</summary>
          <ul className="mt-3 grid gap-1.5 text-xs text-fog-300 sm:grid-cols-2">
            {reasons.map(([key, count]) => (
              <li key={key} className="flex justify-between gap-3 rounded-lg bg-ink-850 px-3 py-1.5">
                <span>{reasonText(key)}</span>
                <span className="num text-fog-400">{count}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
