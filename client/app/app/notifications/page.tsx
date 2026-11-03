"use client";

import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Award, CalendarCheck, Handshake, MessageSquare, Sparkles, Target, TrendingUp, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import type { NotificationDto } from "@allora-global/shared/contracts";
import { api } from "@/lib/api";
import { relative } from "@/lib/format";
import { socialKeys, useNotifications } from "@/lib/social";
import { Button } from "@/components/ui/button";
import { SkeletonList } from "@/components/ui/feedback";
import { Avatar } from "@/components/social/avatar";
import { EmptyArt, Segmented } from "@/components/social/layout";

type Filter = "all" | "unread" | "plans" | "people" | "progress";

const KIND_ICON: Record<string, typeof Sparkles> = {
  follow: UserPlus,
  offer: Handshake,
  offer_answer: Handshake,
  offer_reply: Handshake,
  rsvp: CalendarCheck,
  meetup: CalendarCheck,
  call: Target,
  group: Users,
  discussion: MessageSquare,
  badge: Award,
  level: TrendingUp,
};

const FILTERS: Record<Exclude<Filter, "all" | "unread">, string[]> = {
  plans: ["rsvp", "meetup", "call", "group", "discussion"],
  people: ["follow", "offer", "offer_answer", "offer_reply"],
  progress: ["badge", "level"],
};

function dayLabel(iso: string): string {
  const date = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

export default function NotificationsPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const list = useNotifications();
  const [filter, setFilter] = useState<Filter>("all");
  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: socialKeys.unread });
    await queryClient.invalidateQueries({ queryKey: socialKeys.notifications });
  };
  const markAll = useMutation({ mutationFn: () => api("/api/notifications/read", { method: "POST", body: {} }), onSuccess: refresh });
  const open = (item: NotificationDto) => {
    if (!item.readAt) void api("/api/notifications/read", { method: "POST", body: { ids: [item.id] } }).then(refresh);
    if (item.href) router.push(item.href);
  };
  const items = (list.data?.items ?? []).filter((item) => (filter === "all" ? true : filter === "unread" ? !item.readAt : FILTERS[filter].includes(item.kind)));
  const unread = (list.data?.items ?? []).filter((item) => !item.readAt).length;
  const days = new Map<string, NotificationDto[]>();
  for (const item of items) {
    const label = dayLabel(item.createdAt);
    days.set(label, [...(days.get(label) ?? []), item]);
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-3xl font-bold text-fog-50">Notifications</h1>
          <p className="mt-1 text-fog-400">{unread > 0 ? `${unread} new` : "You're all caught up."} Choose what you hear about in Settings.</p>
        </div>
        {unread > 0 && (
          <Button variant="secondary" loading={markAll.isPending} onClick={() => markAll.mutate()}>
            Mark all read
          </Button>
        )}
      </div>
      <div className="mb-6">
        <Segmented
          label="Filter"
          value={filter}
          onChange={setFilter}
          items={[
            { value: "all", label: "All" },
            { value: "unread", label: "Unread" },
            { value: "plans", label: "Plans" },
            { value: "people", label: "People" },
            { value: "progress", label: "Progress" },
          ]}
        />
      </div>
      {list.isLoading && <SkeletonList rows={5} />}
      {!list.isLoading && items.length === 0 && <EmptyArt art="shield" title="Nothing here" description="When people follow you, join your plans or answer your offers, you'll see it here." />}
      <div className="flex flex-col gap-8">
        {[...days.entries()].map(([label, group]) => (
          <section key={label}>
            <p className="eyebrow mb-2">{label}</p>
            <div className="card divide-y divide-ink-700/70">
              {group.map((item) => {
                const Icon = KIND_ICON[item.kind] ?? Sparkles;
                return (
                  <button key={item.id} type="button" onClick={() => open(item)} className={clsx("flex w-full items-start gap-3 p-4 text-left transition-colors hover:bg-ink-800/70", !item.readAt && "bg-ink-800/40")}>
                    <span className="relative">
                      {item.actor ? (
                        <Avatar src={item.actor.portrait} name={item.actor.name} size="md" />
                      ) : (
                        <span className="grid size-10 place-items-center rounded-full bg-ink-750 text-ember-300">
                          <Icon className="size-4" />
                        </span>
                      )}
                      {item.actor && (
                        <span className="absolute -bottom-1 -right-1 grid size-5 place-items-center rounded-full border-2 border-ink-850 bg-ink-700 text-fog-100">
                          <Icon className="size-2.5" />
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-fog-50">{item.title}</span>
                      {item.body && <span className="mt-0.5 line-clamp-2 block text-sm text-fog-400">{item.body}</span>}
                      <span className="mt-1 block text-xs text-fog-500">{relative(item.createdAt)}</span>
                    </span>
                    {!item.readAt && <span className="mt-2 size-2.5 shrink-0 rounded-full bg-ember-400" aria-label="Unread" />}
                  </button>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
