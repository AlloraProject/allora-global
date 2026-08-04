"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Wordmark } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";
import { useMe } from "@/lib/queries";

const LINKS = [
  { href: "/network", label: "Allora network" },
  { href: "/research", label: "Evidence" },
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
        <nav aria-label="Primary" className="hidden items-center gap-1 sm:flex">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={clsx("rounded-lg px-3 py-1.5 text-sm transition-colors", pathname === l.href ? "bg-ink-800 text-fog-50" : "text-fog-300 hover:text-fog-50")}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          {me.data ? (
            <ButtonLink href="/app" size="sm">
              Open app
            </ButtonLink>
          ) : (
            <>
              <ButtonLink href="/login" variant="ghost" size="sm">
                Sign in
              </ButtonLink>
              <ButtonLink href="/register" size="sm">
                Join the pilot
              </ButtonLink>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
