import { NextResponse } from "next/server";
import { DEFAULT_THEME_ID } from "@/config/themes";
import { THEME_KEY, redis } from "@/lib/redis";

export const dynamic = "force-dynamic";

export async function GET() {
  const themeId = (await redis.get<string>(THEME_KEY)) || DEFAULT_THEME_ID;
  return NextResponse.json({ themeId });
}
