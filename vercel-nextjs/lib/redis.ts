import { Redis } from "@upstash/redis";

export const redis = Redis.fromEnv();

export const ROOM_IDLE_SECONDS = 600; // 10 minutes sliding inactivity window
export const STICKERS_KEY = "config:stickers";
export const MEMES_KEY = "config:memes";
export const THEME_KEY = "config:theme";
export const BOARD_CONFIG_KEY = "config:board";
export const ACTIVE_ROOMS_KEY = "rooms:active";

export function roomKey(id: string): string {
  return `room:${id.toUpperCase()}`;
}

export async function touchRoom(id: string): Promise<void> {
  await redis.expire(roomKey(id), ROOM_IDLE_SECONDS);
}
