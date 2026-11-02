"use client";

import clsx from "clsx";
import { Globe2, Lock, UserCheck, Users } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { CreateGroupInput, GroupCardDto } from "@allora-global/shared/contracts";
import { GUILD_MODES, MODE_LABELS, type GuildMode } from "@allora-global/shared/domain";
import { BANNERS, imageSrc, levelForXp, US_STATES } from "@allora-global/shared/social";
import { useMe } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Select, Textarea } from "@/components/ui/form";
import { GroupCard } from "./cards";
import { ImagePicker } from "./image-picker";
import { InterestPicker } from "./interests";

export interface GroupFormValues {
  name: string;
  tagline: string;
  description: string;
  mode: GuildMode;
  interests: string[];
  visibility: "public" | "private";
  joinPolicy: "open" | "request";
  bannerKey: string | null;
  avatarKey: string | null;
  city: string;
  state: string;
}

export const emptyGroup = (place: { city?: string; state?: string } = {}): GroupFormValues => ({
  name: "",
  tagline: "",
  description: "",
  mode: "social",
  interests: [],
  visibility: "public",
  joinPolicy: "open",
  bannerKey: BANNERS[0]!.key,
  avatarKey: null,
  city: place.city ?? "",
  state: place.state ?? "",
});

export const toGroupInput = (values: GroupFormValues): CreateGroupInput => ({
  ...values,
  name: values.name.trim(),
  city: values.city.trim() || null,
  state: values.state || null,
});

function Choice({ selected, onClick, icon, title, text }: { selected: boolean; onClick: () => void; icon: ReactNode; title: string; text: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={clsx(
        "flex items-start gap-3 rounded-[14px] border p-3 text-left transition-colors",
        selected ? "border-signal-400 bg-signal-400/10" : "border-ink-600 bg-ink-850 hover:border-ink-500",
      )}
    >
      <span className={clsx("mt-0.5", selected ? "text-signal-300" : "text-fog-400")}>{icon}</span>
      <span>
        <span className="block text-sm font-semibold text-fog-50">{title}</span>
        <span className="block text-xs text-fog-400">{text}</span>
      </span>
    </button>
  );
}

/** Create or edit a group, with a live card preview. */
export function GroupForm({
  initial,
  submitLabel,
  pending,
  error,
  onSubmit,
}: {
  initial: GroupFormValues;
  submitLabel: string;
  pending: boolean;
  error: string | null;
  onSubmit: (values: GroupFormValues) => void;
}) {
  const me = useMe();
  const [form, setForm] = useState(initial);
  const set = <K extends keyof GroupFormValues>(key: K, value: GroupFormValues[K]) => setForm((current) => ({ ...current, [key]: value }));
  const profile = me.data?.profile;
  const preview: GroupCardDto = {
    id: "preview",
    slug: "",
    name: form.name || "Your group",
    tagline: form.tagline,
    mode: form.mode,
    interests: form.interests,
    banner: imageSrc(form.bannerKey) ?? BANNERS[0]!.src,
    avatar: imageSrc(form.avatarKey),
    city: form.city || null,
    state: form.state || null,
    memberCount: 1,
    visibility: form.visibility,
    joinPolicy: form.joinPolicy,
    myRole: "owner",
    myStatus: "active",
    upcoming: 0,
    members: profile ? [{ id: me.data!.user.id, handle: profile.handle, name: profile.displayName, portrait: profile.portrait, level: levelForXp(profile.xp) }] : [],
    isShowcase: false,
  };
  const valid = form.name.trim().length >= 3;
  return (
    <form
      className="grid gap-8 lg:grid-cols-[1fr_340px]"
      onSubmit={(event) => {
        event.preventDefault();
        if (valid) onSubmit(form);
      }}
    >
      <div className="flex flex-col gap-6">
        <section className="card flex flex-col gap-4 p-5">
          <Field label="Name">{(a) => <Input {...a} value={form.name} maxLength={60} onChange={(e) => set("name", e.target.value)} placeholder="Brooklyn Saturday Tennis" className="text-lg" />}</Field>
          <Field label="Tagline" hint="One line that tells people why to join.">
            {(a) => <Input {...a} value={form.tagline} maxLength={120} onChange={(e) => set("tagline", e.target.value)} placeholder="Doubles every Saturday, all levels, we bring balls." />}
          </Field>
          <Field label="About">{(a) => <Textarea {...a} rows={5} maxLength={4000} value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="Who it's for, how often you meet, what to expect the first time." />}</Field>
          <div>
            <p className="mb-2 text-xs font-medium text-fog-200">Kind</p>
            <div className="flex flex-wrap gap-1.5">
              {GUILD_MODES.map((mode) => (
                <button key={mode} type="button" onClick={() => set("mode", mode)} aria-pressed={form.mode === mode} className={clsx("rounded-full border px-3 py-1.5 text-sm", form.mode === mode ? "border-fog-50 bg-fog-50 text-ink-950" : "border-ink-600 text-fog-300 hover:text-fog-50")}>
                  {MODE_LABELS[mode]}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section className="card flex flex-col gap-4 p-5">
          <h2 className="font-display text-lg font-semibold text-fog-50">Look</h2>
          <ImagePicker kind="banner" value={form.bannerKey} onChange={(key) => set("bannerKey", key)} label="Banner" />
          <ImagePicker kind="cover" value={form.avatarKey} onChange={(key) => set("avatarKey", key)} label="Icon (optional): pick a picture or upload a logo" />
          {form.avatarKey && (
            <button type="button" onClick={() => set("avatarKey", null)} className="self-start text-xs text-fog-400 hover:text-fog-100">
              Use the first letter instead
            </button>
          )}
        </section>

        <section className="card flex flex-col gap-4 p-5">
          <h2 className="font-display text-lg font-semibold text-fog-50">Where</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="City" hint="Leave empty for an online group.">{(a) => <Input {...a} value={form.city} maxLength={80} onChange={(e) => set("city", e.target.value)} placeholder="Brooklyn" />}</Field>
            <Field label="State">
              {(a) => (
                <Select {...a} value={form.state} onChange={(e) => set("state", e.target.value)}>
                  <option value="">Online or anywhere</option>
                  {US_STATES.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
        </section>

        <section className="card flex flex-col gap-4 p-5">
          <h2 className="font-display text-lg font-semibold text-fog-50">Who can join</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Choice selected={form.visibility === "public"} onClick={() => set("visibility", "public")} icon={<Globe2 className="size-5" />} title="Public" text="Anyone can find it and read discussions." />
            <Choice selected={form.visibility === "private"} onClick={() => set("visibility", "private")} icon={<Lock className="size-5" />} title="Private" text="Listed, but only members see what's inside." />
            <Choice selected={form.joinPolicy === "open"} onClick={() => set("joinPolicy", "open")} icon={<Users className="size-5" />} title="Open" text="People join with one tap." />
            <Choice selected={form.joinPolicy === "request"} onClick={() => set("joinPolicy", "request")} icon={<UserCheck className="size-5" />} title="Ask to join" text="You or your admins approve each request." />
          </div>
        </section>

        <section className="card flex flex-col gap-3 p-5">
          <h2 className="font-display text-lg font-semibold text-fog-50">Topics</h2>
          <p className="text-sm text-fog-400">Pick up to eight. They help the right people find you.</p>
          <InterestPicker value={form.interests} onChange={(next) => set("interests", next)} max={8} />
        </section>
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-24 lg:self-start">
        <p className="eyebrow">Preview</p>
        <div className="pointer-events-none">
          <GroupCard group={preview} />
        </div>
        <FormError message={error} />
        <Button type="submit" size="lg" loading={pending} disabled={!valid}>
          {submitLabel}
        </Button>
        {!valid && <p className="text-xs text-fog-500">Give it a name of at least three letters.</p>}
      </aside>
    </form>
  );
}
