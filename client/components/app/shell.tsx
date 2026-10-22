"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import {
  Activity,
  Bell,
  BrainCircuit,
  CalendarDays,
  CalendarPlus,
  Compass,
  Earth as EarthIcon,
  FlaskConical,
  Handshake,
  Home,
  LogOut,
  Map,
  MessageCircle,
  MessagesSquare,
  Plus,
  Radio,
  Settings,
  Sparkles,
  Target,
  Trophy,
  User,
  Users,
  UsersRound,
  Wallet,
  Wand2,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { Wordmark } from "@/components/brand/logo";
import { BrandLoader } from "@/components/brand/loader";
import { authClient } from "@/lib/auth-client";
import { api } from "@/lib/api";
import { relative, shortAddress } from "@/lib/format";
import { useConfig, useGuilds, useMe } from "@/lib/queries";
import { socialKeys, useNotifications, useProgress, useSearch, useUnreadCount } from "@/lib/social";
import { Avatar } from "@/components/social/avatar";
import { Popover } from "@/components/social/menu";

interface NavItem {
  href: string;
  label: string;
  icon: typeof Home;
  badge?: "messages" | "invitations";
}

const SECTIONS: Array<{ title: string | null; items: NavItem[] }> = [
  {
    title: null,
    items: [
      { href: "/app", label: "Home", icon: Home },
      { href: "/app/explore", label: "Explore", icon: Compass },
      { href: "/app/meetups", label: "Meetups", icon: CalendarDays },
      { href: "/app/groups", label: "Groups", icon: UsersRound },
      { href: "/app/people", label: "People", icon: Users },
    ],
  },
  {
    title: "Play",
    items: [
      { href: "/app/predict", label: "Predict", icon: Target },
      { href: "/app/leaderboard", label: "Leaderboards", icon: Trophy },
    ],
  },
  {
    title: "Connect",
    items: [
      { href: "/app/messages", label: "Messages", icon: MessageCircle, badge: "messages" },
      { href: "/app/offers", label: "Offers", icon: Handshake },
      { href: "/app/community", label: "Feed", icon: MessagesSquare },
      { href: "/app/earth", label: "People on Earth", icon: EarthIcon },
      { href: "/app/map", label: "Field map", icon: Map },
    ],
  },
  {
    title: "AI matching",
    items: [
      { href: "/app/guilds", label: "Matches", icon: Sparkles, badge: "invitations" },
      { href: "/app/intents", label: "Ask for a match", icon: Wand2 },
      { href: "/app/propose", label: "Compose a group", icon: FlaskConical },
      { href: "/app/intelligence", label: "How it predicts", icon: BrainCircuit },
    ],
  },
  {
    title: "You",
    items: [
      { href: "/app/me", label: "Profile", icon: User },
      { href: "/app/wallet", label: "Wallet", icon: Wallet },
      { href: "/app/activity", label: "Activity", icon: Activity },
      { href: "/app/settings", label: "Settings", icon: Settings },
    ],
  },
];

const MOBILE: NavItem[] = [
  { href: "/app", label: "Home", icon: Home },
  { href: "/app/explore", label: "Explore", icon: Compass },
  { href: "/app/predict", label: "Predict", icon: Target },
  { href: "/app/messages", label: "Chat", icon: MessageCircle, badge: "messages" },
  { href: "/app/me", label: "Me", icon: User },
];

function isActive(pathname: string, href: string) {
  return href === "/app" ? pathname === "/app" : pathname === href || pathname.startsWith(`${href}/`);
}

function SandboxChip() {
  const config = useConfig();
  if (!config.data) return null;
  const simulated = config.data.executionMode === "simulation";
  return (
    <Popover
      label="What runs live and what is simulated"
      align="right"
      className="w-80"
      trigger={() => (
        <span className={clsx("hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider md:flex", simulated ? "sim-stripes border-ember-500/40 text-ember-200" : "border-pulse-500/40 bg-pulse-500/10 text-pulse-300")}>
          <Radio className="size-3" /> {simulated ? "Sandbox" : config.data.chain.network}
        </span>
      )}
    >
      {() => (
        <div className="space-y-2 p-3 text-xs leading-relaxed text-fog-200">
          <p className="font-semibold text-fog-50">{simulated ? "Sandbox mode" : `${config.data!.chain.chainName}`}</p>
          <p>{simulated ? "ALLO balances and vault deposits are simulated; nothing is sent to a blockchain." : `ALLO fees are real ${config.data!.chain.chainId} transactions.`}</p>
          <p>Chain reads (block height, network inferences) come live from {config.data!.chain.chainId}.</p>
          {config.data!.features.demoParticipants && <p>Showcase members and plans are seeded so the platform is never empty. They are labelled.</p>}
          <Link href="/network" className="link">
            Allora network status
          </Link>
        </div>
      )}
    </Popover>
  );
}

function GlobalSearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [focused, setFocused] = useState(false);
  const results = useSearch(q);
  const show = focused && q.trim().length >= 2;
  const go = (href: string) => {
    setQ("");
    setFocused(false);
    router.push(href);
  };
  return (
    <div className="relative hidden w-full max-w-md md:block">
      <input
        value={q}
        onChange={(event) => setQ(event.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && q.trim()) go(`/app/explore?q=${encodeURIComponent(q.trim())}`);
        }}
        placeholder="Search people, groups and meetups"
        aria-label="Search"
        className="h-10 w-full rounded-full border border-ink-600 bg-ink-900/80 px-4 text-sm text-fog-100 placeholder:text-fog-500 focus:border-signal-500 focus:outline-none focus:ring-4 focus:ring-signal-500/15"
      />
      {show && (
        <div className="glass absolute left-0 right-0 top-12 z-50 max-h-[70vh] overflow-auto rounded-[18px] p-2 shadow-2xl">
          {results.isLoading && <p className="p-3 text-sm text-fog-400">Searching…</p>}
          {results.data && results.data.people.length + results.data.groups.length + results.data.meetups.length === 0 && <p className="p-3 text-sm text-fog-400">Nothing found for “{q}”.</p>}
          {results.data && results.data.meetups.length > 0 && (
            <div className="p-1">
              <p className="eyebrow px-2 py-1">Meetups</p>
              {results.data.meetups.map((meetup) => (
                <button key={meetup.id} type="button" onMouseDown={() => go(`/app/meetups/${meetup.id}`)} className="flex w-full items-center gap-3 rounded-[12px] p-2 text-left hover:bg-ink-800">
                  <img src={meetup.cover} alt="" className="size-10 rounded-[10px] object-cover" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-fog-50">{meetup.title}</span>
                    <span className="block truncate text-xs text-fog-400">{meetup.placeLabel}</span>
                  </span>
                  <span className="num text-xs text-signal-300">{Math.round(meetup.chance * 100)}%</span>
                </button>
              ))}
            </div>
          )}
          {results.data && results.data.groups.length > 0 && (
            <div className="p-1">
              <p className="eyebrow px-2 py-1">Groups</p>
              {results.data.groups.map((group) => (
                <button key={group.id} type="button" onMouseDown={() => go(`/app/groups/${group.slug}`)} className="flex w-full items-center gap-3 rounded-[12px] p-2 text-left hover:bg-ink-800">
                  <img src={group.banner} alt="" className="size-10 rounded-[10px] object-cover" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-fog-50">{group.name}</span>
                    <span className="block truncate text-xs text-fog-400">{group.memberCount} members</span>
                  </span>
                </button>
              ))}
            </div>
          )}
          {results.data && results.data.people.length > 0 && (
            <div className="p-1">
              <p className="eyebrow px-2 py-1">People</p>
              {results.data.people.map((person) => (
                <button key={person.id} type="button" onMouseDown={() => go(`/app/u/${person.handle}`)} className="flex w-full items-center gap-3 rounded-[12px] p-2 text-left hover:bg-ink-800">
                  <Avatar src={person.portrait} name={person.name} size="md" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-fog-50">{person.name}</span>
                    <span className="block truncate text-xs text-fog-400">@{person.handle}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function CreateMenu() {
  const router = useRouter();
  const items: Array<{ href: string; label: string; hint: string; icon: typeof Home }> = [
    { href: "/app/meetups/new", label: "Host a meetup", hint: "Set a minimum; the chance updates live", icon: CalendarPlus },
    { href: "/app/groups/new", label: "Start a group", hint: "A home for people who share a thing", icon: UsersRound },
    { href: "/app/offers?new=1", label: "Post an offer or request", hint: "Teach, help, or find a partner", icon: Handshake },
    { href: "/app/predict", label: "Make a call", hint: "Will a plan happen? Beat the network", icon: Target },
    { href: "/app/intents?new=1", label: "Ask AI to match me", hint: "Describe what you want to do", icon: Wand2 },
  ];
  return (
    <Popover
      label="Create"
      className="w-80"
      trigger={() => (
        <span className="flex h-10 items-center gap-1.5 rounded-full bg-gradient-to-r from-ember-300 to-ember-500 px-4 text-sm font-semibold text-ink-950 shadow-[0_10px_30px_-12px_rgb(255_165_58/0.8)]">
          <Plus className="size-4" /> <span className="hidden sm:inline">Create</span>
        </span>
      )}
    >
      {(close) =>
        items.map((item) => (
          <button
            key={item.href}
            type="button"
            onClick={() => {
              close();
              router.push(item.href);
            }}
            className="flex w-full items-start gap-3 rounded-[12px] p-2.5 text-left hover:bg-ink-800"
          >
            <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-ink-750 text-ember-300">
              <item.icon className="size-4" />
            </span>
            <span>
              <span className="block text-sm font-medium text-fog-50">{item.label}</span>
              <span className="block text-xs text-fog-400">{item.hint}</span>
            </span>
          </button>
        ))
      }
    </Popover>
  );
}

function NotificationsBell({ enabled }: { enabled: boolean }) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const unread = useUnreadCount(enabled);
  const list = useNotifications(enabled);
  const markAll = useMutation({
    mutationFn: () => api("/api/notifications/read", { method: "POST", body: {} }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: socialKeys.unread });
      await queryClient.invalidateQueries({ queryKey: socialKeys.notifications });
    },
  });
  const count = unread.data?.count ?? 0;
  return (
    <Popover
      label={`Notifications${count ? `, ${count} unread` : ""}`}
      className="w-[min(380px,calc(100vw-2rem))]"
      trigger={() => (
        <span className="relative grid size-10 place-items-center rounded-full text-fog-200 hover:bg-ink-800 hover:text-fog-50">
          <Bell className="size-5" />
          {count > 0 && <span className="num absolute right-1 top-1 min-w-4 rounded-full bg-ember-400 px-1 text-center text-[10px] font-bold leading-4 text-ink-950">{count > 9 ? "9+" : count}</span>}
        </span>
      )}
    >
      {(close) => (
        <div>
          <div className="flex items-center justify-between px-2.5 py-2">
            <p className="font-semibold text-fog-50">Notifications</p>
            {count > 0 && (
              <button type="button" className="text-xs text-signal-300 hover:underline" onClick={() => markAll.mutate()}>
                Mark all read
              </button>
            )}
          </div>
          <div className="max-h-[60vh] overflow-auto">
            {(list.data?.items ?? []).length === 0 && <p className="px-3 py-6 text-center text-sm text-fog-400">You&apos;re all caught up.</p>}
            {(list.data?.items ?? []).slice(0, 12).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  close();
                  void api("/api/notifications/read", { method: "POST", body: { ids: [item.id] } }).then(() => queryClient.invalidateQueries({ queryKey: socialKeys.unread }));
                  if (item.href) router.push(item.href);
                }}
                className={clsx("flex w-full items-start gap-3 rounded-[12px] p-2.5 text-left hover:bg-ink-800", !item.readAt && "bg-ink-800/60")}
              >
                {item.actor ? <Avatar src={item.actor.portrait} name={item.actor.name} size="md" /> : <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ink-750 text-ember-300"><Sparkles className="size-4" /></span>}
                <span className="min-w-0 flex-1">
                  <span className="block text-sm text-fog-50">{item.title}</span>
                  {item.body && <span className="line-clamp-2 block text-xs text-fog-400">{item.body}</span>}
                  <span className="block text-[11px] text-fog-500">{relative(item.createdAt)}</span>
                </span>
                {!item.readAt && <span className="mt-2 size-2 shrink-0 rounded-full bg-ember-400" aria-label="Unread" />}
              </button>
            ))}
          </div>
          <Link href="/app/notifications" onClick={close} className="block rounded-[12px] p-2.5 text-center text-sm text-signal-300 hover:bg-ink-800">
            See all notifications
          </Link>
        </div>
      )}
    </Popover>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const me = useMe();
  const signedIn = Boolean(me.data);
  const invitations = useGuilds("invitations");
  const progress = useProgress(signedIn && Boolean(me.data?.profile));
  const inbox = useQuery({
    queryKey: ["conversations"],
    enabled: signedIn,
    queryFn: () => api<{ items: Array<{ unread: boolean }> }>("/api/messages/conversations"),
    refetchInterval: 20_000,
    staleTime: 10_000,
  });
  const unread = inbox.data?.items.filter((item) => item.unread).length ?? 0;
  const inviteCount = invitations.data?.length ?? 0;

  useEffect(() => {
    if (me.isLoading) return;
    if (me.data === null) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    else if (me.data && !me.data.onboarded && pathname !== "/app/onboarding") router.replace("/app/onboarding");
  }, [me.isLoading, me.data, pathname, router]);

  async function signOut() {
    await authClient.signOut();
    queryClient.clear();
    router.replace("/");
  }

  if (me.isLoading || !me.data) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <BrandLoader label="Opening Allora Global" />
      </div>
    );
  }
  if (pathname === "/app/onboarding") return <main id="main">{children}</main>;

  const profile = me.data.profile;
  const badge = (kind?: NavItem["badge"]) => {
    const value = kind === "messages" ? unread : kind === "invitations" ? inviteCount : 0;
    return value > 0 ? <span className="num ml-auto rounded-full bg-ember-400 px-1.5 text-[11px] font-bold text-ink-950">{value}</span> : null;
  };

  return (
    <div className="min-h-dvh pb-20 lg:pb-0">
      <header className="sticky top-0 z-40 border-b border-ink-750/80 bg-ink-950/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1600px] items-center gap-3 px-4 md:px-6">
          <Link href="/app" aria-label="Allora Global home" className="shrink-0 lg:w-56">
            <Wordmark />
          </Link>
          <GlobalSearch />
          <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
            <SandboxChip />
            <CreateMenu />
            <NotificationsBell enabled={signedIn} />
            <Link href="/app/messages" className="relative hidden size-10 place-items-center rounded-full text-fog-200 hover:bg-ink-800 hover:text-fog-50 sm:grid" aria-label={`Messages${unread ? `, ${unread} unread` : ""}`}>
              <MessageCircle className="size-5" />
              {unread > 0 && <span className="num absolute right-1 top-1 min-w-4 rounded-full bg-ember-400 px-1 text-center text-[10px] font-bold leading-4 text-ink-950">{unread}</span>}
            </Link>
            <Popover
              label="Your account"
              className="w-72"
              trigger={() => (
                <span className="flex items-center gap-2 rounded-full border border-ink-700 bg-ink-900/70 p-1 pr-1 sm:pr-3">
                  <Avatar src={profile?.portrait} name={profile?.displayName ?? me.data!.user.name} size="sm" />
                  <span className="hidden text-left sm:block">
                    <span className="block text-xs font-semibold leading-4 text-fog-50">{profile?.displayName ?? me.data!.user.name}</span>
                    <span className="block text-[10px] leading-3 text-fog-400">{progress.data ? `Level ${progress.data.level} · ${progress.data.xp} XP` : "Welcome"}</span>
                  </span>
                </span>
              )}
            >
              {(close) => (
                <div className="flex flex-col">
                  <div className="flex items-center gap-3 p-3">
                    <Avatar src={profile?.portrait} name={profile?.displayName ?? "You"} size="lg" level={progress.data?.level} ring />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-fog-50">{profile?.displayName}</p>
                      <p className="truncate text-xs text-fog-400">@{profile?.handle}</p>
                      {progress.data && (
                        <div className="mt-2 h-1.5 w-40 overflow-hidden rounded-full bg-ink-700">
                          <div className="h-full rounded-full bg-gradient-to-r from-signal-400 to-pulse-400" style={{ width: `${progress.data.ratio * 100}%` }} />
                        </div>
                      )}
                    </div>
                  </div>
                  {[
                    { href: "/app/me", label: "View profile", icon: User },
                    { href: "/app/settings", label: "Edit profile and settings", icon: Settings },
                    { href: "/app/wallet", label: me.data!.wallet ? `Wallet ${shortAddress(me.data!.wallet.address, 8, 4)}` : "Connect wallet", icon: Wallet },
                  ].map((item) => (
                    <Link key={item.href} href={item.href} onClick={close} className="flex items-center gap-2.5 rounded-[12px] px-3 py-2 text-sm text-fog-200 hover:bg-ink-800 hover:text-fog-50">
                      <item.icon className="size-4" /> {item.label}
                    </Link>
                  ))}
                  <button type="button" onClick={signOut} className="flex items-center gap-2.5 rounded-[12px] px-3 py-2 text-left text-sm text-fog-200 hover:bg-ink-800 hover:text-fog-50">
                    <LogOut className="size-4" /> Sign out
                  </button>
                </div>
              )}
            </Popover>
          </div>
        </div>
      </header>
      <div className="mx-auto flex max-w-[1600px] gap-8 px-4 md:px-6">
        <aside className="sticky top-16 hidden h-[calc(100dvh-4rem)] w-56 shrink-0 overflow-y-auto py-6 lg:block">
          <nav aria-label="App" className="flex flex-col gap-5">
            {SECTIONS.map((section) => (
              <div key={section.title ?? "main"}>
                {section.title && <p className="eyebrow mb-1.5 px-3">{section.title}</p>}
                <div className="flex flex-col gap-0.5">
                  {section.items.map((item) => {
                    const active = isActive(pathname, item.href) || (item.href === "/app/me" && pathname.startsWith("/app/u/") && pathname === `/app/u/${profile?.handle}`);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        className={clsx(
                          "group flex items-center gap-3 rounded-[12px] px-3 py-2 text-[15px] transition-colors",
                          active ? "bg-gradient-to-r from-ink-750 to-ink-800 font-semibold text-fog-50 shadow-[inset_3px_0_0_var(--color-signal-400)]" : "text-fog-300 hover:bg-ink-850 hover:text-fog-50",
                        )}
                      >
                        <item.icon className={clsx("size-[18px]", active ? "text-signal-300" : "text-fog-400 group-hover:text-fog-200")} />
                        <span className="truncate">{item.label}</span>
                        {badge(item.badge)}
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>
        </aside>
        <main id="main" className="min-w-0 flex-1 py-6 pb-16 md:py-8">
          {children}
        </main>
      </div>
      <nav aria-label="App" className="glass fixed inset-x-3 bottom-3 z-40 flex items-center justify-around rounded-[22px] px-2 py-1.5 lg:hidden">
        {MOBILE.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={clsx("relative flex flex-col items-center gap-0.5 rounded-[14px] px-3 py-1.5 text-[11px]", active ? "text-signal-300" : "text-fog-300")}>
              <item.icon className="size-5" />
              {item.label}
              {item.badge === "messages" && unread > 0 && <span className="absolute right-2 top-1 size-2 rounded-full bg-ember-400" />}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
