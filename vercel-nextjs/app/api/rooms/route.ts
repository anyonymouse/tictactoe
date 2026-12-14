import crypto from "crypto";
import { NextResponse } from "next/server";
import { newGame } from "@/lib/game";
import {
  ACTIVE_ROOMS_KEY,
  ROOM_IDLE_SECONDS,
  redis,
  roomKey,
  touchRoom,
} from "@/lib/redis";

function generateRoomId(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(6);
  let id = "";
  for (let i = 0; i < 6; i++) {
    id += alphabet[bytes[i] % alphabet.length];
  }
  return id;
}

export async function POST() {
  let id = generateRoomId();
  while (await redis.exists(roomKey(id))) {
    id = generateRoomId();
  }

  const state = newGame(1);
  await redis.set(roomKey(id), state, { ex: ROOM_IDLE_SECONDS });
  await touchRoom(id);
  await redis.sadd(ACTIVE_ROOMS_KEY, id);

  return NextResponse.json({ id }, { status: 201 });
}
