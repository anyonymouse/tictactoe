export interface ResultMeme {
  src: string;
  caption: string;
}

export interface MemeCollection {
  win: ResultMeme[];
  lose: ResultMeme[];
  draw: ResultMeme[];
}

export const MEMES: MemeCollection = {
  win: [
    {
      src: "/memes/win-1.jpg",
      caption: "Forehead claimed. Bindi glow undefeated.",
    },
    {
      src: "/memes/win-2.jpg",
      caption: "Three in a row right between the eyebrows.",
    },
  ],
  lose: [
    {
      src: "/memes/lose-1.jpg",
      caption: "Outplayed on your own forehead. Demand a rematch.",
    },
    {
      src: "/memes/lose-2.jpg",
      caption: "That diagonal sneak attack hurt.",
    },
  ],
  draw: [
    {
      src: "/memes/draw-1.jpg",
      caption: "Deadlock. Nobody gets the forehead crown yet.",
    },
    {
      src: "/memes/draw-2.jpg",
      caption: "Pure mind games. Run it back.",
    },
  ],
};
