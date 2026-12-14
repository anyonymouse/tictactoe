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
  win: "Forehead claimed. Bindi glow undefeated.",
  loss: "Outplayed on your own forehead. Demand a rematch.",
  draw: "Deadlock. Nobody gets the forehead crown yet.",
};

export const SEED_MEMES: MemeItem[] = [
  {
    id: "win-default-1",
    category: "win",
    imageUrl: "/src/assets/images/meme_win_celebration_1797260662852.jpg",
    funnyText: "Three in a row right between the eyebrows.",
    hidden: false,
    radius: 12,
  },
  {
    id: "loss-default-1",
    category: "loss",
    imageUrl: "/src/assets/images/meme_lose_shocked_1797260663790.jpg",
    funnyText: "That diagonal sneak attack hurt.",
    hidden: false,
    radius: 12,
  },
];
