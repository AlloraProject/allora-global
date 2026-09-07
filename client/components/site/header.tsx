"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Wordmark } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";
import { useMe } from "@/lib/queries";

const LINKS = [
  { href: "/map", label: "Field", short: "Field" },
  { href: "/community", label: "Feed", short: "Feed" },
  { href: "/messages", label: "Messages", short: "Chat" },
  { href: "/network", label: "Allora network", short: "Network" },
  { href: "/research", label: "Evidence", short: "Evidence" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const me = useMe();
  return (
    <header className="sticky top-0 z-30 border-b border-ink-750/80 bg-ink-950/75 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 md:px-6">
        <Link href="/" aria-label="Allora Global home">
          <Wordmark />
        </Link>
        <nav aria-label="Primary" className="flex items-center gap-1">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={clsx("rounded-lg px-2 py-1.5 text-xs transition-colors sm:px-3 sm:text-sm", pathname === l.href ? "bg-ink-800 text-fog-50" : "text-fog-300 hover:text-fog-50")}
            >
              <span className="sm:hidden">{l.short}</span>
              <span className="hidden sm:inline">{l.label}</span>
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <ButtonLink href="/connect" variant="secondary" size="sm">
            Connect
          </ButtonLink>
          {me.data ? (
            <ButtonLink href="/app" size="sm">
              Open app
            </ButtonLink>
          ) : (
            <>
              <ButtonLink href="/login" variant="ghost" size="sm" className="hidden sm:inline-flex">
                Sign in
              </ButtonLink>
              <ButtonLink href="/register" size="sm">
                Create account
              </ButtonLink>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
