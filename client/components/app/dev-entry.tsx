"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { api, errorMessage } from "@/lib/api";
import { AppShell } from "@/components/app/shell";
import { BrandLoader } from "@/components/brand/loader";

/**
 * Local development keeps every signed-in page closed until a visit includes the account email.
 * That check opens a real session. Later visits stay open until sign-out.
 */
export function DevEntry({ entered, children }: { entered: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const router = useRouter();
  const email = params.get("email")?.trim() ?? "";
  const [failure, setFailure] = useState<string | null>(null);
  const onboarding = pathname === "/app/onboarding";

  useEffect(() => {
    if (entered || !email) return;
    let stop = false;
    api("/api/dev/entry", { method: "POST", body: { email } })
      .then(() => {
        if (stop) return;
        const url = new URL(window.location.href);
        url.searchParams.delete("email");
        window.location.replace(`${url.pathname}${url.search}`);
      })
      .catch((error: unknown) => {
        if (!stop) setFailure(errorMessage(error));
      });
    return () => {
      stop = true;
    };
  }, [entered, email]);

  if (onboarding || entered) return <AppShell>{children}</AppShell>;
  if (email && !failure) {
    return (
      <div className="flex min-h-dvh items-center justify-center">
        <BrandLoader label="Checking the email" />
      </div>
    );
  }

  const target = pathname || "/app";
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-4 px-6">
      <p className="font-display text-3xl text-fog-50">Not found.</p>
      <p className="text-fog-300" role="alert">
        {failure ?? `Couldn't resolve ${target} for a signed-in member.`}
      </p>
      <button type="button" className="self-start text-sm text-fog-300 underline decoration-accent underline-offset-4" onClick={() => router.refresh()}>
        Try again
      </button>
    </main>
  );
}
