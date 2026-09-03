"use client";

import dynamic from "next/dynamic";
import { BrandLoader } from "@/components/brand/loader";
import { useRenderSupport } from "./support";

const GlobeScene = dynamic(() => import("./GlobeScene"), {
  ssr: false,
  loading: () => <BrandLoader label="Loading the network view" />,
});

function GlobeFallback() {
  return (
    <svg viewBox="0 0 200 200" className="h-full w-full" role="img" aria-label="Orbital network">
      <circle cx="100" cy="100" r="46" fill="none" stroke="#14584e" strokeWidth="8" />
      <circle cx="100" cy="100" r="46" fill="none" stroke="#6ff0d3" strokeWidth="1" />
      <ellipse cx="100" cy="100" rx="78" ry="24" fill="none" stroke="#6ff0d3" transform="rotate(-28 100 100)" />
      <ellipse cx="100" cy="100" rx="78" ry="24" fill="none" stroke="#8eb6ff" transform="rotate(36 100 100)" />
      <circle cx="100" cy="100" r="8" fill="#3ee0c2" />
    </svg>
  );
}

export function Globe({ className }: { className?: string }) {
  const { ready, webgl, reducedMotion } = useRenderSupport();
  const frame = className ?? "h-full w-full";
  if (!ready) return <BrandLoader label="Loading the network view" />;
  if (!webgl) return <GlobeFallback />;
  return <GlobeScene reducedMotion={reducedMotion} className={frame} />;
}
