import { NextRequest, NextResponse } from "next/server";
import {
  checkWinner,
  normalizeGameState,
  type GameState,
  type Symbol as GameSymbol,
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
    index?: number;
  };

  const playerId = typeof body.playerId === "string" ? body.playerId.trim() : "";
  const index = body.index;

  if (
    typeof index !== "number" ||
    !Number.isInteger(index) ||
    index < 0 ||
    index > 8
  ) {
    return NextResponse.json(
      { error: "index must be an integer 0-8" },
      { status: 400 }
    );
  }

  const raw = await redis.get<GameState>(roomKey(id));
  if (!raw) {
    return NextResponse.json({ error: "Room not found" }, { status: 404 });
  }

  await touchRoom(id);
  const state = normalizeGameState(raw);

  if (!state.players.X || !state.players.O) {
    return NextResponse.json(
      { error: "Both seats must be filled before playing" },
      { status: 400 }
    );
  }

  if (state.winner !== null) {
    return NextResponse.json(
      { error: "Round already ended" },
      { status: 400 }
    );
  }

  if (state.players[state.turn] !== playerId) {
    return NextResponse.json({ error: "Not your turn" }, { status: 403 });
  }

  if (state.board[index] !== null) {
    return NextResponse.json(
      { error: "Cell is already occupied" },
      { status: 400 }
    );
  }

  const nextBoard = [...state.board];
  nextBoard[index] = state.turn;
  const winner = checkWinner(nextBoard);
  const nextTurn: GameSymbol = state.turn === "X" ? "O" : "X";
  const nextScores = { ...state.scores };
  if (winner === "X" || winner === "O") {
    nextScores[winner] += 1;
  }

  const nextState: GameState = {
    ...state,
    board: nextBoard,
    scores: nextScores,
    winner,
    turn: winner ? state.turn : nextTurn,
  };

  await redis.set(roomKey(id), nextState, { ex: ROOM_IDLE_SECONDS });
  await getPusherServer().trigger(roomChannel(id), "state", nextState);

  return NextResponse.json({ state: nextState });
}
