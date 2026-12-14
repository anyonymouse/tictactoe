import { NextRequest, NextResponse } from "next/server";
import { DEFAULT_THEME_ID, THEMES } from "@/config/themes";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { CONFIG_CHANNEL, getPusherServer } from "@/lib/pusher";
import { THEME_KEY, redis } from "@/lib/redis";

export async function GET() {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const themeId = (await redis.get<string>(THEME_KEY)) || DEFAULT_THEME_ID;
  return NextResponse.json({ themeId });
}

export async function PUT(req: NextRequest) {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as { themeId?: string };
  const themeId = typeof body.themeId === "string" ? body.themeId.trim() : "";

  if (!THEMES.some((t) => t.id === themeId)) {
    return NextResponse.json({ error: "Invalid themeId" }, { status: 400 });
  }

  await redis.set(THEME_KEY, themeId);
  try {
    await getPusherServer().trigger(CONFIG_CHANNEL, "theme", { themeId });
  } catch {
    // Non-fatal
  }

  return NextResponse.json({ themeId });
}
