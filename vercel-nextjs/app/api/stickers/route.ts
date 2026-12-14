import { NextResponse } from "next/server";
import { getVisibleStickers } from "@/lib/stickers";

export const dynamic = "force-dynamic";

export async function GET() {
  const stickers = await getVisibleStickers();
  return NextResponse.json({ stickers });
}
