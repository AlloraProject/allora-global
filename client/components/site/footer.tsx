"use client";

import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { MODELS } from "@allora-global/shared/social";
import { Wordmark } from "@/components/brand/logo";
import { useConfig } from "@/lib/queries";

const COLUMNS: Array<{ title: string; links: Array<[string, string]> }> = [
  {
    title: "Product",
    links: [
      ["Explore", "/app/explore"],
      ["Meetups", "/app/meetups"],
      ["Groups", "/app/groups"],
      ["Predict", "/app/predict"],
      ["Leaderboards", "/app/leaderboard"],
      ["People on Earth", "/app/earth"],
    ],
  },
  {
    title: "Community",
    links: [
      ["Feed", "/community"],
      ["Field map", "/map"],
      ["Messages", "/messages"],
      ["Connect a wallet", "/connect"],
    ],
  },
  {
    title: "Under the hood",
    links: [
      ["How the odds are made", "/app/intelligence"],
      ["Live network view", "/network"],
      ["Research and evidence", "/research"],
      ["Simulated identity", "/identity"],
    ],
  },
];

export function SiteFooter() {
  const config = useConfig();
  const links = config.data?.links;
  const official: Array<[string, string | null | undefined]> = [
    ["Allora Network", links?.website],
    ["Allora docs", links?.docs],
    ["Allora whitepaper", links?.whitepaper],
    ["Network endpoints", links?.networks],
    ["Block explorer", links?.explorer],
    ["Developer portal", links?.developerPortal],
  ];
  return (
    <footer className="border-t border-ink-800 bg-ink-950/60">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 md:grid-cols-2 md:px-6 lg:grid-cols-[1.5fr_1fr_1fr_1fr_1fr]">
        <div className="space-y-4">
          <Wordmark />
          <p className="max-w-sm text-sm leading-relaxed text-fog-300">Plans that actually happen. Every meetup shows its live chance, forecast on the Allora Network.</p>
          <p className="max-w-sm text-xs leading-relaxed text-fog-500">{config.data?.independenceNotice ?? "Allora Global is a product of Allora Labs, built on the Allora Network."}</p>
        </div>
        {COLUMNS.map((column) => (
          <nav key={column.title} aria-label={column.title}>
            <p className="eyebrow mb-3">{column.title}</p>
            <ul className="space-y-2 text-sm">
              {column.links.map(([label, href]) => (
                <li key={href}>
                  <Link href={href} className="text-fog-300 hover:text-fog-50">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
        <nav aria-label="Official Allora resources">
          <p className="eyebrow mb-3">Allora</p>
          <ul className="space-y-2 text-sm">
            {official.map(([label, href]) =>
              href ? (
                <li key={label}>
                  <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-fog-300 hover:text-fog-50">
                    {label} <ExternalLink className="size-3" />
                  </a>
                </li>
              ) : null,
            )}
          </ul>
        </nav>
      </div>
      <div className="border-t border-ink-800">
        <div className="mx-auto max-w-7xl space-y-2 px-4 py-6 text-[11px] leading-relaxed text-fog-500 md:px-6">
          <p>
            Credits: portraits are photographs from randomuser.me. The field map is © OpenStreetMap contributors, via OpenFreeMap. Earth imagery: NASA Blue Marble. 3D models from the Khronos glTF sample
            assets: {Object.values(MODELS).map((model) => model.credit).join("; ")}.
          </p>
          <p>
            Research basis: <em>Allora Global: Context-Aware Inference Synthesis for Real-World Coordination</em> (v1.0), and Kruijssen et al., “Allora: a Self-Improving, Decentralized Machine
            Intelligence Network” (2024).
          </p>
        </div>
      </div>
    </footer>
  );
}
