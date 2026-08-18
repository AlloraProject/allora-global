import clsx from "clsx";
import type { GuildDetailDto } from "@allora-global/shared/contracts";
import { SimulatedTag } from "@/components/ui/badges";
import { HashText } from "@/components/ui/data";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { clock } from "@/lib/format";

const dot = { lifecycle: "bg-ember-400", decision: "bg-signal-400", commitment: "bg-fog-300", vault: "bg-pulse-400", outcome: "bg-ok", score: "bg-signal-300" } as const;

export function TimelinePanel({ guild }: { guild: GuildDetailDto }) {
  return (
    <Panel>
      <PanelHeader eyebrow="Audit trail" title="Timeline" />
      <ol className="relative flex flex-col gap-3 border-l border-ink-700 pl-4">
        {guild.timeline.map((e, i) => (
          <li key={`${e.at}-${i}`} className="relative text-xs">
            <span className={clsx("absolute -left-[21px] top-1 size-2.5 rounded-full ring-4 ring-ink-850", dot[e.kind])} aria-hidden="true" />
            <p className="text-fog-200">
              {e.label} {e.simulated && <SimulatedTag label="sim" />}
            </p>
            <p className="num text-fog-500">{clock(e.at)}</p>
          </li>
        ))}
      </ol>
      <div className="mt-4 flex flex-col gap-1.5 border-t border-ink-800 pt-3 text-xs text-fog-400">
        <span className="flex items-center gap-2">
          content hash <HashText value={guild.contentHash} label="content hash" />
        </span>
        <span className="flex items-center gap-2">
          nonce <HashText value={guild.nonce} label="nonce" />
        </span>
        <span>
          template {guild.templateSlug} v{guild.templateVersion} · origin {guild.origin}
        </span>
      </div>
    </Panel>
  );
}
