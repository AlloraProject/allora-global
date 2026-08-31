"use client";

import { useEffect, useState, type RefObject } from "react";

let webglSupport: boolean | undefined;

function detectWebgl(): boolean {
  if (webglSupport !== undefined) return webglSupport;
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    webglSupport = Boolean(gl);
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    webglSupport = false;
  }
  return webglSupport;
}

/** WebGL availability and reduced-motion preference, resolved on the client only. */
export function useRenderSupport(): { ready: boolean; webgl: boolean; reducedMotion: boolean } {
  const [state, setState] = useState({ ready: false, webgl: false, reducedMotion: false });
  useEffect(() => {
    const webgl = detectWebgl();
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setState({ ready: true, webgl, reducedMotion: media.matches });
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  return state;
}

/** True while the element is on screen, so scenes can stop rendering frames when scrolled away. */
export function useInView(ref: RefObject<Element | null>): boolean {
  const [inView, setInView] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => setInView(Boolean(entry?.isIntersecting)), { rootMargin: "120px" });
    observer.observe(el);
    return () => observer.disconnect();
  }, [ref]);
  return inView;
}

export const MODE_HEX: Record<string, string> = {
  work: "#5ea9ff",
  play: "#a5e43a",
  learn: "#f4c454",
  social: "#ff7d93",
  build: "#b897ff",
};

export function axialToWorld(q: number, r: number, size: number): [number, number] {
  return [size * Math.sqrt(3) * (q + r / 2), size * 1.5 * r];
}
