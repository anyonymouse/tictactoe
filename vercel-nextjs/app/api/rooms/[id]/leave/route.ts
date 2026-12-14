import { NextRequest, NextResponse } from "next/server";
import {
  freeSeat,
  normalizeGameState,
  pruneStale,
  type GameState,
} from "@/lib/game";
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
  const rawText = await req.text().catch(() => "");
  let body: { playerId?: string } = {};
  try {
    body = JSON.parse(rawText) as { playerId?: string };
  } catch {
    body = {};
  }

  const playerId = typeof body.playerId === "string" ? body.playerId.trim() : "";

  const raw = await redis.get<GameState>(roomKey(id));
  if (!raw) {
    return NextResponse.json({ ok: true });
  }

  await touchRoom(id);
  const state = normalizeGameState(raw);
  let changed = pruneStale(state);

  if (playerId) {
    if (state.players.X === playerId) {
      freeSeat(state, "X");
      changed = true;
    } else if (state.players.O === playerId) {
      freeSeat(state, "O");
      changed = true;
    } else if (playerId in state.spectators) {
      delete state.spectators[playerId];
      delete state.lastSeen.spectators[playerId];
      changed = true;
    }
  }

  await redis.set(roomKey(id), state, { ex: ROOM_IDLE_SECONDS });
  if (changed) {
    await getPusherServer().trigger(roomChannel(id), "state", state);
  }

  return NextResponse.json({ ok: true, state });
}
