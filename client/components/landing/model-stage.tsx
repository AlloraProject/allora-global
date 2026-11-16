"use client";

import dynamic from "next/dynamic";
import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { MODELS } from "@allora-global/shared/social";
import { useInView, useRenderSupport } from "@/components/three/support";

const ModelShowcase = dynamic(() => import("@/components/three/ModelShowcase"), { ssr: false });

const STAGE: Array<{ key: keyof typeof MODELS; label: string; caption: string }> = [
  { key: "boombox", label: "Music jams", caption: "Porch concerts, open jams, choir nights" },
  { key: "sneaker", label: "Pickup games", caption: "Hoops, soccer, Sunday runs" },
  { key: "camera", label: "Photo walks", caption: "Golden hour, film clubs, city walks" },
  { key: "lantern", label: "Night outs", caption: "Night markets, rooftop hangs, star parties" },
  { key: "toycar", label: "Game nights", caption: "Board games, tabletop, trivia" },
  { key: "watch", label: "Focus sprints", caption: "Coworking, pitch practice, study hours" },
  { key: "avocado", label: "Potlucks", caption: "Supper clubs, cooking swaps, picnics" },
  { key: "bottle", label: "Outdoors", caption: "Hikes, paddles, dawn walks" },
];

/** Rotating glTF models for the kinds of plans people make. */
export function ModelStage() {
  const { ready, webgl, reducedMotion } = useRenderSupport();
  const box = useRef<HTMLDivElement>(null);
  const visible = useInView(box);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || !visible || reducedMotion) return;
    const timer = window.setInterval(() => setIndex((current) => (current + 1) % STAGE.length), 4500);
    return () => window.clearInterval(timer);
  }, [paused, visible, reducedMotion]);
  const item = STAGE[index]!;
  return (
    <div className="grid items-center gap-8 lg:grid-cols-[1.1fr_1fr]">
      <div ref={box} className="card relative aspect-square overflow-hidden" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}>
        <div className="hero-glow absolute inset-0" aria-hidden="true" />
        {ready && webgl && visible ? (
          <ModelShowcase model={{ key: item.key, src: MODELS[item.key].src }} spin={!reducedMotion} className="absolute inset-0" />
        ) : (
          <div className="absolute inset-0 grid place-items-center text-sm text-fog-500">{ready && !webgl ? "3D needs WebGL" : ""}</div>
        )}
        <div className="pointer-events-none absolute inset-x-6 bottom-6">
          <p className="font-display text-3xl font-bold text-white">{item.label}</p>
          <p className="text-sm text-fog-300">{item.caption}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        {STAGE.map((entry, position) => (
          <button
            key={entry.key}
            type="button"
            onClick={() => setIndex(position)}
            aria-pressed={position === index}
            className={clsx("rounded-[16px] border p-4 text-left transition-colors", position === index ? "border-signal-400 bg-signal-400/10" : "border-ink-700 bg-ink-900/60 hover:border-ink-500")}
          >
            <span className="block font-semibold text-fog-50">{entry.label}</span>
            <span className="block text-xs text-fog-400">{entry.caption}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
