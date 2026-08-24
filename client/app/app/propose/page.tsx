"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { useMemo, useRef, useState } from "react";
import { proposeGuildSchema, type FormationRunDto, type TemplateDto } from "@allora-global/shared/contracts";
import { api, errorMessage, newIdempotencyKey } from "@/lib/api";
import { amount, pct } from "@/lib/format";
import { useMe, useTemplates, useTerritory } from "@/lib/queries";
import { Badge, ModeBadge } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select } from "@/components/ui/form";
import { SkeletonList } from "@/components/ui/feedback";
import { PageHeader, Panel, PanelHeader } from "@/components/ui/panel";
import { FormationResult } from "@/components/app/formation-result";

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
    t.assetTerms.costShare && `cost share ${amount(t.assetTerms.costShare.amount, t.assetTerms.costShare.asset, 2)} → ${t.assetTerms.costShare.payee}`,
    t.assetTerms.bond && `bond ${amount(t.assetTerms.bond.amount, t.assetTerms.bond.asset, 2)}`,
    t.assetTerms.sponsorPool && `sponsor pool ${amount(t.assetTerms.sponsorPool.amount, t.assetTerms.sponsorPool.asset, 2)}`,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "free";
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
        eyebrow="Application plane"
        title="Propose a guild"
        description="Pick a reviewed template, a time and a place. The formation engine fills the other roles from people whose intents fit, then the formation topic and the decision policy evaluate it like any other candidate."
      />
      {templates.isLoading && <SkeletonList rows={2} />}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3" role="radiogroup" aria-label="Guild template">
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
            className={clsx("panel flex flex-col gap-2 p-4 text-left transition-colors", slug === t.slug ? "border-ember-400 shadow-[0_0_0_1px_var(--color-ember-400)]" : "hover:border-ink-500")}
          >
            <div className="flex flex-wrap items-center gap-1.5">
              <ModeBadge mode={t.mode} />
              <Badge tone={t.riskTier === "low" ? "ok" : "warn"}>{t.riskTier} risk</Badge>
              {t.isMaterial && <Badge tone="pulse">paid · vault</Badge>}
            </div>
            <p className="font-semibold text-fog-50">{t.title}</p>
            <p className="text-xs text-fog-400">{t.summary}</p>
            <p className="text-[11px] text-fog-300">
              {t.roles.map((r) => `${r.name} ${r.min}${r.max > r.min ? `–${r.max}` : ""}${r.mandatory ? "" : "?"}`).join(" · ")} · {t.durationMinutes} min
            </p>
            <p className="text-[11px] text-fog-500">
              {terms(t)} · exposes at p ≥ {pct(t.policy.minProbability)} · v{t.version}
            </p>
          </button>
        ))}
      </div>

      {template && !run && (
        <Panel>
          <PanelHeader title={`Details for ${template.title}`} description={`Evidence rule: ${template.evidenceRule}`} />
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
                Generate and evaluate
              </Button>
            </div>
          </div>
        </Panel>
      )}

      {run && (
        <Panel>
          <PanelHeader title="Proposal evaluated" actions={<Button variant="ghost" size="sm" onClick={() => setRun(null)}>Propose another</Button>} />
          <FormationResult run={run} />
        </Panel>
      )}
    </div>
  );
}
