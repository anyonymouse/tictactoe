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

export function validateStickerImageUrl(
  rawUrl: string,
  options?: { allowLocalUploads?: boolean; allowBundledAssets?: boolean }
): {
  valid: boolean;
  error?: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, error: "Image URL is required" };
  }

  if (
    options?.allowLocalUploads &&
    /^\/uploads\/[a-zA-Z0-9._-]+$/.test(trimmed)
  ) {
    return { valid: true };
  }

  if (
    options?.allowBundledAssets &&
    /^\/src\/assets\/images\/[a-zA-Z0-9._-]+$/.test(trimmed)
  ) {
    return { valid: true };
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") {
      return { valid: false, error: "URL must start with https://" };
    }
    const hostname = parsed.hostname.toLowerCase();
    if (BLOCKED_HOSTS.has(hostname) || isPrivateIp(hostname)) {
      return { valid: false, error: "Private or local URLs are not allowed" };
    }
    return { valid: true };
  } catch {
    return { valid: false, error: "Invalid URL format" };
  }
}
