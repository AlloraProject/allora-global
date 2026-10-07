/** Artwork shipped with the web app under /art. Keys are stored on profiles, groups and meetups. */
export const BANNERS = [
  { key: "aurora", label: "Aurora", src: "/art/banners/aurora.jpg" },
  { key: "ember", label: "Ember dusk", src: "/art/banners/ember.jpg" },
  { key: "topo", label: "Contours", src: "/art/banners/topo.jpg" },
  { key: "mountains", label: "Ridgelines", src: "/art/banners/mountains.jpg" },
  { key: "city", label: "City lights", src: "/art/banners/city.jpg" },
  { key: "ocean", label: "Night tide", src: "/art/banners/ocean.jpg" },
] as const;

export const COVERS = {
  boardgames: "/art/covers/boardgames.jpg",
  chess: "/art/covers/chess.jpg",
  yoga: "/art/covers/yoga.jpg",
  coding: "/art/covers/coding.jpg",
  music: "/art/covers/music.jpg",
  bookclub: "/art/covers/bookclub.jpg",
  photowalk: "/art/covers/photowalk.jpg",
  cooking: "/art/covers/cooking.jpg",
  cycling: "/art/covers/cycling.jpg",
  court: "/art/scenes/play.jpg",
  cafe: "/art/scenes/learn.jpg",
  sprint: "/art/scenes/work.jpg",
  potluck: "/art/scenes/social.jpg",
  makerspace: "/art/scenes/build.jpg",
  trail: "/art/scenes/outdoors.jpg",
  rooftop: "/art/scenes/rooftop.jpg",
  citynight: "/art/scenes/city-night.jpg",
} as const;

export type CoverKey = keyof typeof COVERS;
export type BannerKey = (typeof BANNERS)[number]["key"];

export const COVER_KEYS = Object.keys(COVERS) as CoverKey[];

const BANNER_SRC: ReadonlyMap<string, string> = new Map(BANNERS.map((banner) => [banner.key, banner.src]));

export function mediaUrl(id: string): string {
  return `/api/media/${id}`;
}

/** A stored image key is a preset name or `media:<id>` for an upload. */
export function imageSrc(key: string | null | undefined, fallback: string | null = null): string | null {
  if (!key) return fallback;
  if (key.startsWith("media:")) return mediaUrl(key.slice(6));
  if (key in COVERS) return COVERS[key as CoverKey];
  return BANNER_SRC.get(key) ?? fallback;
}

export function isImageKey(key: string): boolean {
  return key.startsWith("media:") ? /^media:[0-9a-f-]{36}$/.test(key) : key in COVERS || BANNER_SRC.has(key);
}

export const SCENES = {
  hero: "/art/scenes/rooftop.jpg",
  play: "/art/scenes/play.jpg",
  learn: "/art/scenes/learn.jpg",
  work: "/art/scenes/work.jpg",
  social: "/art/scenes/social.jpg",
  build: "/art/scenes/build.jpg",
  outdoors: "/art/scenes/outdoors.jpg",
  city: "/art/scenes/city-night.jpg",
} as const;

export const ILLUSTRATIONS = {
  trophy: "/art/3d/trophy.jpg",
  ticket: "/art/3d/ticket.jpg",
  dial: "/art/3d/dial.jpg",
  globe: "/art/3d/globe.jpg",
  shield: "/art/3d/shield.jpg",
} as const;

/** glTF models under /models, optimized with meshopt geometry and WebP textures. */
export const MODELS = {
  boombox: { src: "/models/boombox.glb", credit: "Boom Box by Microsoft, CC0 1.0" },
  bottle: { src: "/models/bottle.glb", credit: "Water Bottle by Microsoft, CC0 1.0" },
  lantern: { src: "/models/lantern.glb", credit: "Lantern by sbtron and Frank Galligan, CC0 1.0" },
  toycar: { src: "/models/toycar.glb", credit: "Toy Car by Guido Odendahl and Eric Chadwick, CC0 1.0" },
  sneaker: { src: "/models/sneaker.glb", credit: "Materials Variants Shoe by Shopify, CC BY 4.0" },
  watch: { src: "/models/watch.glb", credit: "Chronograph Watch by Eric Chadwick, CC BY 4.0" },
  avocado: { src: "/models/avocado.glb", credit: "Avocado by Microsoft, CC0 1.0" },
  camera: { src: "/models/camera.glb", credit: "Antique Camera by Maximilian Kamps, CC0 1.0" },
} as const;

export type ModelKey = keyof typeof MODELS;
