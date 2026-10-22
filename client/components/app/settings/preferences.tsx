"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { ShieldBan } from "lucide-react";
import { useState, type ReactNode } from "react";
import type { MeDto } from "@allora-global/shared/contracts";
import type { NotificationSettings, PrivacySettings } from "@allora-global/shared/social";
import { api, errorMessage } from "@/lib/api";
import { keys } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { PlaceForm } from "@/components/app/place-form";

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-start justify-between gap-4 py-3">
      <span>
        <span className="block text-sm font-medium text-fog-100">{label}</span>
        {hint && <span className="block text-xs text-fog-400">{hint}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={clsx("relative h-6 w-11 shrink-0 rounded-full transition-colors", checked ? "bg-signal-400" : "bg-ink-600")}
      >
        <span className={clsx("absolute top-0.5 size-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-5" : "translate-x-0.5")} />
      </button>
    </label>
  );
}

function Choice<T extends string>({ label, hint, value, options, onChange }: { label: string; hint?: string; value: T; options: Array<{ value: T; label: string }>; onChange: (value: T) => void }) {
  return (
    <div className="py-3">
      <p className="text-sm font-medium text-fog-100">{label}</p>
      {hint && <p className="text-xs text-fog-400">{hint}</p>}
      <div className="mt-2 flex flex-wrap gap-1.5">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            onClick={() => onChange(option.value)}
            className={clsx("rounded-full border px-3 py-1.5 text-xs", value === option.value ? "border-signal-400 bg-signal-400/15 text-signal-200" : "border-ink-600 text-fog-300 hover:text-fog-100")}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function usePrivacy() {
  const queryClient = useQueryClient();
  const toast = useToast();
  return useMutation({
    mutationFn: (patch: Partial<PrivacySettings>) => api("/api/me/privacy", { method: "PUT", body: patch }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.me });
      toast.push({ tone: "success", title: "Saved" });
    },
  });
}

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="card p-5">
      <h2 className="font-display text-lg font-semibold text-fog-50">{title}</h2>
      {description && <p className="mt-1 text-sm text-fog-400">{description}</p>}
      <div className="mt-2 divide-y divide-ink-700/70">{children}</div>
    </section>
  );
}

export function LocationSettings({ me }: { me: MeDto }) {
  const privacy = me.profile!.privacy;
  const save = usePrivacy();
  return (
    <div className="flex flex-col gap-6">
      <section className="card flex flex-col gap-4 p-5">
        <h2 className="font-display text-lg font-semibold text-fog-50">Your location</h2>
        <p className="text-sm text-fog-400">Taken from this device, never typed into a fake zone. It powers People on Earth and nearby suggestions.</p>
        <PlaceForm place={me.profile!.place} />
      </section>
      <Section title="Who sees where you are" description="Coordinates are rounded before anyone else sees them.">
        <Choice
          label="Precision"
          value={privacy.location}
          onChange={(location) => save.mutate({ location })}
          options={[
            { value: "exact", label: "Exact" },
            { value: "city", label: "City" },
            { value: "state", label: "State" },
            { value: "hidden", label: "Hidden" },
          ]}
        />
        <Toggle label="Show me on People on Earth" hint="Other members see your portrait on the globe at your chosen precision." checked={privacy.showOnEarth} onChange={(showOnEarth) => save.mutate({ showOnEarth })} />
      </Section>
    </div>
  );
}

interface BlockRow {
  userId: string;
  handle: string;
  displayName: string;
  createdAt: string;
}

export function PrivacySettingsPanel({ me }: { me: MeDto }) {
  const privacy = me.profile!.privacy;
  const save = usePrivacy();
  const queryClient = useQueryClient();
  const toast = useToast();
  const blocks = useQuery({ queryKey: ["blocks"], queryFn: () => api<BlockRow[]>("/api/me/blocks") });
  const [handle, setHandle] = useState("");
  const block = useMutation({
    mutationFn: () => api("/api/me/blocks", { method: "POST", body: { handle: handle.trim().replace(/^@/, "") } }),
    onSuccess: async () => {
      setHandle("");
      await queryClient.invalidateQueries({ queryKey: ["blocks"] });
      toast.push({ tone: "success", title: "Blocked", description: "Blocks work both ways: no messages, offers or matches." });
    },
  });
  const unblock = useMutation({
    mutationFn: (userId: string) => api(`/api/me/blocks/${userId}`, { method: "DELETE" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["blocks"] }),
  });
  const audiences = [
    { value: "everyone" as const, label: "Everyone" },
    { value: "members" as const, label: "Members" },
    { value: "following" as const, label: "People I follow" },
    { value: "nobody" as const, label: "Nobody" },
  ];
  return (
    <div className="flex flex-col gap-6">
      <Section title="Profile and contact">
        <Choice
          label="Who can see my profile"
          value={privacy.profile}
          onChange={(profile) => save.mutate({ profile })}
          options={[
            { value: "everyone", label: "Everyone, including visitors" },
            { value: "members", label: "Signed-in members" },
          ]}
        />
        <Choice label="Who can message me" value={privacy.messages} onChange={(messages) => save.mutate({ messages })} options={audiences} />
        <Choice label="Who can send me offers" value={privacy.offers} onChange={(offers) => save.mutate({ offers })} options={audiences} />
      </Section>
      <Section title="What others see">
        <Toggle label="Show my calls on meetups" hint="Your Foresight total is always public; this shows individual calls." checked={privacy.showCalls} onChange={(showCalls) => save.mutate({ showCalls })} />
        <Toggle label="Show when I was last active" checked={privacy.showActivity} onChange={(showActivity) => save.mutate({ showActivity })} />
        <Toggle label="Show my verified phone on my profile" checked={privacy.showPhone} onChange={(showPhone) => save.mutate({ showPhone })} />
        <Toggle label="Appear in people search and suggestions" checked={privacy.searchable} onChange={(searchable) => save.mutate({ searchable })} />
      </Section>
      <section className="card p-5">
        <h2 className="font-display text-lg font-semibold text-fog-50">Blocked people</h2>
        <p className="mt-1 text-sm text-fog-400">Blocking works in both directions and also keeps you out of the same AI matches.</p>
        <div className="mt-4 flex items-end gap-2">
          <Field label="Handle" className="flex-1" error={block.error ? errorMessage(block.error) : null}>
            {(a) => <Input {...a} value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="@handle" />}
          </Field>
          <Button variant="danger" onClick={() => block.mutate()} loading={block.isPending} disabled={handle.trim().length < 3} icon={<ShieldBan className="size-4" />}>
            Block
          </Button>
        </div>
        <ul className="mt-3 divide-y divide-ink-700/70">
          {blocks.data?.length === 0 && <li className="py-3 text-sm text-fog-500">Nobody blocked.</li>}
          {blocks.data?.map((row) => (
            <li key={row.userId} className="flex items-center justify-between py-2 text-sm">
              <span className="text-fog-200">
                @{row.handle} <span className="text-fog-500">· {row.displayName}</span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => unblock.mutate(row.userId)}>
                Unblock
              </Button>
            </li>
          ))}
        </ul>
      </section>
      <FormError message={save.error ? errorMessage(save.error) : null} />
    </div>
  );
}

export function NotificationSettingsPanel({ me }: { me: MeDto }) {
  const queryClient = useQueryClient();
  const toast = useToast();
  const notify = me.profile!.notify;
  const save = useMutation({
    mutationFn: (patch: Partial<NotificationSettings>) => api("/api/me/notifications", { method: "PUT", body: patch }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: keys.me });
      toast.push({ tone: "success", title: "Saved" });
    },
  });
  const rows: Array<{ key: keyof Omit<NotificationSettings, "digest">; label: string; hint: string }> = [
    { key: "follows", label: "New followers", hint: "When someone follows you." },
    { key: "rsvps", label: "Meetups", hint: "RSVPs to your meetups, and when plans you joined happen or don't." },
    { key: "calls", label: "Calls settled", hint: "Your Foresight result when a plan you called settles." },
    { key: "offers", label: "Offers", hint: "Offers sent to you, replies and answers." },
    { key: "groups", label: "Groups and discussions", hint: "Join requests, announcements and replies." },
    { key: "badges", label: "Badges and levels", hint: "When you earn a badge or reach a level." },
    { key: "messages", label: "Messages", hint: "Unread conversations." },
  ];
  return (
    <div className="flex flex-col gap-6">
      <Section title="Notify me about">
        {rows.map((row) => (
          <Toggle key={row.key} label={row.label} hint={row.hint} checked={notify[row.key]} onChange={(value) => save.mutate({ [row.key]: value })} />
        ))}
      </Section>
      <Section title="Email digest">
        <Choice
          label="Summary of what happened"
          value={notify.digest}
          onChange={(digest) => save.mutate({ digest })}
          options={[
            { value: "off", label: "Off" },
            { value: "daily", label: "Daily" },
            { value: "weekly", label: "Weekly" },
          ]}
        />
      </Section>
    </div>
  );
}
