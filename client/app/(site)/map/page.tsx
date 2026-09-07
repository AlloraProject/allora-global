"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Globe } from "@/components/three/Globe";
import { PageHeader } from "@/components/ui/panel";

const LiveMap = dynamic(() => import("@/components/field/live-map").then((mod) => mod.LiveMap), {
  ssr: false,
  loading: () => <div className="panel h-[min(72dvh,760px)] animate-pulse" aria-hidden="true" />,
});

export default function MapPage() {
  const embedded = usePathname().startsWith("/app");
  return (
    <div className={embedded ? "flex flex-col gap-5" : "mx-auto flex max-w-7xl flex-col gap-5 px-4 py-8 md:px-6"}>
      <PageHeader
        eyebrow="United States"
        title="People across the states"
        description="A map of the real states. Most people stay in their city. A few are on real roads, and that motion shows up only when you zoom to the street. Every person carries their portrait."
        actions={
          <div className="flex gap-3">
            <Link href={embedded ? "/app/community" : "/community"} className="link text-sm">
              Feed
            </Link>
            <Link href={embedded ? "/app/messages" : "/messages"} className="link text-sm">
              Messages
            </Link>
          </div>
        }
      />
      <LiveMap />
      <div className="panel grid items-center gap-4 p-4 md:grid-cols-[16rem_1fr]">
        <div className="panel-muted h-40 overflow-hidden p-0">
          <Globe />
        </div>
        <div>
          <p className="eyebrow">Network sketch</p>
          <h2 className="mt-1 text-lg font-semibold text-fog-50">The globe is a drawing of the network, not the map</h2>
          <p className="mt-2 max-w-xl text-sm text-fog-300">The state map above is the place people stand. The globe is an orbital sketch and does not track anyone.</p>
        </div>
      </div>
    </div>
  );
}
