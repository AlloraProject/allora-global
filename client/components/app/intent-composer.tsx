"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Sparkles, Wand2 } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { createIntentSchema, type FormationRunDto, type IntentDraftDto, type IntentDto, type MeDto } from "@allora-global/shared/contracts";
import { GUILD_MODES, MODE_LABELS, type AssetCode, type GuildMode } from "@allora-global/shared/domain";
import { api, errorMessage, newIdempotencyKey } from "@/lib/api";
import { keys, useRoles, useTemplates, useTerritory } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badges";
import { Chip, Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { Notice } from "@/components/ui/feedback";
import { useToast } from "@/components/ui/toast";
import { FormationResult } from "./formation-result";

function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const EXAMPLES = [
  "I can play football this weekend near Riverside, up to $10",
  "I'd like to learn Spanish tomorrow evening around the library",
  "I can design for a prototype sprint on Saturday afternoon for 6 hours",
];

export function IntentComposer({ me, onDone }: { me: MeDto; onDone?: () => void }) {
  const territory = useTerritory();
  const roles = useRoles();
  const templates = useTemplates();
  const queryClient = useQueryClient();
  const toast = useToast();
  const idempotency = useRef(newIdempotencyKey());

  const now = new Date();
  const [text, setText] = useState("");
  const [draft, setDraft] = useState<IntentDraftDto | null>(null);
  const [form, setForm] = useState({
    mode: "play" as GuildMode,
    rolesOffered: [] as string[],
    templateInterests: [] as string[],
    windowStart: toLocalInput(new Date(now.getTime() + 30 * 60_000)),
    windowEnd: toLocalInput(new Date(now.getTime() + 26 * 3_600_000)),
    zoneId: me.profile?.homeZoneId ?? "",
    radiusKm: me.profile?.travelRadiusKm ?? 3,
    budgetAsset: "USDC_SIM" as AssetCode,
    budgetAmount: "",
    maxGroupSize: "",
    note: "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [run, setRun] = useState<FormationRunDto | null>(null);

  const myRoles = useMemo(() => (roles.data ?? []).filter((r) => me.roles.includes(r.slug) && r.modes.includes(form.mode)), [roles.data, me.roles, form.mode]);
  const modeTemplates = useMemo(() => (templates.data ?? []).filter((t) => t.mode === form.mode), [templates.data, form.mode]);

  const parse = useMutation({
    mutationFn: () => api<IntentDraftDto>("/api/intents/parse", { method: "POST", body: { text, timezoneOffsetMinutes: -new Date().getTimezoneOffset() } }),
    onSuccess: (result) => {
      setDraft(result);
      const d = result.draft;
      setForm((f) => ({
        ...f,
        mode: d.mode ?? f.mode,
        rolesOffered: d.rolesOffered.filter((r) => me.roles.includes(r)),
        templateInterests: d.templateInterests,
        windowStart: d.windowStart ? toLocalInput(new Date(d.windowStart)) : f.windowStart,
        windowEnd: d.windowEnd ? toLocalInput(new Date(d.windowEnd)) : f.windowEnd,
        zoneId: d.zoneId ?? f.zoneId,
        radiusKm: d.radiusKm ?? f.radiusKm,
        budgetAsset: d.budget?.asset ?? f.budgetAsset,
        budgetAmount: d.budget?.amount ?? f.budgetAmount,
      }));
    },
  });

  const create = useMutation({
    mutationFn: async () => {
      const payload = {
        mode: form.mode,
        rolesOffered: form.rolesOffered,
        templateInterests: form.templateInterests,
        windowStart: new Date(form.windowStart).toISOString(),
        windowEnd: new Date(form.windowEnd).toISOString(),
        zoneId: form.zoneId,
        radiusKm: form.radiusKm,
        budget: form.budgetAmount.trim() ? { asset: form.budgetAsset, amount: form.budgetAmount.trim() } : null,
        maxGroupSize: form.maxGroupSize ? Number(form.maxGroupSize) : null,
        note: form.note,
        parsedBy: draft ? (draft.parser === "openai" ? "ai_provider" : "local_parser") : "manual",
      };
      const check = createIntentSchema.safeParse(payload);
      if (!check.success) {
        const errs: Record<string, string> = {};
        for (const i of check.error.issues) errs[String(i.path[0])] ??= i.message;
        setErrors(errs);
        throw new Error("Please fix the highlighted fields");
      }
      setErrors({});
      const intent = await api<IntentDto>("/api/intents", { method: "POST", body: check.data, idempotencyKey: idempotency.current });
      return api<FormationRunDto>(`/api/intents/${intent.id}/form`, { method: "POST", idempotencyKey: `${idempotency.current}-form` });
    },
    onSuccess: async (result) => {
      setRun(result);
      idempotency.current = newIdempotencyKey();
      await Promise.all([queryClient.invalidateQueries({ queryKey: keys.intents }), queryClient.invalidateQueries({ queryKey: ["guilds"] })]);
      toast.push({ tone: "success", title: "Ask posted", description: result.generated.length === 0 ? "Nothing fits yet. We'll keep looking." : `${result.generated.length} possible ${result.generated.length === 1 ? "group" : "groups"} found` });
    },
  });

  const toggle = (list: "rolesOffered" | "templateInterests", value: string) =>
    setForm((f) => ({ ...f, [list]: f[list].includes(value) ? f[list].filter((v) => v !== value) : [...f[list], value] }));

  if (run) {
    return (
      <div className="flex flex-col gap-4">
        <FormationResult run={run} />
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => setRun(null)}>
            Post another ask
          </Button>
          {onDone && (
            <Button variant="ghost" onClick={onDone}>
              Close
            </Button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="panel-muted p-4">
        <label htmlFor="intent-text" className="mb-2 flex items-center gap-2 text-sm font-medium text-fog-100">
          <Wand2 className="size-4 text-signal-300" /> Describe it in your own words (optional)
        </label>
        <Textarea id="intent-text" rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLES[0]} maxLength={500} />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="signal" onClick={() => parse.mutate()} loading={parse.isPending} disabled={text.trim().length < 8} icon={<Sparkles className="size-3.5" />}>
            Draft the form
          </Button>
          {EXAMPLES.slice(1).map((ex) => (
            <button key={ex} type="button" className="text-xs text-fog-400 underline-offset-2 hover:text-fog-200 hover:underline" onClick={() => setText(ex)}>
              “{ex}”
            </button>
          ))}
        </div>
        {parse.error && <p className="mt-2 text-xs text-bad">{errorMessage(parse.error)}</p>}
        {draft && (
          <div className="mt-3 flex flex-col gap-2 text-xs">
            <p className="text-fog-300">
              Parsed by <span className="text-fog-100">{draft.parser === "openai" ? "the configured AI provider" : "the local deterministic parser"}</span>. Review every field below before posting.
            </p>
            {draft.notice && <Notice tone="warn">{draft.notice}</Notice>}
            <div className="flex flex-wrap gap-1.5">
              {draft.matched.map((m) => (
                <Badge key={m} tone="signal">
                  {m}
                </Badge>
              ))}
              {draft.unresolved.map((u) => (
                <Badge key={u} tone="warn">
                  fill in: {u}
                </Badge>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Kind of plan" error={errors.mode}>
          {(a) => (
            <Select {...a} value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value as GuildMode, rolesOffered: [], templateInterests: [] })}>
              {GUILD_MODES.map((m) => (
                <option key={m} value={m}>
                  {MODE_LABELS[m]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Area" error={errors.zoneId}>
          {(a) => (
            <Select {...a} value={form.zoneId} onChange={(e) => setForm({ ...form, zoneId: e.target.value })}>
              <option value="">Choose…</option>
              {territory.data?.zones.map((z) => (
                <option key={z.id} value={z.id}>
                  {z.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-fog-200">What you&apos;re up for</p>
        {myRoles.length === 0 ? (
          <p className="text-xs text-warn">None of your profile roles fit {MODE_LABELS[form.mode]}. Add one in Settings.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {myRoles.map((r) => (
              <Chip key={r.slug} selected={form.rolesOffered.includes(r.slug)} onClick={() => toggle("rolesOffered", r.slug)}>
                {r.name}
              </Chip>
            ))}
          </div>
        )}
        {errors.rolesOffered && <p className="mt-1 text-xs text-bad">{errors.rolesOffered}</p>}
      </div>

      <div>
        <p className="mb-2 text-xs font-medium text-fog-200">Only these kinds of plan (optional)</p>
        <div className="flex flex-wrap gap-1.5">
          {modeTemplates.map((t) => (
            <Chip key={t.slug} selected={form.templateInterests.includes(t.slug)} onClick={() => toggle("templateInterests", t.slug)}>
              {t.title}
            </Chip>
          ))}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Available from" error={errors.windowStart}>
          {(a) => <Input {...a} type="datetime-local" value={form.windowStart} onChange={(e) => setForm({ ...form, windowStart: e.target.value })} />}
        </Field>
        <Field label="Available until" error={errors.windowEnd}>
          {(a) => <Input {...a} type="datetime-local" value={form.windowEnd} onChange={(e) => setForm({ ...form, windowEnd: e.target.value })} />}
        </Field>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Field label={`Radius: ${form.radiusKm.toFixed(1)} km`} error={errors.radiusKm}>
          {(a) => <input {...a} type="range" min={0.5} max={15} step={0.5} value={form.radiusKm} onChange={(e) => setForm({ ...form, radiusKm: Number(e.target.value) })} className="accent-ember-400" />}
        </Field>
        <Field label="Budget per plan (optional)" error={errors.budget} hint="Plans that cost more are never offered to you.">
          {(a) => (
            <div className="flex gap-2">
              <Input {...a} inputMode="decimal" placeholder="e.g. 10" value={form.budgetAmount} onChange={(e) => setForm({ ...form, budgetAmount: e.target.value })} />
              <Select aria-label="Budget asset" value={form.budgetAsset} onChange={(e) => setForm({ ...form, budgetAsset: e.target.value as AssetCode })} className="w-32">
                <option value="USDC_SIM">USDC·sim</option>
                <option value="ALLO">ALLO</option>
              </Select>
            </div>
          )}
        </Field>
        <Field label="Max group size (optional)" error={errors.maxGroupSize}>
          {(a) => <Input {...a} inputMode="numeric" value={form.maxGroupSize} onChange={(e) => setForm({ ...form, maxGroupSize: e.target.value.replace(/\D/g, "") })} />}
        </Field>
      </div>

      <Field label="Private note (never shared or used for predictions)" error={errors.note}>
        {(a) => <Textarea {...a} rows={2} maxLength={500} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />}
      </Field>

      <FormError message={create.error ? errorMessage(create.error) : null} />
      <div className="flex flex-wrap items-center gap-3">
        <Button size="lg" onClick={() => create.mutate()} loading={create.isPending}>
          Post my ask and find matches
        </Button>
        <p className="text-xs text-fog-400">Every possible group gets a forecast first. Only good bets turn into invites.</p>
      </div>
    </div>
  );
}
