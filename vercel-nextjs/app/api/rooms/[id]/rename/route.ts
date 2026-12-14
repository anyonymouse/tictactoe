import { NextRequest, NextResponse } from "next/server";
import {
  normalizeGameState,
  pruneStale,
  sanitizeDisplayName,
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
  const body = (await req.json().catch(() => ({}))) as {
    playerId?: string;
    name?: string;
  };

  const playerId = typeof body.playerId === "string" ? body.playerId.trim() : "";
  if (!playerId) {
    return NextResponse.json(
      { error: "playerId is required" },
      { status: 400 }
    );
  }

  const validName = sanitizeDisplayName(body.name);
  if (!validName) {
    return NextResponse.json(
      { error: "Display name must be 2 to 16 characters and cannot be empty" },
      { status: 400 }
    );
  }

  const raw = await redis.get<GameState>(roomKey(id));
  if (!raw) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  await touchRoom(id);
  const now = Date.now();
  const state = normalizeGameState(raw);
  pruneStale(state, now);

  if (state.players.X === playerId) {
    state.names.X = validName;
    state.lastSeen.players.X = now;
  } else if (state.players.O === playerId) {
    state.names.O = validName;
    state.lastSeen.players.O = now;
  } else {
    state.spectators[playerId] = validName;
    state.lastSeen.spectators[playerId] = now;
  }

  await redis.set(roomKey(id), state, { ex: ROOM_IDLE_SECONDS });
  await getPusherServer().trigger(roomChannel(id), "state", state);

  return NextResponse.json({ state });
}
