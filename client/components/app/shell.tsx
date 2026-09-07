"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { Activity, BrainCircuit, Compass, Fingerprint, LayoutDashboard, LogOut, Map, MessageCircle, MessagesSquare, Radio, Settings, Sparkles, Users, Wallet } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import { Wordmark } from "@/components/brand/logo";
import { BrandLoader } from "@/components/brand/loader";
import { ModeBanner } from "@/components/site/mode-banner";
import { authClient } from "@/lib/auth-client";
import { api } from "@/lib/api";
import { shortAddress } from "@/lib/format";
import { useGuilds, useMe } from "@/lib/queries";

const NAV = [
  { href: "/app", label: "Overview", icon: LayoutDashboard },
  { href: "/app/intents", label: "Intents", icon: Compass },
  { href: "/app/guilds", label: "Guilds", icon: Users },
  { href: "/app/propose", label: "Propose", icon: Sparkles },
  { href: "/app/intelligence", label: "Intelligence", icon: BrainCircuit },
  { href: "/app/wallet", label: "Wallet", icon: Wallet },
  { href: "/app/activity", label: "Activity", icon: Activity },
  { href: "/app/settings", label: "Settings", icon: Settings },
  { href: "/app/map", label: "Field", icon: Map },
  { href: "/app/community", label: "Feed", icon: MessagesSquare },
  { href: "/app/messages", label: "Messages", icon: MessageCircle },
  { href: "/app/identity", label: "Identity", icon: Fingerprint },
];

function isActive(pathname: string, href: string) {
  return href === "/app" ? pathname === "/app" : pathname.startsWith(href);
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const me = useMe();
  const invitations = useGuilds("invitations");
  const inbox = useQuery({
    queryKey: ["conversations"],
    enabled: Boolean(me.data),
    queryFn: () => api<{ items: Array<{ unread: boolean }> }>("/api/messages/conversations"),
    refetchInterval: 20_000,
    staleTime: 10_000,
  });
  const unread = inbox.data?.items.filter((item) => item.unread).length ?? 0;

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
        <BrandLoader label="Opening your workspace" />
      </div>
    );
  }

  const inviteCount = invitations.data?.length ?? 0;
  return (
    <div className="min-h-dvh">
      <ModeBanner />
      <header className="sticky top-0 z-30 border-b border-ink-750/80 bg-ink-950/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1400px] items-center justify-between gap-3 px-4 md:px-6">
          <Link href="/app" aria-label="Allora Global overview">
            <Wordmark />
          </Link>
          <div className="flex items-center gap-2">
            <Link href="/network" className="hidden items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-fog-300 hover:text-fog-50 sm:flex">
              <Radio className="size-3.5" /> Network
            </Link>
            <Link
              href="/app/wallet"
              className={clsx(
                "flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs",
                me.data.wallet ? "border-pulse-500/40 bg-pulse-500/10 text-pulse-300" : "border-ink-600 text-fog-300 hover:text-fog-100",
              )}
            >
              <Wallet className="size-3.5" />
              {me.data.wallet ? <span className="num">{shortAddress(me.data.wallet.address, 8, 4)}</span> : "Connect wallet"}
            </Link>
            <span className="hidden text-xs text-fog-400 md:inline">{me.data.profile?.handle ? `@${me.data.profile.handle}` : me.data.user.email}</span>
            <button type="button" onClick={signOut} className="rounded-lg p-2 text-fog-300 hover:bg-ink-800 hover:text-fog-50" aria-label="Sign out" title="Sign out">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
        <nav aria-label="App" className="flex gap-1 overflow-x-auto border-t border-ink-800 px-3 py-1.5 lg:hidden">
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(pathname, item.href) ? "page" : undefined}
              className={clsx(
                "flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs",
                isActive(pathname, item.href) ? "bg-ink-800 text-fog-50" : "text-fog-300",
              )}
            >
              <item.icon className="size-3.5" />
              {item.label}
              {item.href === "/app/guilds" && inviteCount > 0 && <span className="num rounded-full bg-ember-400 px-1.5 text-[10px] text-ink-950">{inviteCount}</span>}
              {item.href === "/app/messages" && unread > 0 && <span className="num rounded-full bg-ember-400 px-1.5 text-[10px] text-ink-950">{unread}</span>}
            </Link>
          ))}
        </nav>
      </header>
      <div className="mx-auto flex max-w-[1400px] gap-6 px-4 md:px-6">
        <aside className="sticky top-14 hidden h-[calc(100dvh-3.5rem)] w-52 shrink-0 flex-col gap-1 py-6 lg:flex">
          <nav aria-label="App" className="flex flex-col gap-1">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive(pathname, item.href) ? "page" : undefined}
                className={clsx(
                  "group flex items-center gap-2.5 rounded-[10px] px-3 py-2 text-sm transition-colors",
                  isActive(pathname, item.href) ? "bg-ink-800 text-fog-50 shadow-[inset_2px_0_0_var(--color-ember-400)]" : "text-fog-300 hover:bg-ink-850 hover:text-fog-50",
                )}
              >
                <item.icon className="size-4" />
                <span className="flex-1">{item.label}</span>
                {item.href === "/app/guilds" && inviteCount > 0 && (
                  <span className="num rounded-full bg-ember-400 px-1.5 text-[11px] font-semibold text-ink-950" aria-label={`${inviteCount} invitations`}>
                    {inviteCount}
                  </span>
                )}
                {item.href === "/app/messages" && unread > 0 && (
                  <span className="num rounded-full bg-ember-400 px-1.5 text-[11px] font-semibold text-ink-950" aria-label={`${unread} unread conversations`}>
                    {unread}
                  </span>
                )}
              </Link>
            ))}
          </nav>
          <div className="mt-auto rounded-[12px] border border-ink-750 p-3 text-[11px] leading-relaxed text-fog-400">
            Predictions are inputs to a policy, not verdicts. You always decide whether to commit.
          </div>
        </aside>
        <main id="main" className="min-w-0 flex-1 py-6 pb-16">
          {children}
        </main>
      </div>
    </div>
  );
}
