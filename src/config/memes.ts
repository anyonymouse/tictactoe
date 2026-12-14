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
      src: "/src/assets/images/meme_win_celebration_1797260662852.jpg",
      caption: "Forehead claimed. Bindi glow undefeated.",
    },
    {
      src: "/src/assets/images/meme_win_celebration_1797260662852.jpg",
      caption: "Three in a row right between the eyebrows.",
    },
  ],
  lose: [
    {
      src: "/src/assets/images/meme_lose_shocked_1797260663790.jpg",
      caption: "Outplayed on your own forehead. Demand a rematch.",
    },
    {
      src: "/src/assets/images/meme_lose_shocked_1797260663790.jpg",
      caption: "That diagonal sneak attack hurt.",
    },
  ],
  draw: [
    {
      src: "/src/assets/images/meme_draw_stare_1797260663450.jpg",
      caption: "Deadlock. Nobody gets the forehead crown yet.",
    },
    {
      src: "/src/assets/images/meme_draw_stare_1797260663450.jpg",
      caption: "Pure mind games. Run it back.",
    },
  ],
};
