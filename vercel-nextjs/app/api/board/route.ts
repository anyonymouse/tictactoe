import { NextResponse } from "next/server";
import { DEFAULT_BOARD_CONFIG, type BoardConfig } from "@/config/board";
import { BOARD_CONFIG_KEY, redis } from "@/lib/redis";

export const dynamic = "force-dynamic";

export async function GET() {
  const stored = await redis.get<BoardConfig>(BOARD_CONFIG_KEY);
  return NextResponse.json({
    boardConfig: stored || DEFAULT_BOARD_CONFIG,
  });
}
