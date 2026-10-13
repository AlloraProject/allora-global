import { and, count, eq, gte } from "drizzle-orm";
import type { DbExecutor } from "../../platform/db/client";
import { media, type MediaKind } from "../../platform/db/schema";
import { errors } from "../../platform/errors";
import { uuidv7 } from "../../platform/ids";

const MAX_BYTES = 1_500_000;
const DAILY_LIMIT = 40;
const MIMES = ["image/jpeg", "image/png", "image/webp"] as const;
type Mime = (typeof MIMES)[number];

function pngSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 24 || bytes.readUInt32BE(0) !== 0x89504e47 || bytes.toString("ascii", 12, 16) !== "IHDR") return null;
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function jpegSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1]!;
    const length = bytes.readUInt16BE(offset + 2);
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: bytes.readUInt16BE(offset + 5), width: bytes.readUInt16BE(offset + 7) };
    }
    offset += 2 + length;
  }
  return null;
}

function webpSize(bytes: Buffer): { width: number; height: number } | null {
  if (bytes.length < 30 || bytes.toString("ascii", 0, 4) !== "RIFF" || bytes.toString("ascii", 8, 12) !== "WEBP") return null;
  const chunk = bytes.toString("ascii", 12, 16);
  if (chunk === "VP8 ") return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  if (chunk === "VP8L") {
    const bits = bytes.readUInt32LE(21);
    return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === "VP8X") return { width: 1 + bytes.readUIntLE(24, 3), height: 1 + bytes.readUIntLE(27, 3) };
  return null;
}

/** Decode a data URL and confirm the bytes are the image type they claim to be. */
export function decodeImage(dataUrl: string): { mime: Mime; bytes: Buffer; width: number; height: number } {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw errors.validation("Upload a JPEG, PNG or WebP image");
  const mime = match[1] as Mime;
  const bytes = Buffer.from(match[2]!, "base64");
  if (bytes.length === 0 || bytes.length > MAX_BYTES) throw errors.validation("Images must be smaller than 1.5 MB");
  const size = mime === "image/png" ? pngSize(bytes) : mime === "image/jpeg" ? jpegSize(bytes) : webpSize(bytes);
  if (!size || size.width < 32 || size.height < 32 || size.width > 4096 || size.height > 4096) throw errors.validation("That file is not a readable image");
  return { mime, bytes, ...size };
}

export async function saveUpload(db: DbExecutor, ownerId: string, kind: MediaKind, dataUrl: string, now: Date) {
  const image = decodeImage(dataUrl);
  const [today] = await db
    .select({ value: count() })
    .from(media)
    .where(and(eq(media.ownerId, ownerId), gte(media.createdAt, new Date(now.getTime() - 86_400_000))));
  if (Number(today?.value ?? 0) >= DAILY_LIMIT) throw errors.conflict("UPLOAD_LIMIT", "You reached today's upload limit");
  const id = uuidv7(now.getTime());
  await db.insert(media).values({
    id,
    ownerId,
    kind,
    mime: image.mime,
    data: image.bytes.toString("base64"),
    width: image.width,
    height: image.height,
    bytes: image.bytes.length,
    createdAt: now,
  });
  return { id, key: `media:${id}`, url: `/api/media/${id}`, width: image.width, height: image.height };
}

export async function readUpload(db: DbExecutor, id: string): Promise<{ mime: string; bytes: Buffer } | null> {
  const [row] = await db.select({ mime: media.mime, data: media.data }).from(media).where(eq(media.id, id)).limit(1);
  return row ? { mime: row.mime, bytes: Buffer.from(row.data, "base64") } : null;
}
