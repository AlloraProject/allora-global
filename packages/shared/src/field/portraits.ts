/**
 * Portrait photographs published as avatars by randomuser.me.
 * The files are served from the web app at /portraits. Same file name, same face.
 */
export const PORTRAIT_FILES = [
  "w01.jpg",
  "w04.jpg",
  "w08.jpg",
  "w12.jpg",
  "w16.jpg",
  "w21.jpg",
  "w26.jpg",
  "w31.jpg",
  "w36.jpg",
  "w41.jpg",
  "w46.jpg",
  "w52.jpg",
  "w57.jpg",
  "w63.jpg",
  "w68.jpg",
  "w75.jpg",
  "w90.jpg",
  "m01.jpg",
  "m04.jpg",
  "m08.jpg",
  "m12.jpg",
  "m16.jpg",
  "m21.jpg",
  "m26.jpg",
  "m31.jpg",
  "m36.jpg",
  "m41.jpg",
  "m46.jpg",
  "m52.jpg",
  "m57.jpg",
  "m63.jpg",
  "m68.jpg",
  "m75.jpg",
] as const;

export type PortraitFile = (typeof PORTRAIT_FILES)[number];

const PORTRAIT_SET: ReadonlySet<string> = new Set(PORTRAIT_FILES);

export function isPortraitFile(value: string): value is PortraitFile {
  return PORTRAIT_SET.has(value);
}

export function portraitUrl(file: string): string {
  return `/portraits/${file}`;
}

/** Stable portrait for an account that has not chosen one. */
export function portraitFileForSeed(seed: string): PortraitFile {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
  return PORTRAIT_FILES[(hash >>> 0) % PORTRAIT_FILES.length]!;
}

export function resolvePortrait(seed: string, chosen: string | null | undefined): string {
  if (chosen && /^media:[0-9a-f-]{36}$/.test(chosen)) return `/api/media/${chosen.slice(6)}`;
  if (chosen && isPortraitFile(chosen)) return portraitUrl(chosen);
  return portraitUrl(portraitFileForSeed(seed));
}
