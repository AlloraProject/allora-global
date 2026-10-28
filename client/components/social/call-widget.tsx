"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { useEffect, useState } from "react";
import type { MeetupDetailDto } from "@allora-global/shared/contracts";
import { callPoints } from "@allora-global/shared/social";
import { api, errorMessage } from "@/lib/api";
import { socialKeys } from "@/lib/social";
import { keys } from "@/lib/queries";
import { signed } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";

/**
 * Call whether a plan happens. Pick a side, then how sure you are. Foresight is scored against the
 * network forecast at the time of your call: beat it and you gain, miss and you lose.
 */
export function CallWidget({ meetup }: { meetup: MeetupDetailDto }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const initial = meetup.myCall ?? meetup.chance;
  const [side, setSide] = useState<"yes" | "no">(initial >= 0.5 ? "yes" : "no");
  const [confidence, setConfidence] = useState(Math.min(99, Math.max(51, Math.round(Math.max(initial, 1 - initial) * 100))));
  useEffect(() => {
    if (meetup.myCall !== null) {
      setSide(meetup.myCall >= 0.5 ? "yes" : "no");
      setConfidence(Math.round(Math.max(meetup.myCall, 1 - meetup.myCall) * 100));
    }
  }, [meetup.myCall]);
  const probability = side === "yes" ? confidence / 100 : 1 - confidence / 100;
  const network = meetup.chance;
  const ifHappens = callPoints(probability, network, true);
  const ifNot = callPoints(probability, network, false);
  const networkPct = Math.round(network * 100);
  const yourPct = Math.round(probability * 100);
  const stance =
    yourPct === networkPct
      ? `You agree with the network's ${networkPct}%, so this scores close to zero either way. Move the slider to back your own view.`
      : yourPct > networkPct
        ? `You're more confident it happens than the network (${networkPct}%). You gain Foresight if it happens.`
        : `You're more doubtful than the network (${networkPct}%). You gain Foresight if it falls through.`;
  const call = useMutation({
    mutationFn: () => api<MeetupDetailDto>(`/api/meetups/${meetup.id}/call`, { method: "POST", body: { probability: Math.round(probability * 100) / 100 } }),
    onSuccess: (detail) => {
      queryClient.setQueryData(socialKeys.meetup(meetup.id), detail);
      void queryClient.invalidateQueries({ queryKey: socialKeys.myCalls });
      void queryClient.invalidateQueries({ queryKey: socialKeys.progress });
      void queryClient.invalidateQueries({ queryKey: keys.me });
      toast.push({ tone: "success", title: "Call locked in", description: `You said ${Math.round(probability * 100)}% it happens. It settles at the RSVP deadline.` });
    },
    onError: (error) => toast.push({ tone: "error", title: "Could not save your call", description: errorMessage(error) }),
  });
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2">
        {(["yes", "no"] as const).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => setSide(option)}
            aria-pressed={side === option}
            className={clsx(
              "flex items-center justify-center gap-2 rounded-[14px] border px-4 py-3 font-semibold transition-all",
              side === option
                ? option === "yes"
                  ? "border-signal-400 bg-signal-400 text-ink-950 shadow-[0_10px_30px_-12px_rgb(111_240_211/0.8)]"
                  : "border-bad bg-bad text-ink-950 shadow-[0_10px_30px_-12px_rgb(248_113_113/0.8)]"
                : "border-ink-600 bg-ink-850 text-fog-200 hover:border-ink-500",
            )}
          >
            {option === "yes" ? <ThumbsUp className="size-4" /> : <ThumbsDown className="size-4" />}
            {option === "yes" ? "It happens" : "It won't fill"}
          </button>
        ))}
      </div>
      <div>
        <div className="mb-2 flex items-baseline justify-between">
          <span className="text-sm text-fog-300">How sure are you?</span>
          <span className="font-display text-2xl font-bold text-fog-50 tabular-nums">{confidence}%</span>
        </div>
        <input type="range" min={51} max={99} value={confidence} onChange={(event) => setConfidence(Number(event.target.value))} className="w-full accent-signal-400" aria-label="Confidence" />
        <div className="mt-1 flex justify-between text-[11px] text-fog-500">
          <span>Coin flip</span>
          <span>Certain</span>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 text-center text-xs">
        {[
          { label: "If it happens", points: ifHappens },
          { label: "If it doesn't", points: ifNot },
        ].map((outcome) => (
          <div
            key={outcome.label}
            className={clsx(
              "rounded-[12px] border px-3 py-2",
              outcome.points > 0 ? "border-signal-500/30 bg-signal-500/10" : outcome.points < 0 ? "border-bad/30 bg-bad/10" : "border-ink-600 bg-ink-850",
            )}
          >
            <p className="text-fog-300">{outcome.label}</p>
            <p className={clsx("num text-lg font-bold", outcome.points > 0 ? "text-signal-300" : outcome.points < 0 ? "text-bad" : "text-fog-200")}>{signed(outcome.points)}</p>
          </div>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-fog-400">{stance}</p>
      <Button onClick={() => call.mutate()} loading={call.isPending} size="lg" variant="pulse">
        {meetup.myCall === null ? "Lock in my call" : "Update my call"}
      </Button>
    </div>
  );
}

export function ForecastBreakdown({ workers, crowd }: { workers: MeetupDetailDto["forecast"]; crowd: MeetupDetailDto["crowd"] }) {
  return (
    <div className="flex flex-col gap-3">
      {workers.map((worker) => (
        <div key={worker.key}>
          <div className="mb-1 flex items-center justify-between text-xs">
            <span className="text-fog-200">
              {worker.label}
              {worker.key === "crowd" && <span className="text-fog-500"> · {crowd.count} calls</span>}
            </span>
            <span className="num text-fog-100">
              {Math.round(worker.probability * 100)}% <span className="text-fog-500">· weight {Math.round(worker.weight * 100)}%</span>
            </span>
          </div>
          <div className="h-1.5 overflow-hidden rounded-full bg-ink-700">
            <div className="h-full rounded-full bg-gradient-to-r from-sky-500 to-signal-400" style={{ width: `${worker.probability * 100}%`, opacity: 0.45 + worker.weight }} />
          </div>
        </div>
      ))}
      {crowd.count > 0 && (
        <div>
          <p className="mb-1 text-xs text-fog-400">How the crowd called it</p>
          <div className="flex h-12 items-end gap-1">
            {crowd.histogram.map((count, index) => {
              const peak = Math.max(1, ...crowd.histogram);
              return <div key={index} className="flex-1 rounded-t bg-pulse-400/70" style={{ height: `${Math.max(4, (count / peak) * 100)}%`, opacity: count === 0 ? 0.25 : 1 }} title={`${index * 10}–${index * 10 + 9}%: ${count}`} />;
            })}
          </div>
          <div className="mt-1 flex justify-between text-[10px] text-fog-500">
            <span>0%</span>
            <span>50%</span>
            <span>100%</span>
          </div>
        </div>
      )}
    </div>
  );
}
