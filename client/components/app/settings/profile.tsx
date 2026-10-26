"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { MeDto } from "@allora-global/shared/contracts";
import { imageSrc } from "@allora-global/shared/social";
import { api, errorMessage } from "@/lib/api";
import { keys } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { Avatar } from "@/components/social/avatar";
import { ImagePicker } from "@/components/social/image-picker";
import { InterestPicker } from "@/components/social/interests";
import { portraitUrl } from "@allora-global/shared/field";

const LINKS = [
  { key: "website", label: "Website", placeholder: "https://…" },
  { key: "x", label: "X", placeholder: "https://x.com/…" },
  { key: "instagram", label: "Instagram", placeholder: "https://instagram.com/…" },
  { key: "github", label: "GitHub", placeholder: "https://github.com/…" },
  { key: "linkedin", label: "LinkedIn", placeholder: "https://linkedin.com/in/…" },
] as const;

export function ProfileSettings({ me }: { me: MeDto }) {
  const profile = me.profile!;
  const toast = useToast();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    displayName: profile.displayName,
    handle: profile.handle,
    headline: profile.headline,
    bio: profile.bio,
    pronouns: profile.pronouns,
    languages: profile.languages.join(", "),
    links: { ...profile.links } as Record<string, string>,
    avatarKey: profile.avatarKey,
    bannerKey: profile.bannerKey,
    interests: profile.interests,
  });
  const save = useMutation({
    mutationFn: () =>
      api("/api/me/identity", {
        method: "PUT",
        body: {
          ...form,
          languages: form.languages
            .split(",")
            .map((language) => language.trim())
            .filter((language) => language.length >= 2)
            .slice(0, 8),
          ageConfirmed: true,
        },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.me });
      await queryClient.invalidateQueries({ queryKey: ["person", form.handle] });
      toast.push({ tone: "success", title: "Profile saved" });
    },
  });
  const banner = imageSrc(form.bannerKey);
  const avatar = form.avatarKey ? (imageSrc(form.avatarKey) ?? portraitUrl(form.avatarKey)) : profile.portrait;
  return (
    <div className="flex flex-col gap-6">
      <div className="card overflow-hidden">
        <div className="relative h-36 bg-gradient-to-br from-ink-700 via-ink-800 to-ink-900">{banner && <img src={banner} alt="" className="size-full object-cover" />}</div>
        <div className="flex items-end gap-4 px-5 pb-5">
          <div className="-mt-10">
            <Avatar src={avatar} name={form.displayName} size="xl" ring />
          </div>
          <div className="min-w-0 pb-1">
            <p className="truncate font-display text-xl font-semibold text-fog-50">{form.displayName}</p>
            <p className="truncate text-sm text-fog-400">
              @{form.handle} {form.pronouns && `· ${form.pronouns}`}
            </p>
          </div>
        </div>
      </div>
      <section className="card flex flex-col gap-4 p-5">
        <h2 className="font-display text-lg font-semibold text-fog-50">Basics</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Field label="Name">{(a) => <Input {...a} value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} />}</Field>
          <Field label="Handle">{(a) => <Input {...a} value={form.handle} onChange={(e) => setForm({ ...form, handle: e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "") })} />}</Field>
          <Field label="Pronouns">{(a) => <Input {...a} value={form.pronouns} maxLength={30} onChange={(e) => setForm({ ...form, pronouns: e.target.value })} placeholder="she/her" />}</Field>
        </div>
        <Field label="One-line intro">{(a) => <Input {...a} value={form.headline} maxLength={100} onChange={(e) => setForm({ ...form, headline: e.target.value })} />}</Field>
        <Field label="About you" hint={`${form.bio.length}/600`}>
          {(a) => <Textarea {...a} rows={4} maxLength={600} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} placeholder="What you like doing, what you can offer, what you're looking for." />}
        </Field>
        <Field label="Languages" hint="Comma-separated, for example English, Spanish">
          {(a) => <Input {...a} value={form.languages} onChange={(e) => setForm({ ...form, languages: e.target.value })} />}
        </Field>
      </section>
      <section className="card flex flex-col gap-5 p-5">
        <h2 className="font-display text-lg font-semibold text-fog-50">Photo and banner</h2>
        <ImagePicker kind="avatar" label="Profile photo" value={form.avatarKey} onChange={(avatarKey) => setForm({ ...form, avatarKey })} />
        <ImagePicker kind="banner" label="Banner" value={form.bannerKey} onChange={(bannerKey) => setForm({ ...form, bannerKey })} />
      </section>
      <section className="card flex flex-col gap-4 p-5">
        <h2 className="font-display text-lg font-semibold text-fog-50">Interests</h2>
        <InterestPicker value={form.interests} onChange={(interests) => setForm({ ...form, interests })} max={20} />
      </section>
      <section className="card flex flex-col gap-4 p-5">
        <h2 className="font-display text-lg font-semibold text-fog-50">Links</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {LINKS.map((link) => (
            <Field key={link.key} label={link.label}>
              {(a) => <Input {...a} value={form.links[link.key] ?? ""} placeholder={link.placeholder} onChange={(e) => setForm({ ...form, links: { ...form.links, [link.key]: e.target.value } })} />}
            </Field>
          ))}
        </div>
      </section>
      <div className="sticky bottom-24 z-10 flex items-center justify-between gap-3 rounded-[18px] border border-ink-600 bg-ink-900/90 p-3 backdrop-blur lg:bottom-4">
        <FormError message={save.error ? errorMessage(save.error) : null} />
        <Button size="lg" className="ml-auto" onClick={() => save.mutate()} loading={save.isPending}>
          Save profile
        </Button>
      </div>
    </div>
  );
}
