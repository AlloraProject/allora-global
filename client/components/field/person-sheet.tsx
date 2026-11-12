"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation } from "@tanstack/react-query";
import { MessageCircle, UserRound, X } from "lucide-react";
import { api, errorMessage } from "@/lib/api";
import { Portrait } from "@/components/field/avatar";
import { Button, ButtonLink } from "@/components/ui/button";
import { Field, FormError, Input } from "@/components/ui/form";
import type { EarthPerson } from "@/components/three/EarthScene";

export function PersonSheet({
  people,
  person,
  onPick,
  onClose,
}: {
  people: EarthPerson[];
  person: EarthPerson | null;
  onPick: (person: EarthPerson | null) => void;
  onClose: () => void;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [when, setWhen] = useState("");
  const [note, setNote] = useState("");

  const chat = useMutation({
    mutationFn: (handle: string) => api<{ id: string }>("/api/messages/conversations", { method: "POST", body: { handle } }),
    onSuccess: (conversation) => router.push(`/app/messages?c=${conversation.id}`),
  });
  const event = useMutation({
    mutationFn: (handle: string) =>
      api<{ id: string }>("/api/messages/events", { method: "POST", body: { handle, title: title.trim(), when: when.trim(), note: note.trim() } }),
    onSuccess: (conversation) => router.push(`/app/messages?c=${conversation.id}`),
  });

  return (
    <div className="absolute inset-x-3 bottom-3 z-20 max-h-[70%] overflow-auto rounded-[14px] border border-ink-700 bg-ink-950/95 p-3 shadow-[0_16px_40px_rgb(0,0,0,0.45)]">
      <div className="mb-2 flex items-start justify-between gap-2">
        <p className="text-[11px] uppercase tracking-[0.14em] text-fog-400">{person ? "Status" : `${people.length} people here`}</p>
        <button type="button" className="text-fog-400 hover:text-fog-50" onClick={onClose} aria-label="Close">
          <X className="size-4" />
        </button>
      </div>
      {!person && (
        <ul className="flex flex-col gap-1">
          {people.map((item) => (
            <li key={item.id}>
              <button type="button" className="flex w-full items-center gap-2 rounded-[10px] px-1 py-1 text-left hover:bg-ink-800" onClick={() => onPick(item)}>
                <Portrait src={item.portrait} name={item.name} />
                <span className="min-w-0">
                  <span className="block truncate text-sm text-fog-50">{item.name}</span>
                  <span className="block truncate text-xs text-fog-400">
                    {item.city}, {item.state}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {person && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <Portrait src={person.portrait} name={person.name} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-fog-50">{person.self ? `${person.name} (you)` : person.name}</p>
              <p className="truncate text-xs text-fog-400">
                {person.city}, {person.state}
                {person.handle ? ` · @${person.handle}` : ""}
              </p>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-fog-200">
            {person.opening ? "Hosting a seat here. " : ""}
            {person.moving ? "Moving through this region. " : ""}
            {person.atDestination ? "This is where their route ends. " : ""}
            {person.bio || "No bio yet."}
          </p>
          <p className="text-[11px] text-fog-400">
            {person.skill}
            {person.badges.length > 0 ? ` · ${person.badges.join(", ")}` : ""}
          </p>
          {person.handle && (
            <ButtonLink href={`/app/u/${person.handle}`} size="sm" variant={person.messageable ? "ghost" : "secondary"} icon={<UserRound className="size-4" />}>
              {person.self ? "Your profile" : "View profile"}
            </ButtonLink>
          )}
          {person.self && <ButtonLink href="/app/settings?tab=location" size="sm" variant="secondary">Update your location</ButtonLink>}
          {person.messageable && (
            <>
              <Button size="sm" variant="secondary" icon={<MessageCircle className="size-4" />} loading={chat.isPending} onClick={() => chat.mutate(person.handle)}>
                Message
              </Button>
              <div className="grid gap-2">
                <Field label="Event">
                  {(attrs) => <Input {...attrs} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Saturday courts" />}
                </Field>
                <Field label="When">
                  {(attrs) => <Input {...attrs} value={when} onChange={(event) => setWhen(event.target.value)} placeholder="Saturday 9:00" />}
                </Field>
                <Field label="Note">
                  {(attrs) => <Input {...attrs} value={note} onChange={(event) => setNote(event.target.value)} placeholder="Two seats left" />}
                </Field>
                <Button size="sm" loading={event.isPending} disabled={title.trim().length < 3 || when.trim().length < 2} onClick={() => event.mutate(person.handle)}>
                  Send event invite
                </Button>
              </div>
            </>
          )}
          {!person.self && !person.messageable && (
            <p className="text-[11px] text-fog-500">
              {person.id.startsWith("field-") ? "Showcase member: their profile, groups and plans are open to browse, but they don't take messages." : "They aren't taking messages right now."}
            </p>
          )}
          <FormError message={chat.error ? errorMessage(chat.error) : event.error ? errorMessage(event.error) : null} />
          {people.length > 1 && (
            <button type="button" className="text-left text-xs text-fog-400 hover:text-fog-50" onClick={() => onPick(null)}>
              Back to all {people.length}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
