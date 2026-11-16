"use client";

import { useState } from "react";
import { forecastMeetup } from "@allora-global/shared/social";
import { ChanceGauge } from "@/components/social/meters";

function Slider({ label, value, min, max, step = 1, onChange, format }: { label: string; value: number; min: number; max: number; step?: number; onChange: (value: number) => void; format: (value: number) => string }) {
  return (
    <label className="block">
      <span className="mb-2 flex items-baseline justify-between text-sm">
        <span className="text-fog-300">{label}</span>
        <span className="font-display text-xl font-bold text-white tabular-nums">{format(value)}</span>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} className="w-full accent-signal-400" />
    </label>
  );
}

/** A plan you can poke: move the inputs and the same forecast the app uses recomputes the chance. */
export function OddsDemo() {
  const [going, setGoing] = useState(3);
  const [minGoing, setMinGoing] = useState(6);
  const [hoursLeft, setHoursLeft] = useState(30);
  const [crowd, setCrowd] = useState(60);
  const [hosted, setHosted] = useState(4);
  const forecast = forecastMeetup({
    going,
    maybe: 1,
    minGoing,
    capacity: Math.max(minGoing + 4, 12),
    hoursOpen: 18,
    hoursLeft,
    hostHosted: hosted,
    hostHappened: Math.round(hosted * 0.75),
    baseRate: 0.62,
    calls: Array.from({ length: 6 }, (_, index) => Math.min(0.97, Math.max(0.03, crowd / 100 + (index - 2.5) * 0.04))),
  });
  const need = Math.max(0, minGoing - going);
  return (
    <div className="grid items-center gap-10 lg:grid-cols-[1fr_1.1fr]">
      <div className="card flex flex-col items-center gap-4 p-8">
        <ChanceGauge value={forecast.probability} low={forecast.low} high={forecast.high} size={300} />
        <p className="text-center text-sm text-fog-300">{need === 0 ? "Minimum met. This one's on." : `${need} more ${need === 1 ? "person" : "people"} needed before RSVPs close.`}</p>
        <div className="grid w-full grid-cols-2 gap-2 text-xs">
          {forecast.workers.map((worker) => (
            <div key={worker.key} className="rounded-[12px] border border-ink-700 bg-ink-900/60 px-3 py-2">
              <p className="text-fog-400">{worker.label}</p>
              <p className="font-semibold text-fog-100">
                {Math.round(worker.probability * 100)}% <span className="font-normal text-fog-500">· {Math.round(worker.weight * 100)}% say</span>
              </p>
            </div>
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-6">
        <Slider label="People going" value={going} min={1} max={14} onChange={setGoing} format={(v) => String(v)} />
        <Slider label="Minimum to happen" value={minGoing} min={2} max={12} onChange={setMinGoing} format={(v) => String(v)} />
        <Slider label="Time until RSVPs close" value={hoursLeft} min={1} max={96} onChange={setHoursLeft} format={(v) => (v < 24 ? `${v}h` : `${Math.round(v / 24)}d`)} />
        <Slider label="What the crowd is calling" value={crowd} min={5} max={95} onChange={setCrowd} format={(v) => `${v}%`} />
        <Slider label="Host's past meetups" value={hosted} min={0} max={20} onChange={setHosted} format={(v) => String(v)} />
        <p className="text-sm text-fog-400">This is the real forecast the app runs on every plan. In the app, each model&apos;s say grows or shrinks with how well it called past meetups.</p>
      </div>
    </div>
  );
}
