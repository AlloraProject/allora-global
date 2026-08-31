"use client";

import dynamic from "next/dynamic";
import { BrandLoader } from "@/components/brand/loader";
import { useRenderSupport } from "./support";
import type { SynthesisNode } from "./SynthesisScene";

const SynthesisScene = dynamic(() => import("./SynthesisScene"), {
  ssr: false,
  loading: () => <BrandLoader label="Loading the synthesis view" />,
});

/** 2D fallback: inferers on an inner ring and forecasters on an outer ring, sized by influence. */
function SynthesisFallback({ inferers, forecasters, combined, format }: { inferers: SynthesisNode[]; forecasters: SynthesisNode[]; combined: number; format: (v: number) => string }) {
  const place = (i: number, n: number, r: number, phase = 0) => {
    const a = (i / Math.max(1, n)) * Math.PI * 2 + phase - Math.PI / 2;
    return [Math.cos(a) * r, Math.sin(a) * r] as const;
  };
  return (
    <svg viewBox="-120 -120 240 240" className="h-full w-full" role="img" aria-label="Inference synthesis: worker inferences combined into the network inference">
      <circle r="62" fill="none" stroke="#29355a" />
      <circle r="98" fill="none" stroke="#29355a" strokeDasharray="3 4" />
      {inferers.map((n, i) => {
        const [x, y] = place(i, inferers.length, 62);
        return (
          <g key={n.key}>
            <line x1="0" y1="0" x2={x} y2={y} stroke="#6ff0d3" strokeOpacity={0.25 + n.influence * 0.6} strokeWidth={0.5 + n.influence * 3} />
            <circle cx={x} cy={y} r={4 + Math.sqrt(n.influence) * 8} fill="#a2f9e5">
              <title>{`${n.label}: ${format(n.value)}`}</title>
            </circle>
          </g>
        );
      })}
      {forecasters.map((n, i) => {
        const [x, y] = place(i, forecasters.length, 98, Math.PI / Math.max(2, forecasters.length));
        return (
          <circle key={n.key} cx={x} cy={y} r={3 + Math.sqrt(n.influence) * 7} fill="#a092ff">
            <title>{`${n.label}: ${format(n.value)}`}</title>
          </circle>
        );
      })}
      <circle r="16" fill="#33d6b2" />
      <text y="32" textAnchor="middle" className="fill-signal-200 font-mono" fontSize="9">
        {format(combined)}
      </text>
    </svg>
  );
}

export function Synthesis(props: {
  inferers: SynthesisNode[];
  forecasters: SynthesisNode[];
  combined: number;
  links?: Record<string, Record<string, number>>;
  format: (v: number) => string;
  className?: string;
}) {
  const { ready, webgl, reducedMotion } = useRenderSupport();
  const className = props.className ?? "h-full w-full";
  if (!ready) return <BrandLoader label="Loading the synthesis view" />;
  if (!webgl) return <SynthesisFallback {...props} />;
  return <SynthesisScene {...props} reducedMotion={reducedMotion} className={className} />;
}

export type { SynthesisNode };
