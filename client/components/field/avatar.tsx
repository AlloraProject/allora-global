import clsx from "clsx";

/** Illustrated portrait from a name. Same seed, same face. Not a photograph and not a generated image. */
export function Portrait({ seed, className }: { seed: string; className?: string }) {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  const n = (shift: number) => (hash >>> shift) & 0xff;
  const skin = ["#f6e3cf", "#e7c3a0", "#c98a5a", "#8d5a3c", "#5c3317"][n(0) % 5]!;
  const hair = ["#1c1917", "#4a3428", "#8a5a2b", "#d7a15e", "#c2412d", "#1e3a5f"][n(3) % 6]!;
  const shirt = ["#1f6f62", "#24527a", "#8a4b2f", "#3f4c7a", "#6b3f66"][n(5) % 5]!;
  const bangs = n(1) % 2 === 0;
  return (
    <svg viewBox="0 0 64 64" className={clsx("size-10 shrink-0 rounded-full bg-ink-800", className)} aria-hidden="true">
      <circle cx="32" cy="32" r="32" fill="#10182a" />
      <circle cx="32" cy="40" r="18" fill={shirt} />
      <circle cx="32" cy="28" r="12" fill={skin} />
      <path d={bangs ? "M20 26 C22 14 42 14 44 26 C40 18 24 18 20 26" : "M20 24 C18 12 46 12 44 26 L40 20 C36 14 28 14 24 20 Z"} fill={hair} />
      <circle cx="27.5" cy="28" r="1.3" fill="#1a120c" />
      <circle cx="36.5" cy="28" r="1.3" fill="#1a120c" />
      <path d="M28 33.5 Q32 36 36 33.5" fill="none" stroke="#6b3b2a" strokeWidth="1.1" strokeLinecap="round" />
    </svg>
  );
}
