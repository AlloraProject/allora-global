"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type FormEvent } from "react";
import { updateProfileSchema, updateRolesSchema, type MeDto } from "@allora-global/shared/contracts";
import { GUILD_MODES, MODE_LABELS } from "@allora-global/shared/domain";
import { api, errorMessage } from "@/lib/api";
import { keys, useRoles, useTerritory } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Chip, Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { Skeleton } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";

export function ProfileForm({ me, onSaved, submitLabel }: { me: MeDto; onSaved?: () => void; submitLabel: string }) {
  const territory = useTerritory();
  const roles = useRoles();
  const queryClient = useQueryClient();
  const toast = useToast();
  const p = me.profile;
  const [form, setForm] = useState({
    displayName: p?.displayName ?? me.user.name,
    handle: p?.handle ?? me.user.email.split("@")[0]!.toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 24),
    bio: p?.bio ?? "",
    homeZoneId: p?.homeZoneId ?? "",
    travelRadiusKm: p?.travelRadiusKm ?? 3,
    maxRiskTier: (p?.maxRiskTier === "moderate" ? "moderate" : "low") as "low" | "moderate",
    ageConfirmed: p?.ageConfirmed ?? false,
  });
  const [selectedRoles, setSelectedRoles] = useState<string[]>(me.roles);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const rolesByMode = useMemo(() => {
    const map = new Map<string, NonNullable<typeof roles.data>>();
    for (const mode of GUILD_MODES) map.set(mode, (roles.data ?? []).filter((r) => r.modes[0] === mode));
    return map;
  }, [roles.data]);

  const save = useMutation({
    mutationFn: async () => {
      await api("/api/me/profile", { method: "PUT", body: { ...form, ageConfirmed: form.ageConfirmed } });
      await api("/api/me/roles", { method: "PUT", body: { roles: selectedRoles } });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.me });
      toast.push({ tone: "success", title: "Profile saved" });
      onSaved?.();
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    const profile = updateProfileSchema.safeParse(form);
    const roleCheck = updateRolesSchema.safeParse({ roles: selectedRoles });
    const errs: Record<string, string> = {};
    if (!profile.success) for (const i of profile.error.issues) errs[String(i.path[0])] ??= i.message;
    if (!roleCheck.success) errs.roles = roleCheck.error.issues[0]?.message ?? "Choose at least one role";
    setErrors(errs);
    if (Object.keys(errs).length === 0) save.mutate();
  }

  const toggleRole = (slug: string) => setSelectedRoles((list) => (list.includes(slug) ? list.filter((r) => r !== slug) : list.length >= 8 ? list : [...list, slug]));

  return (
    <form onSubmit={submit} noValidate className="grid gap-6 lg:grid-cols-2">
      <fieldset className="panel flex flex-col gap-4 p-5">
        <legend className="sr-only">About you</legend>
        <p className="eyebrow">About you</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Display name" error={errors.displayName}>
            {(a) => <Input {...a} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />}
          </Field>
          <Field label="Handle" error={errors.handle} hint="Shown to people you are grouped with.">
            {(a) => <Input {...a} value={form.handle} onChange={(e) => setForm({ ...form, handle: e.target.value.toLowerCase() })} />}
          </Field>
        </div>
        <Field label="Short bio (optional)" error={errors.bio}>
          {(a) => <Textarea {...a} rows={3} maxLength={280} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />}
        </Field>
      </fieldset>

      <fieldset className="panel flex flex-col gap-4 p-5">
        <legend className="sr-only">Boundaries</legend>
        <p className="eyebrow">Boundaries (hard constraints)</p>
        <Field label="Home zone" error={errors.homeZoneId} hint="Discovery uses coarse zones; exact meeting points are shared only after a guild forms.">
          {(a) =>
            territory.data ? (
              <Select {...a} value={form.homeZoneId} onChange={(e) => setForm({ ...form, homeZoneId: e.target.value })}>
                <option value="">Choose a zone…</option>
                {territory.data.zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.name} ({z.code})
                  </option>
                ))}
              </Select>
            ) : (
              <Skeleton className="h-10" />
            )
          }
        </Field>
        <Field label={`Travel radius: ${form.travelRadiusKm.toFixed(1)} km`} error={errors.travelRadiusKm}>
          {(a) => (
            <input
              {...a}
              type="range"
              min={0.5}
              max={15}
              step={0.5}
              value={form.travelRadiusKm}
              onChange={(e) => setForm({ ...form, travelRadiusKm: Number(e.target.value) })}
              className="accent-ember-400"
            />
          )}
        </Field>
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-fog-200">Highest risk tier you will join</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Risk tier">
            {(["low", "moderate"] as const).map((tier) => (
              <Chip key={tier} selected={form.maxRiskTier === tier} onClick={() => setForm({ ...form, maxRiskTier: tier })}>
                {tier === "low" ? "Low: public venues, hobbies" : "Moderate: paid projects, tools"}
              </Chip>
            ))}
            <Chip selected={false} onClick={() => undefined} disabled>
              High: restricted in this pilot
            </Chip>
          </div>
        </div>
        <label className="flex items-start gap-2 text-sm text-fog-200">
          <input type="checkbox" checked={form.ageConfirmed} onChange={(e) => setForm({ ...form, ageConfirmed: e.target.checked })} className="mt-0.5 accent-ember-400" />
          I confirm I am 18 or older.
        </label>
        {errors.ageConfirmed && <p className="text-xs text-bad">{errors.ageConfirmed}</p>}
      </fieldset>

      <fieldset className="panel flex flex-col gap-4 p-5 lg:col-span-2">
        <legend className="sr-only">Roles</legend>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="eyebrow">Roles you can take (up to 8)</p>
          <p className="text-xs text-fog-400">Reputation is tracked per role, never as one global score.</p>
        </div>
        {roles.isLoading && <Skeleton className="h-24" />}
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          {GUILD_MODES.map((mode) => (
            <div key={mode}>
              <p className="mb-2 text-xs font-medium text-fog-300">{MODE_LABELS[mode]}</p>
              <div className="flex flex-wrap gap-1.5">
                {(rolesByMode.get(mode) ?? []).map((r) => (
                  <Chip key={r.slug} selected={selectedRoles.includes(r.slug)} onClick={() => toggleRole(r.slug)}>
                    {r.name}
                    {r.credentialRequired ? " ✓" : ""}
                  </Chip>
                ))}
              </div>
            </div>
          ))}
        </div>
        {errors.roles && <p className="text-xs text-bad">{errors.roles}</p>}
        <p className="text-xs text-fog-500">✓ roles need a verified credential before the formation engine will place you in them.</p>
      </fieldset>

      <div className="flex flex-col gap-3 lg:col-span-2">
        <FormError message={save.error ? errorMessage(save.error) : null} />
        <div>
          <Button type="submit" size="lg" loading={save.isPending}>
            {submitLabel}
          </Button>
        </div>
      </div>
    </form>
  );
}
