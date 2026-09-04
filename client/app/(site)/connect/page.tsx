"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Globe } from "@/components/three/Globe";
import { Spinner } from "@/components/ui/button";

interface AccessResult {
  authorized: boolean;
  mode: "simulation" | "mainnet" | null;
}

function ConnectView() {
  const params = useSearchParams();
  const router = useRouter();
  const credential = params.get("v");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let stop = false;
    let finished = false;
    const look = async () => {
      if (finished) return;
      try {
        const session = await api<AccessResult>("/api/access/session");
        if (stop || finished) return;
        if (session.authorized) {
          finished = true;
          setOpen(true);
          router.replace("/identity");
          return;
        }
        if (!credential) return;
        const result = await api<AccessResult>("/api/access/verify", { method: "POST", body: { credential } });
        if (stop || finished) return;
        if (result.authorized) {
          finished = true;
          setOpen(true);
          router.replace("/identity");
        }
      } catch {
        // Keep the connection view up. The server decides; a failed request is not access.
      }
    };
    void look();
    const timer = window.setInterval(() => void look(), 4000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [credential, router]);

  return (
    <div className="relative min-h-[calc(100dvh-7.5rem)]">
      <Globe className="absolute inset-0" />
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_0%,rgba(5,7,13,0.2)_55%,rgba(5,7,13,0.72)_100%)]" />
      <div className="relative flex min-h-[calc(100dvh-7.5rem)] flex-col items-center justify-center gap-4 px-6 text-center">
        <Spinner className="size-8 text-signal-300" />
        <p className="text-lg font-medium text-fog-50" role="status">
          {open ? "Opening the identity space" : "Trying to connect to Allora Network"}
        </p>
      </div>
    </div>
  );
}

export default function ConnectPage() {
  return (
    <Suspense fallback={<div className="flex min-h-[50vh] items-center justify-center text-fog-300">Trying to connect to Allora Network</div>}>
      <ConnectView />
    </Suspense>
  );
}
