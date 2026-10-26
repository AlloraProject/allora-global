"use client";

import Link from "next/link";
import clsx from "clsx";
import { Crown } from "lucide-react";
import { useState } from "react";
import type { LeaderboardKind } from "@allora-global/shared/contracts";
import { ILLUSTRATIONS } from "@allora-global/shared/social";
import { signed } from "@/lib/format";
import { useLeaderboard } from "@/lib/social";
import { SkeletonList } from "@/components/ui/feedback";
import { Avatar } from "@/components/social/avatar";
import { EmptyArt, Segmented } from "@/components/social/layout";

const BOARDS: Array<{ value: LeaderboardKind; label: string; unit: string; blurb: string }> = [
  { value: "foresight", label: "Foresight", unit: "Foresight", blurb: "Who beats the network forecast when calling whether plans happen." },
  { value: "weekly", label: "This week", unit: "XP", blurb: "Most XP earned in the last seven days." },
  { value: "xp", label: "All-time XP", unit: "XP", blurb: "Everything people did on the platform, added up." },
  { value: "hosts", label: "Hosts", unit: "happened", blurb: "Hosts whose meetups reached their minimum most often." },
  { value: "regulars", label: "Regulars", unit: "attended", blurb: "People who showed up to the most meetups that happened." },
];

const STATES = ["", "California", "New York", "Texas", "Washington", "Illinois", "Colorado", "Florida", "Minnesota", "Louisiana", "Michigan", "North Carolina"];

export default function LeaderboardPage() {
  const [kind, setKind] = useState<LeaderboardKind>("foresight");
  const [state, setState] = useState("");
  const board = useLeaderboard(kind, state || null);
  const meta = BOARDS.find((b) => b.value === kind)!;
  const rows = board.data?.items ?? [];
  const podium = rows.slice(0, 3);
  const rest = rows.slice(3);
  const format = (value: number) => (kind === "foresight" ? signed(value) : value.toLocaleString());

  return (
    <div>
      <section className="relative mb-8 overflow-hidden rounded-[28px] border border-ink-700 bg-ink-900">
        <div className="hero-glow absolute inset-0" aria-hidden="true" />
        <div className="relative flex flex-wrap items-center justify-between gap-6 p-6 md:p-10">
          <div className="max-w-xl">
            <p className="eyebrow mb-3 text-ember-300">Leaderboards</p>
            <h1 className="font-display text-3xl font-bold text-white md:text-5xl">Who&apos;s making plans happen.</h1>
            <p className="mt-3 text-fog-200">{meta.blurb}</p>
          </div>
          <img src={ILLUSTRATIONS.trophy} alt="" className="w-40 rounded-[24px] md:w-52" style={{ animation: "float 6s ease-in-out infinite" }} />
        </div>
      </section>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Segmented label="Board" value={kind} onChange={setKind} items={BOARDS.map((b) => ({ value: b.value, label: b.label }))} />
        <select value={state} onChange={(e) => setState(e.target.value)} className="field w-auto rounded-full" aria-label="State">
          {STATES.map((value) => (
            <option key={value} value={value}>
              {value || "All states"}
            </option>
          ))}
        </select>
      </div>
      {board.isLoading && <SkeletonList rows={4} />}
      {!board.isLoading && rows.length === 0 && <EmptyArt art="trophy" title="Nobody on this board yet" description="Be the first: make a call, host a meetup, or show up." />}
      {podium.length > 0 && (
        <div className="mb-8 grid grid-cols-3 items-end gap-3 md:gap-6">
          {[podium[1], podium[0], podium[2]].map((row, index) =>
            row ? (
              <Link
                key={row.person.id}
                href={`/app/u/${row.person.handle}`}
                className={clsx("card card-hover flex flex-col items-center gap-2 p-4 text-center", index === 1 ? "pb-8 pt-6 md:pb-10" : "pb-5")}
              >
                {row.rank === 1 && <Crown className="size-6 text-ember-300" />}
                <Avatar src={row.person.portrait} name={row.person.name} size={index === 1 ? "xl" : "lg"} ring={row.rank === 1} level={row.person.level} />
                <p className="mt-1 line-clamp-1 font-semibold text-fog-50">{row.person.name}</p>
                <p className="text-xs text-fog-400">{[row.person.city, row.person.state].filter(Boolean).join(", ") || "\u00a0"}</p>
                <p className={clsx("font-display text-2xl font-bold", kind === "foresight" && row.value < 0 ? "text-bad" : "text-signal-300")}>{format(row.value)}</p>
                <span className={clsx("grid size-8 place-items-center rounded-full font-display font-bold text-ink-950", row.rank === 1 ? "bg-ember-300" : row.rank === 2 ? "bg-fog-200" : "bg-[#e0a46a]")}>{row.rank}</span>
              </Link>
            ) : (
              <span key={index} />
            ),
          )}
        </div>
      )}
      {rest.length > 0 && (
        <div className="card divide-y divide-ink-700/70">
          {rest.map((row) => (
            <Link key={row.person.id} href={`/app/u/${row.person.handle}`} className="flex items-center gap-4 p-3 hover:bg-ink-800/60">
              <span className="w-8 text-center font-display text-lg font-bold text-fog-500">{row.rank}</span>
              <Avatar src={row.person.portrait} name={row.person.name} size="md" level={row.person.level} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-fog-50">{row.person.name}</span>
                <span className="block truncate text-xs text-fog-400">{[row.person.city, row.person.state].filter(Boolean).join(", ") || `@${row.person.handle}`}</span>
              </span>
              <span className={clsx("num text-lg font-bold", kind === "foresight" && row.value < 0 ? "text-bad" : "text-fog-50")}>{format(row.value)}</span>
              <span className="hidden w-20 text-xs text-fog-500 sm:block">{meta.unit}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
