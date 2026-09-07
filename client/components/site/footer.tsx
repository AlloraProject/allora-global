"use client";

import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { Wordmark } from "@/components/brand/logo";
import { useConfig } from "@/lib/queries";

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
    <footer className="mt-20 border-t border-ink-750">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 md:grid-cols-[1.4fr_1fr_1fr] md:px-6">
        <div className="space-y-3">
          <Wordmark />
          <p className="max-w-md text-xs leading-relaxed text-fog-400">
            {config.data?.independenceNotice ?? "Allora Global is a product of Allora Labs, built on the Allora Network."}
          </p>
          <p className="text-xs text-fog-500">
            Research basis: <em>Allora Global: Context-Aware Inference Synthesis for Real-World Coordination</em> (v1.0), and Kruijssen et al., “Allora: a Self-Improving,
            Decentralized Machine Intelligence Network” (2024).
          </p>
          <p className="text-xs text-fog-500">
            Portraits are photographs from randomuser.me. The field map is © OpenStreetMap contributors, via OpenFreeMap.
          </p>
        </div>
        <nav aria-label="Official Allora resources">
          <p className="eyebrow mb-3">Official Allora resources</p>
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
        <nav aria-label="Allora Global">
          <p className="eyebrow mb-3">Allora Global</p>
          <ul className="space-y-2 text-sm">
            <li>
              <Link href="/map" className="text-fog-300 hover:text-fog-50">
                Field map
              </Link>
            </li>
            <li>
              <Link href="/community" className="text-fog-300 hover:text-fog-50">
                Feed
              </Link>
            </li>
            <li>
              <Link href="/messages" className="text-fog-300 hover:text-fog-50">
                Messages
              </Link>
            </li>
            <li>
              <Link href="/identity" className="text-fog-300 hover:text-fog-50">
                Simulated identity
              </Link>
            </li>
            <li>
              <Link href="/network" className="text-fog-300 hover:text-fog-50">
                Live network view
              </Link>
            </li>
            <li>
              <Link href="/research" className="text-fog-300 hover:text-fog-50">
                Benchmark evidence
              </Link>
            </li>
            <li>
              <Link href="/app/intelligence" className="text-fog-300 hover:text-fog-50">
                Formation topic
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
