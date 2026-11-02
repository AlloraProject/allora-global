"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CalendarClock, HelpCircle, Megaphone, MessageSquare } from "lucide-react";
import { relative } from "@/lib/format";
import { useDiscussion } from "@/lib/social";
import { ErrorState, SkeletonList } from "@/components/ui/feedback";
import { Avatar } from "@/components/social/avatar";
import { Thread } from "@/components/social/thread";

const KIND = {
  discussion: { label: "Discussion", icon: MessageSquare, tone: "text-sky-300" },
  question: { label: "Question", icon: HelpCircle, tone: "text-ember-300" },
  announcement: { label: "Announcement", icon: Megaphone, tone: "text-pulse-300" },
} as const;

export default function DiscussionPage() {
  const { id } = useParams<{ id: string }>();
  const thread = useDiscussion(id);
  if (thread.isLoading) return <SkeletonList rows={4} />;
  if (thread.error || !thread.data) return <ErrorState error={thread.error} title="Discussion not found" onRetry={() => thread.refetch()} />;
  const d = thread.data.discussion;
  const meta = KIND[d.kind];
  const back = d.meetupId ? { href: `/app/meetups/${d.meetupId}`, label: "Back to the meetup" } : d.group ? { href: `/app/groups/${d.group.slug}`, label: d.group.name } : { href: "/app/groups", label: "Groups" };
  return (
    <div className="mx-auto max-w-3xl">
      <Link href={back.href} className="mb-5 inline-flex items-center gap-1.5 text-sm text-fog-400 hover:text-fog-100">
        <ArrowLeft className="size-4" /> {back.label}
      </Link>
      <article className="card p-6">
        <p className={`flex items-center gap-1.5 text-xs font-semibold ${meta.tone}`}>
          <meta.icon className="size-4" /> {meta.label}
          {d.group && (
            <>
              <span className="text-fog-600">·</span>
              <Link href={`/app/groups/${d.group.slug}`} className="text-fog-300 hover:text-fog-50">
                {d.group.name}
              </Link>
            </>
          )}
          {d.meetupId && (
            <Link href={`/app/meetups/${d.meetupId}`} className="ml-2 flex items-center gap-1 text-fog-300 hover:text-fog-50">
              <CalendarClock className="size-3.5" /> Meetup chat
            </Link>
          )}
        </p>
        <h1 className="mt-3 font-display text-2xl font-bold leading-tight text-fog-50 md:text-3xl">{d.title}</h1>
        <Link href={`/app/u/${d.author.handle}`} className="mt-4 flex items-center gap-3">
          <Avatar src={d.author.portrait} name={d.author.name} size="md" level={d.author.level} />
          <span>
            <span className="block text-sm font-semibold text-fog-50">{d.author.name}</span>
            <span className="block text-xs text-fog-500">{relative(d.createdAt)}</span>
          </span>
        </Link>
        <p className="mt-5 whitespace-pre-line leading-relaxed text-fog-100">{d.body}</p>
      </article>
      <section className="card mt-6 p-6">
        <h2 className="mb-5 font-display text-lg font-semibold text-fog-50">
          {d.replyCount} {d.replyCount === 1 ? "reply" : "replies"}
        </h2>
        <Thread discussionId={d.id} placeholder={d.kind === "question" ? "Answer the question" : "Write a reply"} />
      </section>
    </div>
  );
}
