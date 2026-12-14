import { NextRequest, NextResponse } from "next/server";
import {
  normalizeGameState,
  pruneStale,
  sanitizeDisplayName,
  type GameState,
  type Symbol as GameSymbol,
} from "@/lib/game";
import { getPusherServer, roomChannel } from "@/lib/pusher";
import {
  ACTIVE_ROOMS_KEY,
  ROOM_IDLE_SECONDS,
  redis,
  roomKey,
  touchRoom,
} from "@/lib/redis";

export async function GET(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  const id = params.id.toUpperCase();
  const raw = await redis.get<GameState>(roomKey(id));
  if (!raw) {
    await redis.srem(ACTIVE_ROOMS_KEY, id);
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  await touchRoom(id);
  const state = normalizeGameState(raw);
  if (pruneStale(state)) {
    await redis.set(roomKey(id), state, { ex: ROOM_IDLE_SECONDS });
    await getPusherServer().trigger(roomChannel(id), "state", state);
  }

  return NextResponse.json({ id, state });
}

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

  const raw = await redis.get<GameState>(roomKey(id));
  if (!raw) {
    await redis.srem(ACTIVE_ROOMS_KEY, id);
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  await touchRoom(id);
  const now = Date.now();
  const state = normalizeGameState(raw);
  const validName = sanitizeDisplayName(body.name);

  let role: GameSymbol | "spectator" = "spectator";
  let changed = pruneStale(state, now);

  if (state.players.X === playerId) {
    role = "X";
    state.lastSeen.players.X = now;
    if (validName && state.names.X !== validName) {
      state.names.X = validName;
      changed = true;
    }
    if (playerId in state.spectators) {
      delete state.spectators[playerId];
      delete state.lastSeen.spectators[playerId];
      changed = true;
    }
  } else if (state.players.O === playerId) {
    role = "O";
    state.lastSeen.players.O = now;
    if (validName && state.names.O !== validName) {
      state.names.O = validName;
      changed = true;
    }
    if (playerId in state.spectators) {
      delete state.spectators[playerId];
      delete state.lastSeen.spectators[playerId];
      changed = true;
    }
  } else if (state.players.X === null) {
    state.players.X = playerId;
    state.names.X = validName;
    state.lastSeen.players.X = now;
    state.scores = { X: 0, O: 0 };
    if (playerId in state.spectators) {
      delete state.spectators[playerId];
      delete state.lastSeen.spectators[playerId];
    }
    role = "X";
    changed = true;
  } else if (state.players.O === null) {
    state.players.O = playerId;
    state.names.O = validName;
    state.lastSeen.players.O = now;
    state.scores = { X: 0, O: 0 };
    if (playerId in state.spectators) {
      delete state.spectators[playerId];
      delete state.lastSeen.spectators[playerId];
    }
    role = "O";
    changed = true;
  } else {
    role = "spectator";
    const display = validName || state.spectators[playerId] || "Spectator";
    if (state.spectators[playerId] !== display) {
      state.spectators[playerId] = display;
      changed = true;
    }
    state.lastSeen.spectators[playerId] = now;
  }

  await redis.set(roomKey(id), state, { ex: ROOM_IDLE_SECONDS });
  if (changed) {
    await getPusherServer().trigger(roomChannel(id), "state", state);
  }

  return NextResponse.json({ id, role, state });
}
