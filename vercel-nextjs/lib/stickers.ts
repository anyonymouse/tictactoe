import { STICKERS_KEY, redis } from "./redis";

export interface ImageSticker {
  id: string;
  type: "image";
  label: string;
  url: string;
  hidden: boolean;
  radius: number;
}

export interface EmojiSticker {
  id: string;
  type: "emoji";
  label?: string;
  value: string;
  hidden: boolean;
}

export type Sticker = ImageSticker | EmojiSticker;

export const SEED_STICKERS: Sticker[] = [
  { id: "laugh", type: "emoji", label: "Laugh", value: "😂", hidden: false },
  { id: "fire", type: "emoji", label: "Fire", value: "🔥", hidden: false },
  { id: "cry", type: "emoji", label: "Cry", value: "😭", hidden: false },
  { id: "huff", type: "emoji", label: "Huff", value: "😤", hidden: false },
  { id: "salute", type: "emoji", label: "Salute", value: "🫡", hidden: false },
];

const BLOCKED_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "0.0.0.0",
  "::1",
  "169.254.169.254",
]);

function isPrivateIp(host: string): boolean {
  return (
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^127\./.test(host)
  );
}

export function clampRadius(raw: unknown, fallback = 12): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(50, Math.max(0, Math.round(n)));
}

export function validateStickerImageUrl(rawUrl: string): {
  valid: boolean;
  error?: string;
} {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") {
      return { valid: false, error: "URL must use https://" };
    }
    const hostname = parsed.hostname.toLowerCase();
    if (BLOCKED_HOSTS.has(hostname) || isPrivateIp(hostname)) {
      return { valid: false, error: "Private or local URLs are not allowed" };
    }
    // Allows Vercel Blob (*.blob.vercel-storage.com), raw.githubusercontent.com, or any public https:// host
    return { valid: true };
  } catch {
    return { valid: false, error: "Invalid URL format" };
  }
}

export async function getAllStickers(): Promise<Sticker[]> {
  const existing = await redis.get<Sticker[]>(STICKERS_KEY);
  if (Array.isArray(existing) && existing.length > 0) {
    return existing;
  }
  await redis.set(STICKERS_KEY, SEED_STICKERS);
  return SEED_STICKERS;
}

export async function getVisibleStickers(): Promise<Sticker[]> {
  const all = await getAllStickers();
  return all.filter((s) => !s.hidden);
}
