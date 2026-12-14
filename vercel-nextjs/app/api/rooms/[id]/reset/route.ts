import { NextRequest, NextResponse } from "next/server";
import {
  newGame,
  normalizeGameState,
  shuffleSeats,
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
  const body = (await req.json().catch(() => ({}))) as { playerId?: string };
  const playerId = typeof body.playerId === "string" ? body.playerId.trim() : "";

  const raw = await redis.get<GameState>(roomKey(id));
  if (!raw) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  await touchRoom(id);
  const state = normalizeGameState(raw);
  if (playerId !== state.players.X && playerId !== state.players.O) {
    return NextResponse.json(
      { error: "Only seated players can reset the round" },
      { status: 403 }
    );
  }

  const resetBase = newGame(
    state.round + 1,
    state.players,
    state.names,
    state.spectators,
    state.scores,
    state.lastSeen
  );
  const nextState = shuffleSeats(resetBase);

  await redis.set(roomKey(id), nextState, { ex: ROOM_IDLE_SECONDS });
  await getPusherServer().trigger(roomChannel(id), "state", nextState);

  return NextResponse.json({ state: nextState });
}
