"use client";

import clsx from "clsx";
import { Check, ImagePlus } from "lucide-react";
import { useRef, useState } from "react";
import { BANNERS, COVERS, imageSrc } from "@allora-global/shared/social";
import { uploadImage } from "@/lib/image";
import { errorMessage } from "@/lib/api";
import { Spinner } from "@/components/ui/button";

type Kind = "banner" | "cover" | "avatar";

function presets(kind: Kind): Array<{ key: string; src: string; label: string }> {
  if (kind === "banner") return BANNERS.map((banner) => ({ key: banner.key, src: banner.src, label: `${banner.label} banner` }));
  if (kind === "cover") return Object.entries(COVERS).map(([key, src]) => ({ key, src, label: `${key} cover` }));
  // A profile photo is the member's own upload. Nobody is handed a picture of a stranger.
  return [];
}

/** Pick a preset image or upload your own. Stores the key (`media:<id>` for uploads). */
export function ImagePicker({ kind, value, onChange, label }: { kind: Kind; value: string | null; onChange: (key: string | null) => void; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const items = presets(kind);
  const uploaded = value?.startsWith("media:") ? imageSrc(value) : null;
  async function upload(file: File) {
    setBusy(true);
    setError(null);
    try {
      const result = await uploadImage(file, kind);
      onChange(result.key);
    } catch (problem) {
      setError(errorMessage(problem));
    } finally {
      setBusy(false);
    }
  }
  const round = kind === "avatar";
  return (
    <div>
      <p className="mb-2 text-xs font-medium text-fog-200">{label}</p>
      <div className={clsx("grid gap-2", round ? "grid-cols-6 sm:grid-cols-9 lg:grid-cols-12" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4")}>
        {round && (
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-pressed={!value}
            aria-label="Use your initials"
            className={clsx("grid aspect-square place-items-center rounded-full border-2 bg-ink-800 font-display text-lg text-fog-200", !value ? "border-accent" : "border-transparent opacity-80 hover:opacity-100")}
          >
            Aa
          </button>
        )}
        <button
          type="button"
          onClick={() => input.current?.click()}
          className={clsx(
            "relative grid place-items-center overflow-hidden border-2 border-dashed border-ink-500 bg-ink-850 text-fog-300 transition-colors hover:border-signal-400 hover:text-signal-200",
            round ? "aspect-square rounded-full" : "aspect-[16/9] rounded-[12px]",
          )}
          aria-label="Upload your own image"
        >
          {uploaded ? <img src={uploaded} alt="" className="absolute inset-0 size-full object-cover" /> : busy ? <Spinner /> : <ImagePlus className="size-5" />}
          {uploaded && value?.startsWith("media:") && <Check className="absolute right-1 top-1 size-4 rounded-full bg-signal-400 p-0.5 text-ink-950" />}
        </button>
        {items.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => onChange(item.key)}
            aria-pressed={value === item.key}
            aria-label={item.label}
            className={clsx(
              "relative overflow-hidden border-2 transition-all",
              round ? "aspect-square rounded-full" : "aspect-[16/9] rounded-[12px]",
              value === item.key ? "border-signal-400 shadow-[0_0_0_3px_rgb(111_240_211/0.2)]" : "border-transparent opacity-85 hover:opacity-100",
            )}
          >
            <img src={item.src} alt="" loading="lazy" className="size-full object-cover" />
            {value === item.key && <Check className="absolute right-1 top-1 size-4 rounded-full bg-signal-400 p-0.5 text-ink-950" />}
          </button>
        ))}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
          event.target.value = "";
        }}
      />
      {error && <p className="mt-2 text-xs text-bad">{error}</p>}
    </div>
  );
}
