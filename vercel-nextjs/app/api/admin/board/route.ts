import { NextRequest, NextResponse } from "next/server";
import {
  DEFAULT_BOARD_CONFIG,
  sanitizeBoardBox,
  type BoardBox,
  type BoardConfig,
} from "@/config/board";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { CONFIG_CHANNEL, getPusherServer } from "@/lib/pusher";
import { BOARD_CONFIG_KEY, redis } from "@/lib/redis";
import { validateStickerImageUrl } from "@/lib/stickers";

export async function GET() {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const stored = await redis.get<BoardConfig>(BOARD_CONFIG_KEY);
  return NextResponse.json({
    boardConfig: stored || DEFAULT_BOARD_CONFIG,
  });
}

export async function PUT(req: NextRequest) {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    imageUrl?: string;
    box?: Partial<BoardBox>;
  };

  const imageUrl =
    typeof body.imageUrl === "string" ? body.imageUrl.trim() : "";

  if (imageUrl.length > 0) {
    const check = validateStickerImageUrl(imageUrl);
    if (!check.valid) {
      return NextResponse.json(
        { error: check.error || "Invalid forehead image URL" },
        { status: 400 }
      );
    }
  }

  const boardConfig: BoardConfig = {
    imageUrl,
    box: sanitizeBoardBox(body.box || {}),
  };

  await redis.set(BOARD_CONFIG_KEY, boardConfig);
  try {
    await getPusherServer().trigger(CONFIG_CHANNEL, "board", { boardConfig });
  } catch {
    // Non-fatal
  }

  return NextResponse.json({ boardConfig });
}
