"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Lock, MapPin, PenLine, Pencil, UserCheck } from "lucide-react";
import { useState } from "react";
import type { GuildDetailDto } from "@allora-global/shared/contracts";
import { api, errorMessage } from "@/lib/api";
import { keys } from "@/lib/queries";
import { Badge, SimulatedTag } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/form";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { useToast } from "@/components/ui/toast";

const slotTone = { proposed: "neutral", invited: "ember", accepted: "ok", declined: "neutral", expired: "neutral", withdrawn: "neutral" } as const;
const slotLabel = { proposed: "Considered", invited: "Invited", accepted: "In", declined: "Passed", expired: "No answer", withdrawn: "Withdrawn" } as const;

/** The city is public. The exact spot is the organiser's to set and only committed members see it. */
function MeetingSpot({ guild }: { guild: GuildDetailDto }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { place } = guild;
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(place.meetingPoint ?? "");
  const save = useMutation({
    mutationFn: () => api<GuildDetailDto>(`/api/guilds/${guild.id}/meeting-point`, { method: "PUT", body: { meetingPoint: text.trim() } }),
    onSuccess: (next) => {
      queryClient.setQueryData(keys.guild(guild.id), next);
      setEditing(false);
      toast.push({ tone: "success", title: "Meeting spot saved", description: "People who are in can see it once the group is confirmed." });
    },
  });

  return (
    <div className="mt-5 rounded-[16px] border border-line p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent/[0.14] text-accent">
          <MapPin className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] text-fog-50">{place.label}</p>
          <p className="text-xs text-fog-400">Room for up to {place.capacity}</p>
        </div>
      </div>

      {place.meetingPoint && !editing && (
        <div className="mt-3 flex items-start justify-between gap-3 rounded-[12px] bg-ok/[0.08] px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="eyebrow !text-ok">Meeting spot</p>
            <p className="mt-0.5 text-sm text-fog-50">{place.meetingPoint}</p>
          </div>
          {place.canSetMeetingPoint && (
            <button type="button" onClick={() => setEditing(true)} className="shrink-0 rounded-full p-1.5 text-fog-300 hover:bg-fog-50/[0.08] hover:text-fog-50" aria-label="Change the meeting spot">
              <Pencil className="size-3.5" />
            </button>
          )}
        </div>
      )}

      {!place.meetingPoint && !place.canSetMeetingPoint && (
        <p className="mt-3 flex items-start gap-2 text-xs leading-relaxed text-fog-400">
          <Lock className="mt-0.5 size-3.5 shrink-0" />
          {place.meetingPointSet ? "The organiser has chosen a spot. " : "The organiser hasn't chosen the exact spot yet. "}
          {place.disclosureRule}
        </p>
      )}

      {place.canSetMeetingPoint && (editing || !place.meetingPoint) && (
        <form
          className="mt-3 flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (text.trim().length >= 3) save.mutate();
          }}
        >
          <label htmlFor={`spot-${guild.id}`} className="text-[13px] font-medium text-fog-200">
            {place.meetingPoint ? "Change the meeting spot" : "Where exactly will you meet?"}
          </label>
          <Input id={`spot-${guild.id}`} value={text} maxLength={200} onChange={(event) => setText(event.target.value)} placeholder="Blue Bottle on Dean St, table by the window" />
          <p className="text-xs text-fog-400">Only people who have said yes see this, and only once the group is confirmed.</p>
          {save.error && <p className="text-xs text-bad">{errorMessage(save.error)}</p>}
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={save.isPending} disabled={text.trim().length < 3}>
              Save spot
            </Button>
            {editing && (
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}

export function ParticipantsPanel({ guild }: { guild: GuildDetailDto }) {
  return (
    <Panel>
      <PanelHeader title="Who's in" description="Nobody is in until they say yes themselves. A forecast never says yes for you." />
      <ul className="mb-4 flex flex-col gap-3">
        {guild.roles.map((r) => {
          const pctDone = Math.min(1, r.min === 0 ? 1 : r.committed / r.min);
          return (
            <li key={r.slug}>
              <div className="flex items-baseline justify-between text-[13px]">
                <span className="text-fog-200">
                  {r.name}
                  {r.mandatory ? "" : " (optional)"}
                </span>
                <span className="num text-fog-400">
                  {r.committed}/{r.min}
                  {r.max > r.min ? ` (max ${r.max})` : ""}
                </span>
              </div>
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-fog-50/[0.08]">
                <div className={`h-full rounded-full transition-[width] duration-700 ${pctDone >= 1 ? "bg-ok" : "bg-accent"}`} style={{ width: `${pctDone * 100}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
      <ul className="flex flex-col divide-y divide-line">
        {guild.slots.map((s) => (
          <li key={s.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
            <div className="min-w-0">
              <p className="truncate text-fog-50">
                @{s.handle} {s.isMe && <span className="text-accent-soft">(you)</span>}
              </p>
              <p className="text-xs text-fog-400">
                {s.roleName}
                {s.isDemo ? " · practice partner" : ""}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
              {s.signedWithWallet && (
                <span title="Said yes with a verified wallet signature">
                  <PenLine className="size-3.5 text-pulse-300" />
                </span>
              )}
              {s.attended === true && (
                <span title="Showed up">
                  <UserCheck className="size-3.5 text-ok" />
                </span>
              )}
              {s.responseSource === "simulated_participant" && <SimulatedTag label="Simulated" title="This reply was generated: practice partners are not real people" />}
              <Badge tone={slotTone[s.status]}>{slotLabel[s.status]}</Badge>
            </div>
          </li>
        ))}
      </ul>
      <MeetingSpot guild={guild} />
    </Panel>
  );
}
