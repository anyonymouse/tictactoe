import { NextRequest, NextResponse } from "next/server";
import {
  MEME_CATEGORIES,
  getVisibleMemes,
  type MemeCategory,
} from "@/lib/memes";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const rawCategory = req.nextUrl.searchParams.get("category")?.trim().toLowerCase();
  const category =
    rawCategory && (MEME_CATEGORIES as readonly string[]).includes(rawCategory)
      ? (rawCategory as MemeCategory)
      : undefined;

  const memes = await getVisibleMemes(category);
  return NextResponse.json({ memes });
}
