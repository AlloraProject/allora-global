"use client";

import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { CalendarPlus, Check, Clock, Crown, Globe2, HelpCircle, Lock, LogOut, MapPin, Megaphone, MessageSquare, Pin, Share2, Shield, UserMinus, UserPlus, Users } from "lucide-react";
import { Suspense, useState } from "react";
import type { DiscussionDto, DiscussionKind, GroupDetailDto, GroupMemberDto } from "@allora-global/shared/contracts";
import { api, errorMessage } from "@/lib/api";
import { relative } from "@/lib/format";
import { useMe } from "@/lib/queries";
import { socialKeys, useGroup, useGroupMembers, useGroupTopics, useMeetups } from "@/lib/social";
import { Button, ButtonLink } from "@/components/ui/button";
import { ErrorState, SkeletonList } from "@/components/ui/feedback";
import { Field, FormError, Input, Textarea } from "@/components/ui/form";
import { useToast } from "@/components/ui/toast";
import { Avatar, AvatarStack } from "@/components/social/avatar";
import { MeetupCard, ModeTag, ShowcaseTag } from "@/components/social/cards";
import { FollowButton } from "@/components/social/follow-button";
import { GroupForm, toGroupInput, type GroupFormValues } from "@/components/social/group-form";
import { InterestChip } from "@/components/social/interests";
import { EmptyArt, SectionTitle, Segmented } from "@/components/social/layout";

type Tab = "discussions" | "meetups" | "members" | "about" | "settings";

const KIND_META: Record<DiscussionKind, { label: string; icon: typeof MessageSquare; tone: string }> = {
  discussion: { label: "Discussion", icon: MessageSquare, tone: "text-sky-300" },
  question: { label: "Question", icon: HelpCircle, tone: "text-ember-300" },
  announcement: { label: "Announcement", icon: Megaphone, tone: "text-pulse-300" },
};

function TopicRow({ topic }: { topic: DiscussionDto }) {
  const meta = KIND_META[topic.kind];
  return (
    <Link href={`/app/discussions/${topic.id}`} className="card card-hover flex gap-4 p-4">
      <Avatar src={topic.author.portrait} name={topic.author.name} size="md" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-xs">
          <span className={clsx("flex items-center gap-1 font-semibold", meta.tone)}>
            <meta.icon className="size-3.5" /> {meta.label}
          </span>
          {topic.pinned && (
            <span className="flex items-center gap-1 text-fog-400">
              <Pin className="size-3" /> Pinned
            </span>
          )}
          {topic.meetupId && <span className="text-fog-500">Meetup chat</span>}
        </p>
        <p className="mt-1 font-semibold text-fog-50">{topic.title}</p>
        <p className="mt-0.5 line-clamp-2 text-sm text-fog-300">{topic.body}</p>
        <p className="mt-2 text-xs text-fog-500">
          {topic.author.name} · {relative(topic.createdAt)}
        </p>
      </div>
      <div className="flex shrink-0 flex-col items-end justify-between text-xs text-fog-400">
        <span className="flex items-center gap-1">
          <MessageSquare className="size-3.5" /> {topic.replyCount}
        </span>
        <span>{relative(topic.lastActivityAt)}</span>
      </div>
    </Link>
  );
}

function Composer({ group, onDone }: { group: GroupDetailDto; onDone: () => void }) {
  const queryClient = useQueryClient();
  const isAdmin = group.myRole === "owner" || group.myRole === "admin";
  const [form, setForm] = useState({ kind: "discussion" as DiscussionKind, title: "", body: "" });
  const create = useMutation({
    mutationFn: () => api<DiscussionDto>(`/api/groups/${group.slug}/discussions`, { method: "POST", body: form }),
    onSuccess: async () => {
      setForm({ kind: "discussion", title: "", body: "" });
      await queryClient.invalidateQueries({ queryKey: socialKeys.groupTopics(group.slug) });
      onDone();
    },
  });
  const kinds: DiscussionKind[] = isAdmin ? ["discussion", "question", "announcement"] : ["discussion", "question"];
  return (
    <form
      className="card flex flex-col gap-4 p-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (form.title.trim().length >= 3 && form.body.trim()) create.mutate();
      }}
    >
      <Segmented label="Kind" value={form.kind} onChange={(kind) => setForm({ ...form, kind })} items={kinds.map((kind) => ({ value: kind, label: KIND_META[kind].label }))} />
      <Field label="Title">{(a) => <Input {...a} value={form.title} maxLength={140} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder={form.kind === "question" ? "Anyone know a court with lights?" : "What should we do next month?"} />}</Field>
      <Field label="Message">{(a) => <Textarea {...a} rows={4} maxLength={5000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} placeholder="Say more. Members get a notification." />}</Field>
      <FormError message={create.error ? errorMessage(create.error) : null} />
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onDone}>
          Cancel
        </Button>
        <Button type="submit" loading={create.isPending} disabled={form.title.trim().length < 3 || !form.body.trim()}>
          Post
        </Button>
      </div>
    </form>
  );
}

function MemberRow({ member, group, onAct, busy }: { member: GroupMemberDto; group: GroupDetailDto; onAct: (action: "approve" | "remove" | "promote" | "demote") => void; busy: boolean }) {
  const isOwner = group.myRole === "owner";
  const isAdmin = isOwner || group.myRole === "admin";
  const p = member.person;
  return (
    <div className="flex flex-wrap items-center gap-3 p-3">
      <Link href={`/app/u/${p.handle}`} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar src={p.portrait} name={p.name} size="md" level={p.level} />
        <span className="min-w-0">
          <span className="flex items-center gap-2 truncate font-medium text-fog-50">
            {p.name}
            {member.role === "owner" && <Crown className="size-3.5 text-ember-300" aria-label="Owner" />}
            {member.role === "admin" && <Shield className="size-3.5 text-sky-300" aria-label="Admin" />}
          </span>
          <span className="block truncate text-xs text-fog-400">{p.headline || `@${p.handle}`}</span>
        </span>
      </Link>
      <span className="hidden text-xs text-fog-500 sm:block">{member.status === "pending" ? `asked ${relative(member.joinedAt)}` : `joined ${relative(member.joinedAt)}`}</span>
      {member.status === "pending" ? (
        <span className="flex gap-2">
          <Button size="sm" variant="signal" icon={<Check className="size-4" />} loading={busy} onClick={() => onAct("approve")}>
            Approve
          </Button>
          <Button size="sm" variant="ghost" onClick={() => onAct("remove")} disabled={busy}>
            Decline
          </Button>
        </span>
      ) : (
        <span className="flex items-center gap-2">
          <FollowButton handle={p.handle} following={p.following} />
          {isAdmin && member.role !== "owner" && (
            <>
              {isOwner && (
                <Button size="sm" variant="ghost" onClick={() => onAct(member.role === "admin" ? "demote" : "promote")} disabled={busy}>
                  {member.role === "admin" ? "Make member" : "Make admin"}
                </Button>
              )}
              <Button size="sm" variant="ghost" icon={<UserMinus className="size-4" />} aria-label={`Remove ${p.name}`} onClick={() => { if (window.confirm(`Remove ${p.name} from ${group.name}?`)) onAct("remove"); }} disabled={busy} />
            </>
          )}
        </span>
      )}
    </div>
  );
}

function GroupPage() {
  const { slug } = useParams<{ slug: string }>();
  const params = useSearchParams();
  const me = useMe();
  const toast = useToast();
  const queryClient = useQueryClient();
  const group = useGroup(slug);
  const [tab, setTab] = useState<Tab>((params.get("tab") as Tab) || "discussions");
  const [composing, setComposing] = useState(false);
  const g = group.data;
  const visible = Boolean(g?.canSee);
  const isMember = g?.myStatus === "active";
  const isAdmin = isMember && (g?.myRole === "owner" || g?.myRole === "admin");
  const topics = useGroupTopics(slug, visible && tab === "discussions");
  const upcoming = useMeetups({ group: slug, when: "upcoming", limit: 12 }, { enabled: visible && (tab === "meetups" || tab === "discussions") });
  const past = useMeetups({ group: slug, when: "past", limit: 9 }, { enabled: visible && tab === "meetups" });
  const members = useGroupMembers(slug, "active", visible && tab === "members");
  const pending = useGroupMembers(slug, "pending", Boolean(isAdmin) && tab === "members");

  const setDetail = (detail: GroupDetailDto) => {
    queryClient.setQueryData(socialKeys.group(slug), detail);
    void queryClient.invalidateQueries({ queryKey: ["groups"] });
  };
  const join = useMutation({
    mutationFn: () => api<GroupDetailDto>(`/api/groups/${slug}/join`, { method: "POST" }),
    onSuccess: (detail) => {
      setDetail(detail);
      toast.push({ tone: "success", title: detail.myStatus === "active" ? `Welcome to ${detail.name}` : "Request sent", description: detail.myStatus === "active" ? "You'll hear about new meetups and announcements." : "An admin will review it soon." });
    },
    onError: (error) => toast.push({ tone: "error", title: "Could not join", description: errorMessage(error) }),
  });
  const leave = useMutation({
    mutationFn: () => api<GroupDetailDto>(`/api/groups/${slug}/leave`, { method: "POST" }),
    onSuccess: setDetail,
    onError: (error) => toast.push({ tone: "error", title: "Could not leave", description: errorMessage(error) }),
  });
  const act = useMutation({
    mutationFn: ({ userId, action }: { userId: string; action: "approve" | "remove" | "promote" | "demote" }) => api(`/api/groups/${slug}/members/${userId}`, { method: "POST", body: { action } }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["group", slug, "members"] }),
        queryClient.invalidateQueries({ queryKey: socialKeys.group(slug) }),
      ]);
    },
    onError: (error) => toast.push({ tone: "error", title: "Could not update member", description: errorMessage(error) }),
  });
  const save = useMutation({
    mutationFn: (values: GroupFormValues) => api<GroupDetailDto>(`/api/groups/${slug}`, { method: "PUT", body: toGroupInput(values) }),
    onSuccess: (detail) => {
      setDetail(detail);
      toast.push({ tone: "success", title: "Group updated" });
    },
  });

  if (group.isLoading) return <SkeletonList rows={4} />;
  if (group.error || !g) return <ErrorState error={group.error} title="Group not found" onRetry={() => group.refetch()} />;

  const share = async () => {
    const url = `${window.location.origin}/app/groups/${g.slug}`;
    try {
      if (navigator.share) await navigator.share({ title: g.name, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.push({ tone: "success", title: "Link copied" });
      }
    } catch {
      return;
    }
  };
  const tabs: Array<{ value: Tab; label: React.ReactNode }> = [
    { value: "discussions", label: "Discussions" },
    { value: "meetups", label: "Meetups" },
    {
      value: "members",
      label: (
        <span className="flex items-center gap-1.5">
          Members
          {isAdmin && g.pendingCount > 0 && <span className="rounded-full bg-ember-400 px-1.5 text-[10px] font-bold text-ink-950">{g.pendingCount}</span>}
        </span>
      ),
    },
    { value: "about", label: "About" },
    ...(isAdmin ? [{ value: "settings" as Tab, label: "Settings" }] : []),
  ];
  const [city, state] = [g.city, g.state];

  return (
    <div className="mx-auto max-w-6xl">
      <section className="card overflow-hidden">
        <div className="relative h-48 md:h-72">
          <img src={g.banner} alt="" className="size-full object-cover" />
          <div className="absolute inset-0 bg-gradient-to-t from-ink-900 via-ink-900/30 to-transparent" />
          <div className="absolute left-5 top-5 flex gap-2 md:left-8">
            <ModeTag mode={g.mode} />
            {g.isShowcase && <ShowcaseTag />}
          </div>
        </div>
        <div className="relative px-5 pb-6 md:px-8">
          <div className="-mt-14 flex flex-wrap items-end justify-between gap-4">
            <div className="flex items-end gap-4">
              <span className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-[24px] border-4 border-ink-900 bg-gradient-to-br from-sky-500 via-pulse-500 to-signal-500 font-display text-4xl font-bold text-white shadow-xl md:size-28">
                {g.avatar ? <img src={g.avatar} alt="" className="size-full object-cover" /> : g.name.slice(0, 1)}
              </span>
              <div className="pb-1">
                <h1 className="font-display text-2xl font-bold text-fog-50 md:text-4xl">{g.name}</h1>
                {g.tagline && <p className="mt-1 max-w-2xl text-fog-200">{g.tagline}</p>}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2 pb-1">
              {!me.data?.profile ? (
                <ButtonLink href={`/login?next=/app/groups/${g.slug}`} icon={<UserPlus className="size-4" />}>
                  Sign in to join
                </ButtonLink>
              ) : g.myStatus === "active" ? (
                <>
                  <ButtonLink href={`/app/meetups/new?group=${g.slug}`} icon={<CalendarPlus className="size-4" />}>
                    Host a meetup
                  </ButtonLink>
                  {g.myRole !== "owner" && (
                    <Button variant="ghost" icon={<LogOut className="size-4" />} loading={leave.isPending} onClick={() => { if (window.confirm(`Leave ${g.name}?`)) leave.mutate(); }}>
                      Leave
                    </Button>
                  )}
                </>
              ) : g.myStatus === "pending" ? (
                <Button variant="secondary" icon={<Clock className="size-4" />} loading={leave.isPending} onClick={() => leave.mutate()} title="Cancel your request">
                  Requested
                </Button>
              ) : (
                <Button icon={<UserPlus className="size-4" />} loading={join.isPending} onClick={() => join.mutate()}>
                  {g.joinPolicy === "open" ? "Join group" : "Ask to join"}
                </Button>
              )}
              <Button variant="secondary" icon={<Share2 className="size-4" />} onClick={share} aria-label="Share group" />
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-fog-400">
            <span className="flex items-center gap-1.5">
              {state ? <MapPin className="size-4" /> : <Globe2 className="size-4" />}
              {state ? [city, state].filter(Boolean).join(", ") : "Online"}
            </span>
            <span className="flex items-center gap-1.5">
              {g.visibility === "private" ? <Lock className="size-4" /> : <Globe2 className="size-4" />}
              {g.visibility === "private" ? "Private" : "Public"} · {g.joinPolicy === "open" ? "anyone can join" : "approval to join"}
            </span>
            <button type="button" onClick={() => setTab("members")} className="flex items-center gap-2 hover:text-fog-100">
              <AvatarStack people={g.members} max={5} size="xs" total={g.memberCount} />
              <Users className="size-4" /> {g.memberCount} {g.memberCount === 1 ? "member" : "members"}
            </button>
            {g.upcoming > 0 && <span className="text-signal-300">{g.upcoming} upcoming</span>}
          </div>
        </div>
      </section>

      <div className="my-6">
        <Segmented label="Group sections" value={tab} onChange={setTab} items={tabs} />
      </div>

      {!visible && tab !== "about" ? (
        <EmptyArt art="shield" title="This group is private" description="Members see discussions, meetups and who's in. Ask to join and an admin will let you in." />
      ) : (
        <>
          {tab === "discussions" && (
            <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
              <div className="flex flex-col gap-3">
                {isMember && !composing && (
                  <button type="button" onClick={() => setComposing(true)} className="card card-hover flex items-center gap-3 p-4 text-left text-fog-400">
                    {me.data?.profile && <Avatar src={me.data.profile.portrait} name={me.data.profile.displayName} size="md" />}
                    Start a discussion or ask a question…
                  </button>
                )}
                {composing && <Composer group={g} onDone={() => setComposing(false)} />}
                {topics.isLoading && <SkeletonList rows={3} />}
                {topics.data?.items.length === 0 && <EmptyArt art="ticket" title="Quiet in here" description={isMember ? "Kick things off. What should the group do next?" : "Join to start the first discussion."} />}
                {topics.data?.items.map((topic) => (
                  <TopicRow key={topic.id} topic={topic} />
                ))}
              </div>
              <aside className="flex flex-col gap-4">
                <SectionTitle title="Next up" action={<button type="button" onClick={() => setTab("meetups")} className="text-sm text-signal-300 hover:underline">All meetups</button>} />
                {upcoming.data?.items.length === 0 && <p className="text-sm text-fog-500">No plans yet.{isMember && " Host the first one."}</p>}
                {upcoming.data?.items.slice(0, 3).map((meetup) => (
                  <MeetupCard key={meetup.id} meetup={meetup} compact />
                ))}
              </aside>
            </div>
          )}

          {tab === "meetups" && (
            <div className="flex flex-col gap-10">
              <section>
                <SectionTitle title="Upcoming" action={isMember && <ButtonLink href={`/app/meetups/new?group=${g.slug}`} size="sm" icon={<CalendarPlus className="size-4" />}>Host one</ButtonLink>} />
                {upcoming.data?.items.length === 0 && <EmptyArt art="ticket" title="Nothing planned yet" description="Every group starts with one plan. Set a minimum and see if it fills." />}
                <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                  {upcoming.data?.items.map((meetup) => (
                    <MeetupCard key={meetup.id} meetup={meetup} />
                  ))}
                </div>
              </section>
              {(past.data?.items.length ?? 0) > 0 && (
                <section>
                  <SectionTitle title="Past" description="What happened, and what didn't fill." />
                  <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                    {past.data?.items.map((meetup) => (
                      <MeetupCard key={meetup.id} meetup={meetup} compact />
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {tab === "members" && (
            <div className="flex flex-col gap-6">
              {isAdmin && (pending.data?.items.length ?? 0) > 0 && (
                <section>
                  <SectionTitle title="Waiting for approval" />
                  <div className="card divide-y divide-ink-700/70">
                    {pending.data?.items.map((member) => (
                      <MemberRow key={member.person.id} member={member} group={g} busy={act.isPending && act.variables?.userId === member.person.id} onAct={(action) => act.mutate({ userId: member.person.id, action })} />
                    ))}
                  </div>
                </section>
              )}
              <section>
                <SectionTitle title={`${g.memberCount} ${g.memberCount === 1 ? "member" : "members"}`} />
                {members.isLoading && <SkeletonList rows={4} />}
                <div className="card divide-y divide-ink-700/70">
                  {members.data?.items.map((member) => (
                    <MemberRow key={member.person.id} member={member} group={g} busy={act.isPending && act.variables?.userId === member.person.id} onAct={(action) => act.mutate({ userId: member.person.id, action })} />
                  ))}
                </div>
              </section>
            </div>
          )}

          {tab === "about" && (
            <div className="grid gap-8 lg:grid-cols-[1fr_340px]">
              <section className="card p-6">
                <h2 className="font-display text-xl font-semibold text-fog-50">About {g.name}</h2>
                <p className="mt-3 whitespace-pre-line leading-relaxed text-fog-200">{g.description || g.tagline || "The owner hasn't written a description yet."}</p>
                {g.interests.length > 0 && (
                  <div className="mt-5 flex flex-wrap gap-2">
                    {g.interests.map((slugValue) => (
                      <InterestChip key={slugValue} slug={slugValue} size="md" />
                    ))}
                  </div>
                )}
              </section>
              <aside className="card flex flex-col gap-4 p-5 text-sm">
                <div>
                  <p className="eyebrow mb-2">Owner</p>
                  <Link href={`/app/u/${g.owner.handle}`} className="flex items-center gap-3 hover:text-fog-50">
                    <Avatar src={g.owner.portrait} name={g.owner.name} size="md" />
                    <span className="font-medium text-fog-100">{g.owner.name}</span>
                  </Link>
                </div>
                <p className="text-fog-400">Started {new Date(g.createdAt).toLocaleDateString(undefined, { month: "long", year: "numeric" })}</p>
                <p className="text-fog-400">{g.visibility === "private" ? "Private: only members see discussions, meetups and the member list." : "Public: anyone can read discussions and see meetups."}</p>
                <p className="text-fog-400">{g.joinPolicy === "open" ? "Anyone can join with one tap." : "Admins approve each request to join."}</p>
              </aside>
            </div>
          )}

          {tab === "settings" && isAdmin && (
            <GroupForm
              key={g.id}
              initial={{
                name: g.name,
                tagline: g.tagline,
                description: g.description,
                mode: g.mode,
                interests: g.interests,
                visibility: g.visibility,
                joinPolicy: g.joinPolicy,
                bannerKey: g.bannerKey,
                avatarKey: g.avatarKey,
                city: g.city ?? "",
                state: g.state ?? "",
                point: null,
              }}
              submitLabel="Save changes"
              pending={save.isPending}
              error={save.error ? errorMessage(save.error) : null}
              onSubmit={(values) => save.mutate(values)}
            />
          )}
        </>
      )}
    </div>
  );
}

export default function GroupProfilePage() {
  return (
    <Suspense fallback={<SkeletonList rows={4} />}>
      <GroupPage />
    </Suspense>
  );
}
