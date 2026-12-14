import { NextRequest, NextResponse } from "next/server";
import { isAdminAuthenticated } from "@/lib/admin-auth";
import { CONFIG_CHANNEL, getPusherServer } from "@/lib/pusher";
import { STICKERS_KEY, redis } from "@/lib/redis";
import { clampRadius, getAllStickers, type Sticker } from "@/lib/stickers";

async function broadcastStickers(stickers: Sticker[]) {
  try {
    await getPusherServer().trigger(CONFIG_CHANNEL, "stickers", {
      stickers: stickers.filter((s) => !s.hidden),
    });
  } catch {
    // Non-fatal
  }
}

function moveItem<T>(list: T[], index: number, direction: "up" | "down"): T[] {
  const target = direction === "up" ? index - 1 : index + 1;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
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
    label?: string;
    radius?: number;
    move?: "up" | "down";
  };

  const stickers = await getAllStickers();
  const idx = stickers.findIndex((s) => s.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: "Sticker not found" }, { status: 404 });
  }

  let current = { ...stickers[idx] };
  if (typeof body.hidden === "boolean") {
    current.hidden = body.hidden;
  }
  if (typeof body.label === "string") {
    const trimmed = body.label.trim();
    if (!trimmed) {
      return NextResponse.json(
        { error: "Label cannot be empty" },
        { status: 400 }
      );
    }
    current.label = trimmed;
  }
  if (current.type === "image" && body.radius !== undefined) {
    current = { ...current, radius: clampRadius(body.radius, current.radius) };
  }

  let updated = [...stickers];
  updated[idx] = current;

  if (body.move === "up" || body.move === "down") {
    updated = moveItem(updated, idx, body.move);
  }

  await redis.set(STICKERS_KEY, updated);
  await broadcastStickers(updated);

  return NextResponse.json({ sticker: current, stickers: updated });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: { id: string } }
) {
  if (!isAdminAuthenticated()) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const id = params.id.trim();
  const stickers = await getAllStickers();
  const updated = stickers.filter((s) => s.id !== id);
  if (updated.length === stickers.length) {
    return NextResponse.json({ error: "Sticker not found" }, { status: 404 });
  }

  await redis.set(STICKERS_KEY, updated);
  await broadcastStickers(updated);

  return NextResponse.json({ stickers: updated });
}
