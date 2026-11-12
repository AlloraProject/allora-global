"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { useMemo, useRef, useState } from "react";
import { proposeGuildSchema, type FormationRunDto, type TemplateDto } from "@allora-global/shared/contracts";
import { api, errorMessage, newIdempotencyKey } from "@/lib/api";
import { COVERS, coverFor, SCENES } from "@allora-global/shared/social";
import { amount } from "@/lib/format";
import { useMe, useTemplates, useTerritory } from "@/lib/queries";
import { Badge } from "@/components/ui/badges";
import { ModeTag } from "@/components/social/cards";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select } from "@/components/ui/form";
import { SkeletonList } from "@/components/ui/feedback";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/panel";
import { FormationResult } from "@/components/app/formation-result";
import { MatchingSetup } from "@/components/app/matching-setup";

function toLocalInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function initialForm() {
  return {
    startAt: toLocalInput(new Date(Date.now() + 3 * 3_600_000)),
    deadlineMinutes: 10,
    zoneId: "",
    venueId: "",
    proposerRole: "",
    title: "",
  };
}

const DEADLINES = [
  { label: "10 minutes", minutes: 10 },
  { label: "1 hour", minutes: 60 },
  { label: "6 hours", minutes: 360 },
  { label: "24 hours", minutes: 1440 },
];

function terms(t: TemplateDto) {
  const parts = [
    t.assetTerms.costShare && `${amount(t.assetTerms.costShare.amount, t.assetTerms.costShare.asset, 2)} each to ${t.assetTerms.costShare.payee}`,
    t.assetTerms.bond && `${amount(t.assetTerms.bond.amount, t.assetTerms.bond.asset, 2)} no-show deposit`,
    t.assetTerms.sponsorPool && `${amount(t.assetTerms.sponsorPool.amount, t.assetTerms.sponsorPool.asset, 2)} sponsor pool`,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "Free";
}

export default function ProposePage() {
  const me = useMe();
  const templates = useTemplates();
  const territory = useTerritory();
  const queryClient = useQueryClient();
  const key = useRef(newIdempotencyKey());
  const [slug, setSlug] = useState<string | null>(null);
  const template = templates.data?.find((t) => t.slug === slug) ?? null;
  const [form, setForm] = useState(initialForm);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [run, setRun] = useState<FormationRunDto | null>(null);
  const zoneId = form.zoneId || me.data?.profile?.homeZoneId || "";

  const venues = useMemo(
    () =>
      (territory.data?.venues ?? [])
        .filter((v) => !template || template.venueKinds.includes(v.kind))
        .sort((a, b) => Number(b.zoneId === zoneId) - Number(a.zoneId === zoneId)),
    [territory.data, template, zoneId],
  );
  const myRoles = useMemo(() => (template ? template.roles.filter((r) => me.data?.roles.includes(r.slug)) : []), [template, me.data]);

  const propose = useMutation({
    mutationFn: async () => {
      const start = new Date(form.startAt);
      const deadline = new Date(Math.min(Date.now() + form.deadlineMinutes * 60_000, start.getTime() - 60_000));
      const payload = {
        templateSlug: slug,
        startAt: start.toISOString(),
        zoneId,
        venueId: form.venueId || null,
        commitmentDeadline: deadline.toISOString(),
        proposerRole: form.proposerRole,
        ...(form.title.trim() ? { title: form.title.trim() } : {}),
      };
      const check = proposeGuildSchema.safeParse(payload);
      if (!check.success) {
        const errs: Record<string, string> = {};
        for (const i of check.error.issues) errs[String(i.path[0])] ??= i.message;
        setErrors(errs);
        throw new Error("Please complete the highlighted fields");
      }
      setErrors({});
      return api<FormationRunDto>("/api/guilds/propose", { method: "POST", body: check.data, idempotencyKey: key.current });
    },
    onSuccess: async (result) => {
      setRun(result);
      key.current = newIdempotencyKey();
      await queryClient.invalidateQueries({ queryKey: ["guilds"] });
    },
  });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        image={SCENES.build}
        eyebrow="AI matching"
        title={<>Compose a <span className="text-gradient">group</span></>}
        description="Pick a kind of plan, a time and a place. The network finds people whose asks fit the other spots, forecasts whether the group will come together, and invites them."
      />
      {me.data && !me.data.matchingReady && <MatchingSetup />}
      {templates.isLoading && <SkeletonList rows={2} />}
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3" role="radiogroup" aria-label="Kind of plan">
        {templates.data?.map((t) => (
          <button
            key={t.slug}
            type="button"
            role="radio"
            aria-checked={slug === t.slug}
            onClick={() => {
              setSlug(t.slug);
              setForm((f) => ({ ...f, venueId: "", proposerRole: t.roles.find((r) => me.data?.roles.includes(r.slug))?.slug ?? "" }));
              setRun(null);
            }}
            className={clsx("card card-hover flex flex-col text-left", slug === t.slug && "ring-2 ring-ember-400")}
          >
            <div className="cover aspect-[16/7]">
              <img src={COVERS[coverFor([], t.mode)]} alt="" loading="lazy" />
              <div className="absolute left-3 top-3 z-10 flex flex-wrap gap-1.5">
                <ModeTag mode={t.mode} />
                {t.isMaterial && <span className="rounded-full bg-pulse-500/80 px-2 py-0.5 text-[11px] font-semibold text-white">Paid</span>}
              </div>
              <p className="absolute inset-x-3 bottom-3 z-10 font-display text-lg font-semibold leading-tight text-white">{t.title}</p>
            </div>
            <div className="flex flex-1 flex-col gap-2 p-4">
              <p className="text-sm text-fog-300">{t.summary}</p>
              <p className="text-xs text-fog-400">
                {t.roles.map((r) => `${r.min}${r.max > r.min ? `–${r.max}` : ""} ${r.name.toLowerCase()}${r.mandatory ? "" : " (optional)"}`).join(" · ")} · {t.durationMinutes} min
              </p>
              <p className="mt-auto flex items-center gap-2 text-xs text-fog-500">
                <Badge tone={t.riskTier === "low" ? "ok" : "warn"}>{t.riskTier === "low" ? "Easygoing" : "Needs care"}</Badge>
                {terms(t)}
              </p>
            </div>
          </button>
        ))}
      </div>

      {template && !run && (
        <Panel>
          <PanelHeader title={`Set up ${template.title}`} description={`How it's confirmed afterwards: ${template.evidenceRule}`} />
          <div className="grid gap-4 md:grid-cols-2">
            <Field label="Start time" error={errors.startAt}>
              {(a) => <Input {...a} type="datetime-local" value={form.startAt} onChange={(e) => setForm({ ...form, startAt: e.target.value })} />}
            </Field>
            <Field label="Commitment window" hint="Everyone must commit before this closes (and before the start)." error={errors.commitmentDeadline}>
              {(a) => (
                <Select {...a} value={form.deadlineMinutes} onChange={(e) => setForm({ ...form, deadlineMinutes: Number(e.target.value) })}>
                  {DEADLINES.map((d) => (
                    <option key={d.minutes} value={d.minutes}>
                      {d.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Zone" error={errors.zoneId}>
              {(a) => (
                <Select {...a} value={zoneId} onChange={(e) => setForm({ ...form, zoneId: e.target.value, venueId: "" })}>
                  <option value="">Choose…</option>
                  {territory.data?.zones.map((z) => (
                    <option key={z.id} value={z.id}>
                      {z.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Venue" hint="Leave on automatic to let the engine pick the closest suitable venue." error={errors.venueId}>
              {(a) => (
                <Select {...a} value={form.venueId} onChange={(e) => setForm({ ...form, venueId: e.target.value })}>
                  <option value="">Automatic (nearest suitable)</option>
                  {venues.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} · cap {v.capacity}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Your role" error={errors.proposerRole}>
              {(a) => (
                <Select {...a} value={form.proposerRole} onChange={(e) => setForm({ ...form, proposerRole: e.target.value })}>
                  <option value="">Choose…</option>
                  {myRoles.map((r) => (
                    <option key={r.slug} value={r.slug}>
                      {r.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Title (optional)" error={errors.title}>
              {(a) => <Input {...a} maxLength={80} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={template.title} />}
            </Field>
          </div>
          {myRoles.length === 0 && <p className="mt-3 text-xs text-warn">None of your profile roles appear in this template. Add one in Settings to propose it.</p>}
          <div className="mt-5 flex flex-col gap-3">
            <FormError message={propose.error ? errorMessage(propose.error) : null} />
            <div>
              <Button size="lg" onClick={() => propose.mutate()} loading={propose.isPending} disabled={!myRoles.length}>
                Find people for this
              </Button>
            </div>
          </div>
        </Panel>
      )}

      {run && (
        <Panel>
          <PanelHeader title="Here's your group" actions={<Button variant="ghost" size="sm" onClick={() => setRun(null)}>Compose another</Button>} />
          <FormationResult run={run} />
        </Panel>
      )}
    </div>
  );
}
