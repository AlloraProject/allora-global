"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { GUILD_MODES, MODE_LABELS, type GuildMode } from "@allora-global/shared/domain";
import type { OfferDto } from "@allora-global/shared/contracts";
import { api, errorMessage } from "@/lib/api";
import { useMe } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, FormError, Input, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { Segmented } from "./layout";
import { InterestChip } from "./interests";
import { INTERESTS } from "@allora-global/shared/social";

/** Post to the public board, or send directly to one person when `toHandle` is set. */
export function OfferDialog({ open, onClose, toHandle, toName }: { open: boolean; onClose: () => void; toHandle?: string; toName?: string }) {
  const me = useMe();
  const toast = useToast();
  const queryClient = useQueryClient();
  const place = me.data?.profile?.place?.label ?? "";
  const [form, setForm] = useState({ kind: "offer" as "offer" | "request", title: "", body: "", mode: "social" as GuildMode, whenText: "", price: "", interests: [] as string[] });
  const save = useMutation({
    mutationFn: () => {
      const [city, state] = place.split(",").map((part) => part.trim());
      return api<OfferDto>("/api/offers", {
        method: "POST",
        body: { ...form, placeLabel: place, city: city || null, state: state || null, toHandle: toHandle ?? null },
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["offers"] });
      toast.push({ tone: "success", title: toHandle ? `Sent to ${toName ?? toHandle}` : "Posted to the board", description: toHandle ? "They'll get a notification and can accept it." : "People nearby can answer it in chat." });
      setForm({ ...form, title: "", body: "", whenText: "", price: "", interests: [] });
      onClose();
    },
  });
  const suggestions = INTERESTS.filter((interest) => interest.mode === form.mode).slice(0, 10);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={toHandle ? `Make ${toName ?? "them"} an offer` : "Post an offer or request"}
      description={toHandle ? "Offer to teach, help or join them, or ask for something. They can accept or decline." : "Say what you can give or what you're looking for. Answers arrive as messages."}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => save.mutate()} loading={save.isPending} disabled={form.title.trim().length < 3}>
            {toHandle ? "Send" : "Post"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Segmented
          label="Type"
          value={form.kind}
          onChange={(kind) => setForm({ ...form, kind })}
          items={[
            { value: "offer", label: "I'm offering" },
            { value: "request", label: "I'm looking for" },
          ]}
        />
        <Field label="Title">{(a) => <Input {...a} value={form.title} maxLength={100} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={form.kind === "offer" ? "Beginner guitar lessons" : "Doubles partner for Sunday"} />}</Field>
        <Field label="Details (optional)">{(a) => <Textarea {...a} rows={3} maxLength={2000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} />}</Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="When">{(a) => <Input {...a} value={form.whenText} maxLength={80} onChange={(e) => setForm({ ...form, whenText: e.target.value })} placeholder="Weekends, evenings…" />}</Field>
          <Field label="Price (optional)">{(a) => <Input {...a} value={form.price} maxLength={40} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="Free, $20/hr, 10 ALLO" />}</Field>
        </div>
        <div>
          <p className="mb-2 text-xs font-medium text-fog-200">Kind of thing</p>
          <div className="flex flex-wrap gap-1.5">
            {GUILD_MODES.map((mode) => (
              <button key={mode} type="button" onClick={() => setForm({ ...form, mode, interests: [] })} className={`rounded-full border px-3 py-1 text-xs ${form.mode === mode ? "border-ember-400 bg-ember-400/15 text-ember-200" : "border-ink-600 text-fog-300"}`}>
                {MODE_LABELS[mode]}
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {suggestions.map((interest) => (
              <InterestChip
                key={interest.slug}
                slug={interest.slug}
                active={form.interests.includes(interest.slug)}
                onClick={() => setForm({ ...form, interests: form.interests.includes(interest.slug) ? form.interests.filter((s) => s !== interest.slug) : [...form.interests, interest.slug].slice(0, 6) })}
              />
            ))}
          </div>
        </div>
        {place && <p className="text-xs text-fog-500">Shown near {place}.</p>}
        <FormError message={save.error ? errorMessage(save.error) : null} />
      </div>
    </Dialog>
  );
}
