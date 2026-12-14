import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import type { GameState } from "@/lib/game";
import { ACTIVE_ROOMS_KEY, redis, roomKey } from "@/lib/redis";

export async function GET() {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const ids = (await redis.smembers<string[]>(ACTIVE_ROOMS_KEY)) || [];
  const rooms: Array<{
    id: string;
    round: number;
    turn: "X" | "O";
    winner: "X" | "O" | "draw" | null;
    hasX: boolean;
    hasO: boolean;
  }> = [];

  for (const id of ids) {
    const state = await redis.get<GameState>(roomKey(id));
    if (!state) {
      await redis.srem(ACTIVE_ROOMS_KEY, id);
      continue;
    }
    rooms.push({
      id,
      round: state.round,
      turn: state.turn,
      winner: state.winner,
      hasX: Boolean(state.players.X),
      hasO: Boolean(state.players.O),
    });
  }

  return NextResponse.json({ rooms });
}

export async function DELETE(req: NextRequest) {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const id = req.nextUrl.searchParams.get("id")?.trim().toUpperCase() || "";
  if (!id) {
    return NextResponse.json({ error: "Room id is required" }, { status: 400 });
  }

  await redis.del(roomKey(id));
  await redis.srem(ACTIVE_ROOMS_KEY, id);
  return NextResponse.json({ ok: true });
}
