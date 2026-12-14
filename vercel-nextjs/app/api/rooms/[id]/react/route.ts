import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { normalizeGameState, type GameState, type Symbol as GameSymbol } from "@/lib/game";
import { getPusherServer, roomChannel } from "@/lib/pusher";
import { redis, roomKey, touchRoom } from "@/lib/redis";
import { getVisibleStickers } from "@/lib/stickers";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const id = params.id.toUpperCase();
  const body = (await req.json().catch(() => ({}))) as {
    playerId?: string;
    stickerId?: string;
  };
  const playerId = typeof body.playerId === "string" ? body.playerId.trim() : "";
  const stickerId =
    typeof body.stickerId === "string" ? body.stickerId.trim() : "";

  const raw = await redis.get<GameState>(roomKey(id));
  if (!raw) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  await touchRoom(id);
  const state = normalizeGameState(raw);

  let from: GameSymbol | null = null;
  if (state.players.X === playerId) from = "X";
  else if (state.players.O === playerId) from = "O";

  if (!from) {
    return NextResponse.json(
      { error: "Only seated players can send reactions" },
      { status: 403 }
    );
  }

  const visible = await getVisibleStickers();
  const sticker = visible.find((s) => s.id === stickerId);
  if (!sticker) {
    return NextResponse.json(
      { error: "Sticker is unavailable" },
      { status: 400 }
    );
  }

  const reaction = {
    from,
    stickerId: sticker.id,
    sticker,
    key: crypto.randomUUID(),
  };

  await getPusherServer().trigger(roomChannel(id), "reaction", reaction);
  return NextResponse.json({ ok: true, reaction });
}
