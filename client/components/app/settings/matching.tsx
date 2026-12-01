"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { MeDto, RoleDto } from "@allora-global/shared/contracts";
import { GUILD_MODES, MODE_LABELS } from "@allora-global/shared/domain";
import { api, errorMessage } from "@/lib/api";
import { fixed, kmToMiles, milesToKm } from "@/lib/format";
import { keys, useReputation, useRoles } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Chip, FormError } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { PlaceForm } from "@/components/app/place-form";

const MILE_STEPS = [1, 2, 3, 5, 8, 10, 15, 20, 30];

/** The closest step to a stored distance, so an existing preference lands on a real option. */
function nearestStep(km: number): number {
  const mi = kmToMiles(km);
  return MILE_STEPS.reduce((best, step) => (Math.abs(step - mi) < Math.abs(best - mi) ? step : best), MILE_STEPS[0]!);
}

/** AI matching preferences. Optional: the platform works without them. */
export function MatchingSettings({ me }: { me: MeDto }) {
  const roles = useRoles();
  const reputation = useReputation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const profile = me.profile!;
  const [travelMiles, setTravelMiles] = useState(nearestStep(profile.travelRadiusKm));
  const [maxRiskTier, setMaxRiskTier] = useState<"low" | "moderate">(profile.maxRiskTier === "moderate" ? "moderate" : "low");
  const [selected, setSelected] = useState<string[]>(me.roles);
  const byMode = useMemo(() => {
    const map = new Map<string, RoleDto[]>();
    for (const mode of GUILD_MODES) map.set(mode, (roles.data ?? []).filter((role) => role.modes[0] === mode));
    return map;
  }, [roles.data]);
  const save = useMutation({
    mutationFn: async () => {
      await api("/api/me/matching", { method: "PUT", body: { travelRadiusKm: milesToKm(travelMiles), maxRiskTier } });
      await api("/api/me/roles", { method: "PUT", body: { roles: selected } });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.me });
      toast.push({ tone: "success", title: "Matching preferences saved", description: profile.place ? "AI matching can now place you in groups." : "Add your location and you're ready." });
    },
  });
  const toggle = (slug: string) => setSelected((list) => (list.includes(slug) ? list.filter((s) => s !== slug) : list.length >= 8 ? list : [...list, slug]));
  const place = profile.place;

  return (
    <div className="flex flex-col gap-6">
      <section className="card p-6">
        <p className="kicker">How it works</p>
        <h2 className="mt-2 font-display text-2xl text-fog-50">Small groups, put together for you</h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-fog-300">
          Say what you&apos;re up for and when. The matcher looks around your location for a small group where every role is covered, everyone&apos;s time overlaps and
          nobody travels further than they want to. The Allora network then forecasts which groups will really come together, and only good bets become invites. You
          always decide whether to say yes.
        </p>
      </section>

      <section className="card flex flex-col gap-5 p-6">
        <div>
          <h2 className="font-display text-xl text-fog-50">Where you are and how far you&apos;ll go</h2>
          <p className="mt-1 text-sm text-fog-400">Matching starts from your saved location. You can pick a different place each time you ask.</p>
        </div>
        {place ? (
          <div className="flex flex-wrap items-center gap-3 rounded-[16px] border border-line bg-fog-50/[0.03] px-4 py-3">
            <span className="grid size-9 place-items-center rounded-full bg-accent/[0.14] text-accent">
              <MapPin className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[15px] text-fog-50">{[place.street, place.city, place.state].filter(Boolean).join(", ")}</p>
              <p className="text-xs text-fog-400">Your saved location</p>
            </div>
            <Link href="/app/settings?tab=location" className="link text-sm">
              Change
            </Link>
          </div>
        ) : (
          <div className="rounded-[16px] border border-accent/40 bg-accent/[0.06] p-4">
            <p className="mb-3 text-sm text-fog-100">Add your location first. Matching needs to know which city to look in.</p>
            <PlaceForm place={null} />
          </div>
        )}

        <div>
          <p className="mb-2 text-[13px] font-medium text-fog-200">How far you&apos;ll travel</p>
          <div className="flex flex-wrap gap-1.5">
            {MILE_STEPS.map((step) => (
              <Chip key={step} selected={travelMiles === step} onClick={() => setTravelMiles(step)}>
                {step} mi
              </Chip>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-2 text-[13px] font-medium text-fog-200">What kind of plans</p>
          <div className="flex flex-wrap gap-1.5">
            <Chip selected={maxRiskTier === "low"} onClick={() => setMaxRiskTier("low")}>
              Casual, public places
            </Chip>
            <Chip selected={maxRiskTier === "moderate"} onClick={() => setMaxRiskTier("moderate")}>
              Also paid or tool-heavy
            </Chip>
          </div>
        </div>
      </section>

      <section className="card flex flex-col gap-4 p-6">
        <div>
          <h2 className="font-display text-xl text-fog-50">What you can do</h2>
          <p className="mt-1 text-sm text-fog-400">Pick up to 8. Each role keeps its own track record. Roles marked with a check need a verified credential.</p>
        </div>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-5">
          {GUILD_MODES.map((mode) => (
            <div key={mode}>
              <p className="eyebrow mb-2">{MODE_LABELS[mode]}</p>
              <div className="flex flex-wrap gap-1.5">
                {(byMode.get(mode) ?? []).map((role) => (
                  <Chip key={role.slug} selected={selected.includes(role.slug)} onClick={() => toggle(role.slug)}>
                    {role.name}
                    {role.credentialRequired ? " ✓" : ""}
                  </Chip>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      {reputation.data && reputation.data.length > 0 && (
        <section className="card p-6">
          <h2 className="font-display text-xl text-fog-50">Track record by role</h2>
          <table className="mt-3 w-full text-sm">
            <thead className="text-xs text-fog-500">
              <tr>
                <th className="py-1 text-left font-normal">Role</th>
                <th className="text-right font-normal">Showed up</th>
                <th className="text-right font-normal">Missed</th>
                <th className="text-right font-normal">Reliability</th>
              </tr>
            </thead>
            <tbody>
              {reputation.data.map((row) => (
                <tr key={row.roleSlug} className="border-t border-line">
                  <td className="py-2 text-fog-200">{row.roleName}</td>
                  <td className="num text-right">{row.successes}</td>
                  <td className="num text-right">{row.failures}</td>
                  <td className="num text-right text-fog-50">{fixed(row.mean * 100, 0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <FormError message={save.error ? errorMessage(save.error) : null} />
      <Button size="lg" className="self-start" onClick={() => save.mutate()} loading={save.isPending} disabled={selected.length === 0}>
        Save matching preferences
      </Button>
    </div>
  );
}
