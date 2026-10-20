"use client";

import { api } from "./api";

export interface UploadResult {
  id: string;
  key: string;
  url: string;
  width: number;
  height: number;
}

const LIMITS = {
  avatar: { width: 640, height: 640, square: true },
  banner: { width: 1800, height: 700, square: false },
  cover: { width: 1600, height: 1000, square: false },
} as const;

function load(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file could not be read as an image"));
    };
    image.src = url;
  });
}

/** Resize in the browser so uploads stay small; avatars are cropped to a centered square. */
export async function prepareImage(file: File, kind: keyof typeof LIMITS): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file");
  const image = await load(file);
  const limit = LIMITS[kind];
  let sx = 0;
  let sy = 0;
  let sw = image.naturalWidth;
  let sh = image.naturalHeight;
  if (limit.square) {
    const side = Math.min(sw, sh);
    sx = (sw - side) / 2;
    sy = (sh - side) / 2;
    sw = side;
    sh = side;
  }
  const scale = Math.min(1, limit.width / sw, limit.height / sh);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(32, Math.round(sw * scale));
  canvas.height = Math.max(32, Math.round(sh * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot resize images");
  context.imageSmoothingQuality = "high";
  context.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  let quality = 0.86;
  let dataUrl = canvas.toDataURL("image/jpeg", quality);
  while (dataUrl.length > 1_900_000 && quality > 0.4) {
    quality -= 0.12;
    dataUrl = canvas.toDataURL("image/jpeg", quality);
  }
  return dataUrl;
}

export async function uploadImage(file: File, kind: keyof typeof LIMITS): Promise<UploadResult> {
  const dataUrl = await prepareImage(file, kind);
  return api<UploadResult>("/api/media", { method: "POST", body: { kind, dataUrl } });
}
