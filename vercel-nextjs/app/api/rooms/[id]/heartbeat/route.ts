import { NextRequest, NextResponse } from "next/server";
import { normalizeGameState, pruneStale, type GameState } from "@/lib/game";
import { getPusherServer, roomChannel } from "@/lib/pusher";
import {
  ROOM_IDLE_SECONDS,
  redis,
  roomKey,
  touchRoom,
} from "@/lib/redis";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const id = params.id.toUpperCase();
  const body = (await req.json().catch(() => ({}))) as { playerId?: string };
  const playerId = typeof body.playerId === "string" ? body.playerId.trim() : "";

  const raw = await redis.get<GameState>(roomKey(id));
  if (!raw) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  await touchRoom(id);
  const now = Date.now();
  const state = normalizeGameState(raw);

  if (playerId) {
    if (state.players.X === playerId) {
      state.lastSeen.players.X = now;
    } else if (state.players.O === playerId) {
      state.lastSeen.players.O = now;
    } else if (playerId in state.spectators) {
      state.lastSeen.spectators[playerId] = now;
    }
  }

  const pruned = pruneStale(state, now);
  await redis.set(roomKey(id), state, { ex: ROOM_IDLE_SECONDS });

  if (pruned) {
    await getPusherServer().trigger(roomChannel(id), "state", state);
  }

  return NextResponse.json({ ok: true, state });
}
