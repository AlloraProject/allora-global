"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { LogoMark, Wordmark } from "@/components/brand/logo";
import { ButtonLink } from "@/components/ui/button";
import { useMe } from "@/lib/queries";

const LINKS = [
  { href: "/#how", label: "How it works" },
  { href: "/#predict", label: "Predict" },
  { href: "/#groups", label: "Groups" },
  { href: "/#allora", label: "Allora" },
];

/** Open without an account, so they stay in the header at every width. */
const OPEN = [
  { href: "/community", label: "Feed" },
  { href: "/map", label: "Field map" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const me = useMe();
  return (
    <header className="sticky top-0 z-30 border-b border-ink-800/80 bg-ink-950/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-1 px-2 sm:gap-3 sm:px-4 md:gap-4 md:px-6">
        <Link href="/" aria-label="Allora Global home" className="shrink-0">
          <span className="sm:hidden">
            <LogoMark />
          </span>
          <span className="hidden sm:contents">
            <Wordmark />
          </span>
        </Link>
        <nav aria-label="Primary" className="flex shrink-0 items-center gap-0.5 md:gap-1">
          {LINKS.map((link) => (
            <Link key={link.href} href={link.href} className="hidden rounded-full px-3.5 py-2 text-sm whitespace-nowrap text-fog-300 transition-colors hover:text-fog-50 lg:block">
              {link.label}
            </Link>
          ))}
          {OPEN.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={pathname === link.href ? "page" : undefined}
              className={clsx(
                "rounded-full px-2 py-2 text-xs whitespace-nowrap transition-colors sm:px-2.5 sm:text-sm md:px-3.5",
                pathname === link.href ? "bg-ink-800 text-fog-50" : "text-fog-300 hover:text-fog-50",
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          {me.data ? (
            <ButtonLink href="/app" size="sm" className="px-2.5 sm:px-3.5">
              Open app
            </ButtonLink>
          ) : (
            <>
              <ButtonLink href="/login" variant="ghost" size="sm" className="px-2 sm:px-3.5">
                Sign in
              </ButtonLink>
              <ButtonLink href="/register" size="sm" className="px-2.5 sm:px-3.5">
                Get started
              </ButtonLink>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
