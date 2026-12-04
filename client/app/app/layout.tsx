import { cookies } from "next/headers";
import { Suspense, type ReactNode } from "react";
import { AppShell } from "@/components/app/shell";
import { DevEntry } from "@/components/app/dev-entry";

export default async function AppLayout({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV !== "development") return <AppShell>{children}</AppShell>;
  const jar = await cookies();
  const entered = jar.get("allora.dev_entry")?.value === "1";
  return (
    <Suspense fallback={null}>
      <DevEntry entered={entered}>{children}</DevEntry>
    </Suspense>
  );
}
