"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { MeDto, RoleDto } from "@allora-global/shared/contracts";
import { GUILD_MODES, MODE_LABELS } from "@allora-global/shared/domain";
import { api, errorMessage } from "@/lib/api";
import { fixed } from "@/lib/format";
import { keys, useReputation, useRoles, useTerritory } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Chip, Field, FormError, Select } from "@/components/ui/form";
import { Skeleton } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";

/** AI matching preferences. Optional: the platform works without them. */
export function MatchingSettings({ me }: { me: MeDto }) {
  const territory = useTerritory();
  const roles = useRoles();
  const reputation = useReputation();
  const toast = useToast();
  const queryClient = useQueryClient();
  const profile = me.profile!;
  const [form, setForm] = useState({
    homeZoneId: profile.homeZoneId ?? "",
    travelRadiusKm: profile.travelRadiusKm,
    maxRiskTier: (profile.maxRiskTier === "moderate" ? "moderate" : "low") as "low" | "moderate",
  });
  const [selected, setSelected] = useState<string[]>(me.roles);
  const byMode = useMemo(() => {
    const map = new Map<string, RoleDto[]>();
    for (const mode of GUILD_MODES) map.set(mode, (roles.data ?? []).filter((role) => role.modes[0] === mode));
    return map;
  }, [roles.data]);
  const save = useMutation({
    mutationFn: async () => {
      await api("/api/me/matching", { method: "PUT", body: form });
      await api("/api/me/roles", { method: "PUT", body: { roles: selected } });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.me });
      toast.push({ tone: "success", title: "Matching preferences saved", description: "AI matching can now place you in groups." });
    },
  });
  const toggle = (slug: string) => setSelected((list) => (list.includes(slug) ? list.filter((s) => s !== slug) : list.length >= 8 ? list : [...list, slug]));
  return (
    <div className="flex flex-col gap-6">
      <section className="card p-5">
        <h2 className="font-display text-lg font-semibold text-fog-50">How AI matching works</h2>
        <p className="mt-2 text-sm leading-relaxed text-fog-300">
          Tell us what you can do and when. The matcher builds small groups where every role is covered, everyone&apos;s time overlaps and nobody travels too far,
          then the Allora formation topic predicts which groups will actually form. You always decide whether to commit. Matching runs in our pilot district, so pick
          the area there you&apos;re closest to. Your real location (Location tab) is separate.
        </p>
      </section>
      <section className="card flex flex-col gap-4 p-5">
        <h2 className="font-display text-lg font-semibold text-fog-50">Area and limits</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Matching area">
            {(a) =>
              territory.data ? (
                <Select {...a} value={form.homeZoneId} onChange={(e) => setForm({ ...form, homeZoneId: e.target.value })}>
                  <option value="">Choose an area…</option>
                  {territory.data.zones.map((zone) => (
                    <option key={zone.id} value={zone.id}>
                      {zone.name}
                    </option>
                  ))}
                </Select>
              ) : (
                <Skeleton className="h-10" />
              )
            }
          </Field>
          <Field label={`How far you'll travel: ${form.travelRadiusKm.toFixed(1)} km`}>
            {(a) => <input {...a} type="range" min={0.5} max={15} step={0.5} value={form.travelRadiusKm} onChange={(e) => setForm({ ...form, travelRadiusKm: Number(e.target.value) })} className="mt-3 accent-signal-400" />}
          </Field>
          <div>
            <p className="mb-2 text-xs font-medium text-fog-200">What kind of plans</p>
            <div className="flex flex-wrap gap-1.5">
              <Chip selected={form.maxRiskTier === "low"} onClick={() => setForm({ ...form, maxRiskTier: "low" })}>
                Casual, public places
              </Chip>
              <Chip selected={form.maxRiskTier === "moderate"} onClick={() => setForm({ ...form, maxRiskTier: "moderate" })}>
                Also paid or tool-heavy
              </Chip>
            </div>
          </div>
        </div>
      </section>
      <section className="card flex flex-col gap-4 p-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-fog-50">What you can do (up to 8)</h2>
          <p className="text-sm text-fog-400">Each role keeps its own track record. Roles marked with a check need a verified credential.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {GUILD_MODES.map((mode) => (
            <div key={mode}>
              <p className="mb-2 text-xs font-medium text-fog-300">{MODE_LABELS[mode]}</p>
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
        <section className="card p-5">
          <h2 className="font-display text-lg font-semibold text-fog-50">Track record by role</h2>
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
                <tr key={row.roleSlug} className="border-t border-ink-700/70">
                  <td className="py-2 text-fog-200">{row.roleName}</td>
                  <td className="num text-right">{row.successes}</td>
                  <td className="num text-right">{row.failures}</td>
                  <td className="num text-right text-signal-300">{fixed(row.mean * 100, 0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      <FormError message={save.error ? errorMessage(save.error) : null} />
      <Button size="lg" className="self-start" onClick={() => save.mutate()} loading={save.isPending} disabled={!form.homeZoneId || selected.length === 0}>
        Save matching preferences
      </Button>
    </div>
  );
}
