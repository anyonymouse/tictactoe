export interface BoardBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface BoardConfig {
  imageUrl: string;
  box: BoardBox;
}

/**
 * Default percentage coordinates of the 3x3 marker grid overlaid on the forehead photo.
 * Can be customized permanently from /admin.
 */
export const BOARD_BOX: BoardBox = {
  left: 24,
  top: 4,
  width: 52,
  height: 30,
};

export const FOREHEAD_IMAGE_SRC =
  "/src/assets/images/forehead_portrait_1797260662681.jpg";

export const DEFAULT_BOARD_CONFIG: BoardConfig = {
  imageUrl: "",
  box: {
    left: 26,
    top: 19,
    width: 48,
    height: 21,
  },
};
