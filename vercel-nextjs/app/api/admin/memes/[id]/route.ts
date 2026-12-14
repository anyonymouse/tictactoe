import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { getAllMemes, type MemeItem } from "@/lib/memes";
import { CONFIG_CHANNEL, getPusherServer } from "@/lib/pusher";
import { MEMES_KEY, redis } from "@/lib/redis";
import { clampRadius } from "@/lib/stickers";

async function broadcastMemes(memes: MemeItem[]) {
  try {
    await getPusherServer().trigger(CONFIG_CHANNEL, "memes", {
      memes: memes.filter((m) => !m.hidden),
    });
  } catch {
    // Non-fatal
  }
}

function moveCategoryItem(
  list: MemeItem[],
  id: string,
  direction: "up" | "down"
): MemeItem[] {
  const current = list.find((m) => m.id === id);
  if (!current) return list;
  const sameCategoryIndices = list
    .map((m, idx) => (m.category === current.category ? idx : -1))
    .filter((idx) => idx !== -1);
  const pos = sameCategoryIndices.indexOf(list.findIndex((m) => m.id === id));
  const swapPos = direction === "up" ? pos - 1 : pos + 1;
  if (swapPos < 0 || swapPos >= sameCategoryIndices.length) return list;

  const idxA = sameCategoryIndices[pos];
  const idxB = sameCategoryIndices[swapPos];
  const next = [...list];
  const temp = next[idxA];
  next[idxA] = next[idxB];
  next[idxB] = temp;
  return next;
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const id = params.id.trim();
  const body = (await req.json().catch(() => ({}))) as {
    hidden?: boolean;
    funnyText?: string;
    radius?: number;
    move?: "up" | "down";
  };

  const memes = await getAllMemes();
  const idx = memes.findIndex((m) => m.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: "Meme not found" }, { status: 404 });
  }

  const current = { ...memes[idx] };
  if (typeof body.hidden === "boolean") {
    current.hidden = body.hidden;
  }
  if (typeof body.funnyText === "string") {
    const trimmed = body.funnyText.trim();
    if (!trimmed) {
      return NextResponse.json(
        { error: "Caption cannot be empty" },
        { status: 400 }
      );
    }
    current.funnyText = trimmed;
  }
  if (body.radius !== undefined) {
    current.radius = clampRadius(body.radius, current.radius);
  }

  let updated = [...memes];
  updated[idx] = current;

  if (body.move === "up" || body.move === "down") {
    updated = moveCategoryItem(updated, id, body.move);
  }

  await redis.set(MEMES_KEY, updated);
  await broadcastMemes(updated);

  return NextResponse.json({ meme: current, memes: updated });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const id = params.id.trim();
  const memes = await getAllMemes();
  const updated = memes.filter((m) => m.id !== id);

  if (updated.length === memes.length) {
    return NextResponse.json({ error: "Meme not found" }, { status: 404 });
  }

  await redis.set(MEMES_KEY, updated);
  await broadcastMemes(updated);

  return NextResponse.json({ memes: updated });
}
