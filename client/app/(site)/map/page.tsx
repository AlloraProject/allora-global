"use client";

import Link from "next/link";
import { Globe } from "@/components/three/Globe";
import { UsMap } from "@/components/field/us-map";
import { Notice } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/panel";

export default function MapPage() {
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-10 md:px-6">
      <PageHeader
        eyebrow="Sample field"
        title="Where sample groups are gathering"
        description="A map of the states with illustrated people and scripted routes. Nothing on this page is a live location feed."
        actions={
          <div className="flex gap-2">
            <Link href="/community" className="link text-sm">
              Feed
            </Link>
            <Link href="/identity" className="link text-sm">
              Identity
            </Link>
          </div>
        }
      />
      <Notice tone="sim" title="Simulated">
        The people, scores, badges, and moving trails are sample data. Your own browser location, if you turn it on, stays on this device.
      </Notice>
      <UsMap />
      <div className="panel grid items-center gap-4 p-4 md:grid-cols-[16rem_1fr]">
        <div className="panel-muted h-52 overflow-hidden p-0">
          <Globe />
        </div>
        <div>
          <p className="eyebrow">Decorative view</p>
          <h2 className="mt-1 text-lg font-semibold text-fog-50">An orbital sketch, not a live network</h2>
          <p className="mt-2 max-w-xl text-sm text-fog-300">
            The globe and the expanding rings are drawn in the browser. They are not a connection to Allora mainnet and they do not track anyone.
          </p>
        </div>
      </div>
    </div>
  );
}
