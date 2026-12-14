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
 * Default percentage coordinates for the 3x3 marker grid on /public/forehead.jpg.
 * Can be overridden permanently in /admin (stored in Redis under config:board).
 */
export const BOARD_BOX: BoardBox = {
  left: 24,
  top: 4,
  width: 52,
  height: 30,
};

export const DEFAULT_BOARD_CONFIG: BoardConfig = {
  imageUrl: "",
  box: BOARD_BOX,
};

export function sanitizeBoardBox(raw: Partial<BoardBox>): BoardBox {
  const clamp = (val: unknown, min: number, max: number, def: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return def;
    return Math.min(max, Math.max(min, Math.round(n * 10) / 10));
  };
  const left = clamp(raw.left, 0, 95, BOARD_BOX.left);
  const top = clamp(raw.top, 0, 95, BOARD_BOX.top);
  const width = clamp(raw.width, 5, 100 - left, BOARD_BOX.width);
  const height = clamp(raw.height, 5, 100 - top, BOARD_BOX.height);
  return { left, top, width, height };
}
