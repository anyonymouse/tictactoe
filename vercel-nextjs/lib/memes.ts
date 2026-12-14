import { MEMES_KEY, redis } from "./redis";
import { clampRadius } from "./stickers";

export type MemeCategory = "win" | "loss" | "draw";

export interface MemeItem {
  id: string;
  category: MemeCategory;
  imageUrl: string;
  funnyText: string;
  hidden: boolean;
  radius: number;
}

export const MEME_CATEGORIES: readonly MemeCategory[] = ["win", "loss", "draw"];

export const DEFAULT_MEME_TITLES: Record<MemeCategory, string> = {
  win: "YOU WON",
  loss: "YOU LOST",
  draw: "IT'S A DRAW",
};

export const DEFAULT_MEME_CAPTIONS: Record<MemeCategory, string> = {
  win: "Forehead claimed. Undefeated.",
  loss: "Outplayed on the forehead. Demand a rematch.",
  draw: "Deadlock. Run it back.",
};

export async function getAllMemes(): Promise<MemeItem[]> {
  const existing = await redis.get<MemeItem[]>(MEMES_KEY);
  if (!Array.isArray(existing)) {
    return [];
  }
  return existing.map((m) => ({
    ...m,
    radius: clampRadius(m.radius, 12),
  }));
}

export async function getVisibleMemes(
  category?: MemeCategory
): Promise<MemeItem[]> {
  const all = await getAllMemes();
  const visible = all.filter((m) => !m.hidden);
  if (!category) return visible;
  return visible.filter((m) => m.category === category);
}
