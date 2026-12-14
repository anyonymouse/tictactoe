import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { CONFIG_CHANNEL, getPusherServer } from "@/lib/pusher";
import { STICKERS_KEY, redis } from "@/lib/redis";
import {
  clampRadius,
  getAllStickers,
  validateStickerImageUrl,
  type Sticker,
} from "@/lib/stickers";

async function broadcastStickers(stickers: Sticker[]) {
  try {
    await getPusherServer().trigger(CONFIG_CHANNEL, "stickers", {
      stickers: stickers.filter((s) => !s.hidden),
    });
  } catch {
    // Non-fatal
  }
}

export async function GET() {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const stickers = await getAllStickers();
  return NextResponse.json({ stickers });
}

export async function POST(req: NextRequest) {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    id?: string;
    type?: string;
    label?: string;
    value?: string;
    url?: string;
    radius?: number;
  };

  const id = typeof body.id === "string" ? body.id.trim() : "";
  const type = body.type === "emoji" ? "emoji" : "image";
  const label = typeof body.label === "string" ? body.label.trim() : "";

  if (!id || !/^[a-zA-Z0-9_-]{1,32}$/.test(id)) {
    return NextResponse.json(
      { error: "ID must be 1-32 alphanumeric, dash, or underscore characters" },
      { status: 400 }
    );
  }

  const stickers = await getAllStickers();
  if (stickers.some((s) => s.id.toLowerCase() === id.toLowerCase())) {
    return NextResponse.json(
      { error: `Sticker ID "${id}" already exists` },
      { status: 409 }
    );
  }

  let nextSticker: Sticker;

  if (type === "emoji") {
    const value = typeof body.value === "string" ? body.value.trim() : "";
    if (!value || value.length > 16) {
      return NextResponse.json(
        { error: "Emoji value is required" },
        { status: 400 }
      );
    }
    nextSticker = {
      id,
      type: "emoji",
      label: label || value,
      value,
      hidden: false,
    };
  } else {
    const url = typeof body.url === "string" ? body.url.trim() : "";
    if (!label) {
      return NextResponse.json(
        { error: "Label is required for image stickers" },
        { status: 400 }
      );
    }
    const urlCheck = validateStickerImageUrl(url);
    if (!urlCheck.valid) {
      return NextResponse.json(
        { error: urlCheck.error || "Invalid sticker URL" },
        { status: 400 }
      );
    }
    nextSticker = {
      id,
      type: "image",
      label,
      url,
      hidden: false,
      radius: clampRadius(body.radius, 12),
    };
  }

  const updated = [...stickers, nextSticker];
  await redis.set(STICKERS_KEY, updated);
  await broadcastStickers(updated);

  return NextResponse.json(
    { sticker: nextSticker, stickers: updated },
    { status: 201 }
  );
}
