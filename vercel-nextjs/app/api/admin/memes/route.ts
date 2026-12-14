import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import {
  MEME_CATEGORIES,
  getAllMemes,
  type MemeCategory,
  type MemeItem,
} from "@/lib/memes";
import { CONFIG_CHANNEL, getPusherServer } from "@/lib/pusher";
import { MEMES_KEY, redis } from "@/lib/redis";
import { clampRadius, validateStickerImageUrl } from "@/lib/stickers";

async function broadcastMemes(memes: MemeItem[]) {
  try {
    await getPusherServer().trigger(CONFIG_CHANNEL, "memes", {
      memes: memes.filter((m) => !m.hidden),
    });
  } catch {
    // Non-fatal
  }
}

export async function GET(req: NextRequest) {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const all = await getAllMemes();
  const cat = req.nextUrl.searchParams.get("category")?.trim().toLowerCase();
  const memes =
    cat && (MEME_CATEGORIES as readonly string[]).includes(cat)
      ? all.filter((m) => m.category === cat)
      : all;
  return NextResponse.json({ memes });
}

export async function POST(req: NextRequest) {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    id?: string;
    category?: string;
    imageUrl?: string;
    funnyText?: string;
    radius?: number;
  };

  const id = typeof body.id === "string" ? body.id.trim() : "";
  const category =
    typeof body.category === "string" ? body.category.trim().toLowerCase() : "";
  const imageUrl =
    typeof body.imageUrl === "string" ? body.imageUrl.trim() : "";
  const funnyText =
    typeof body.funnyText === "string" ? body.funnyText.trim() : "";

  if (!id || !/^[a-zA-Z0-9_-]{1,40}$/.test(id)) {
    return NextResponse.json(
      { error: "ID must be 1-40 alphanumeric, dash, or underscore characters" },
      { status: 400 }
    );
  }

  if (!(MEME_CATEGORIES as readonly string[]).includes(category)) {
    return NextResponse.json(
      { error: "Category must be win, loss, or draw" },
      { status: 400 }
    );
  }

  if (!funnyText) {
    return NextResponse.json(
      { error: "Caption (funnyText) is required" },
      { status: 400 }
    );
  }

  const check = validateStickerImageUrl(imageUrl);
  if (!check.valid) {
    return NextResponse.json(
      { error: check.error || "Invalid meme image URL" },
      { status: 400 }
    );
  }

  const memes = await getAllMemes();
  if (memes.some((m) => m.id.toLowerCase() === id.toLowerCase())) {
    return NextResponse.json(
      { error: `Meme ID "${id}" already exists` },
      { status: 409 }
    );
  }

  const nextMeme: MemeItem = {
    id,
    category: category as MemeCategory,
    imageUrl,
    funnyText,
    hidden: false,
    radius: clampRadius(body.radius, 12),
  };

  const updated = [...memes, nextMeme];
  await redis.set(MEMES_KEY, updated);
  await broadcastMemes(updated);

  return NextResponse.json({ meme: nextMeme, memes: updated }, { status: 201 });
}
