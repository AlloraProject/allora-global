"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Wordmark } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";
import { useMe } from "@/lib/queries";

const LINKS = [
  { href: "/#how", label: "How it works" },
  { href: "/#predict", label: "Predict" },
  { href: "/#groups", label: "Groups" },
  { href: "/#allora", label: "Allora" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const me = useMe();
  return (
    <header className="sticky top-0 z-30 border-b border-ink-800/80 bg-ink-950/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 md:px-6">
        <Link href="/" aria-label="Allora Global home">
          <Wordmark />
        </Link>
        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} className={clsx("rounded-full px-3.5 py-2 text-sm transition-colors", pathname === link.href ? "bg-ink-800 text-fog-50" : "text-fog-300 hover:text-fog-50")}>
              {link.label}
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
                Get started
              </ButtonLink>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
