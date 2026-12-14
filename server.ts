import crypto from "crypto";
import fs from "fs";
import path from "path";
import express, { type NextFunction, type Request, type Response } from "express";
import multer from "multer";
import { createServer as createViteServer } from "vite";
import {
  DEFAULT_BOARD_CONFIG,
  type BoardBox,
  type BoardConfig,
} from "./src/config/board.ts";
import { DEFAULT_THEME_ID, THEMES } from "./src/config/themes.ts";
import {
  checkWinner,
  freeSeat,
  newGame,
  pruneStale,
  sanitizeDisplayName,
  shuffleSeats,
  type GameState,
  type Symbol as GameSymbol,
} from "./src/lib/game.ts";
import {
  MEME_CATEGORIES,
  SEED_MEMES,
  type MemeCategory,
  type MemeItem,
} from "./src/lib/memes.ts";
import {
  SEED_STICKERS,
  clampRadius,
  validateStickerImageUrl,
  type Sticker,
} from "./src/lib/stickers.ts";

const PORT = Number(process.env.PORT) || 3000;
const ROOM_IDLE_SECONDS = 600; // 10 minutes sliding inactivity window
const ROOM_IDLE_MS = ROOM_IDLE_SECONDS * 1000;
const ADMIN_SESSION_SECONDS = 60 * 60 * 24;
const ADMIN_COOKIE_NAME = "xo_admin_session";
const ADMIN_SECRET =
  process.env.ADMIN_SECRET && process.env.ADMIN_SECRET.length >= 16
    ? process.env.ADMIN_SECRET
    : crypto.randomBytes(32).toString("hex");

const DATA_DIR = path.resolve(process.cwd(), ".data");
const UPLOADS_DIR = path.join(DATA_DIR, "uploads");
const CONFIG_FILE = path.join(DATA_DIR, "app-config.json");

const ALLOWED_IMAGE_MIMES: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/jpg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
};

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
});

interface RoomRecord {
  id: string;
  state: GameState;
  createdAt: number;
  expiresAt: number;
}

interface AdminClaimHash {
  salt: string;
  hash: string;
}

interface PersistedAppConfig {
  stickers: Sticker[];
  memes: MemeItem[];
  defaultThemeId: string;
  boardConfig: BoardConfig;
  claimedAdminHash: AdminClaimHash | null;
}

function loadPersistedConfig(): PersistedAppConfig {
  const fallback: PersistedAppConfig = {
    stickers: SEED_STICKERS.map((s) => ({ ...s })),
    memes: SEED_MEMES.map((m) => ({ ...m })),
    defaultThemeId: DEFAULT_THEME_ID,
    boardConfig: {
      imageUrl: DEFAULT_BOARD_CONFIG.imageUrl,
      box: { ...DEFAULT_BOARD_CONFIG.box },
    },
    claimedAdminHash: null,
  };

  try {
    if (!fs.existsSync(CONFIG_FILE)) return fallback;
    const raw = fs.readFileSync(CONFIG_FILE, "utf8");
    const parsed = JSON.parse(raw) as Partial<PersistedAppConfig>;
    return {
      stickers:
        Array.isArray(parsed.stickers) && parsed.stickers.length > 0
          ? parsed.stickers.map((s) =>
              s.type === "emoji"
                ? s
                : { ...s, radius: clampRadius((s as { radius?: unknown }).radius, 12) }
            )
          : fallback.stickers,
      memes: Array.isArray(parsed.memes)
        ? parsed.memes.map((m) => ({
            ...m,
            radius: clampRadius(m.radius, 12),
          }))
        : fallback.memes,
      defaultThemeId:
        typeof parsed.defaultThemeId === "string" &&
        THEMES.some((t) => t.id === parsed.defaultThemeId)
          ? parsed.defaultThemeId
          : fallback.defaultThemeId,
      boardConfig:
        parsed.boardConfig &&
        typeof parsed.boardConfig === "object" &&
        parsed.boardConfig.box
          ? {
              imageUrl:
                typeof parsed.boardConfig.imageUrl === "string"
                  ? parsed.boardConfig.imageUrl
                  : "",
              box: sanitizeBoardBox(parsed.boardConfig.box),
            }
          : fallback.boardConfig,
      claimedAdminHash: parsed.claimedAdminHash ?? null,
    };
  } catch {
    return fallback;
  }
}

function savePersistedConfig(data: PersistedAppConfig): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(CONFIG_FILE, JSON.stringify(data, null, 2), "utf8");
  } catch (err) {
    console.error("Failed to persist app config:", err);
  }
}

function sanitizeBoardBox(raw: Partial<BoardBox>): BoardBox {
  const clamp = (val: unknown, min: number, max: number, def: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return def;
    return Math.min(max, Math.max(min, Math.round(n * 10) / 10));
  };
  const left = clamp(raw.left, 0, 95, DEFAULT_BOARD_CONFIG.box.left);
  const top = clamp(raw.top, 0, 95, DEFAULT_BOARD_CONFIG.box.top);
  const width = clamp(raw.width, 5, 100 - left, DEFAULT_BOARD_CONFIG.box.width);
  const height = clamp(raw.height, 5, 100 - top, DEFAULT_BOARD_CONFIG.box.height);
  return { left, top, width, height };
}

const persisted = loadPersistedConfig();
const rooms = new Map<string, RoomRecord>();
let stickersStore: Sticker[] = persisted.stickers;
let memesStore: MemeItem[] = persisted.memes;
let defaultThemeId: string = persisted.defaultThemeId;
let boardConfigStore: BoardConfig = persisted.boardConfig;
let claimedAdminHash: AdminClaimHash | null = persisted.claimedAdminHash;

function syncDisk(): void {
  savePersistedConfig({
    stickers: stickersStore,
    memes: memesStore,
    defaultThemeId,
    boardConfig: boardConfigStore,
    claimedAdminHash,
  });
}

// Real-time SSE subscribers per room channel (`room:${id}`)
const roomSubscribers = new Map<string, Set<Response>>();
// Global config subscribers (`config`) for sticker/meme/theme/board live updates
const configSubscribers = new Set<Response>();

function roomChannel(id: string): string {
  return `room-${id}`;
}

function generateRoomId(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    code += alphabet[bytes[i] % alphabet.length];
  }
  return code;
}

function getActiveRoom(rawId: string): RoomRecord | null {
  const id = rawId.trim().toUpperCase();
  const room = rooms.get(id);
  if (!room) return null;
  if (Date.now() > room.expiresAt) {
    rooms.delete(id);
    return null;
  }
  return room;
}

function touchRoom(room: RoomRecord): void {
  room.expiresAt = Date.now() + ROOM_IDLE_MS;
}

function pruneExpiredRooms(): void {
  const now = Date.now();
  for (const [id, room] of rooms.entries()) {
    if (now > room.expiresAt) {
      rooms.delete(id);
      continue;
    }
    if (pruneStale(room.state, now)) {
      broadcastRoomEvent(room.id, "state", room.state);
    }
  }
}

setInterval(pruneExpiredRooms, 15_000).unref();

function broadcastRoomEvent(
  roomId: string,
  event: string,
  payload: unknown
): void {
  const channel = roomChannel(roomId);
  const subs = roomSubscribers.get(channel);
  if (!subs || subs.size === 0) return;
  const serialized = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of subs) {
    try {
      res.write(serialized);
    } catch {
      subs.delete(res);
    }
  }
}

function broadcastConfigEvent(event: string, payload: unknown): void {
  if (configSubscribers.size === 0) return;
  const serialized = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of configSubscribers) {
    try {
      res.write(serialized);
    } catch {
      configSubscribers.delete(res);
    }
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function signAdminToken(expiresAt: number): string {
  const payload = Buffer.from(
    JSON.stringify({ role: "admin", exp: expiresAt })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", ADMIN_SECRET)
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

function verifyAdminToken(token: string | undefined): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  if (!payload || !sig) return false;

  const expectedSig = crypto
    .createHmac("sha256", ADMIN_SECRET)
    .update(payload)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const parsed = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as { role?: string; exp?: number };
    if (parsed.role !== "admin") return false;
    if (typeof parsed.exp !== "number" || Date.now() > parsed.exp) return false;
    return true;
  } catch {
    return false;
  }
}

function verifyConstantTimePassword(input: string, expected: string): boolean {
  const hashA = crypto.createHash("sha256").update(input).digest();
  const hashB = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function hashPasswordScrypt(password: string, salt?: string): AdminClaimHash {
  const actualSalt = salt ?? crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, actualSalt, 64).toString("hex");
  return { salt: actualSalt, hash: derived };
}

function verifyScryptPassword(password: string, stored: AdminClaimHash): boolean {
  const candidate = crypto.scryptSync(password, stored.salt, 64);
  const target = Buffer.from(stored.hash, "hex");
  if (candidate.length !== target.length) return false;
  return crypto.timingSafeEqual(candidate, target);
}

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = req.headers["x-forwarded-proto"];
  if (typeof proto === "string") {
    return proto.split(",")[0].trim() === "https";
  }
  return false;
}

function setAdminCookie(req: Request, res: Response, token: string): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${ADMIN_COOKIE_NAME}=${encodeURIComponent(token)}`,
    "HttpOnly",
    "Path=/",
    `Max-Age=${ADMIN_SESSION_SECONDS}`,
  ];
  if (secure) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

function clearAdminCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  const parts = [
    `${ADMIN_COOKIE_NAME}=`,
    "HttpOnly",
    "Path=/",
    "Max-Age=0",
  ];
  if (secure) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  res.setHeader("Set-Cookie", parts.join("; "));
}

function verifyCsrfForMutation(req: Request): boolean {
  if (req.method === "GET" || req.method === "HEAD") return true;
  const requestedWith = req.headers["x-requested-with"];
  if (requestedWith === "XMLHttpRequest") return true;

  const origin = req.headers.origin;
  const host = req.headers["x-forwarded-host"] || req.headers.host;
  if (typeof origin === "string" && typeof host === "string") {
    try {
      const parsedOrigin = new URL(origin);
      const expectedHost = host.split(",")[0].trim();
      return parsedOrigin.host === expectedHost;
    } catch {
      return false;
    }
  }
  return false;
}

function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  const cookies = parseCookies(req.headers.cookie);
  if (!verifyAdminToken(cookies[ADMIN_COOKIE_NAME])) {
    res.status(401).json({ error: "Admin authentication required" });
    return;
  }
  if (!verifyCsrfForMutation(req)) {
    res.status(403).json({ error: "Invalid request origin" });
    return;
  }
  next();
}

function getEnvAdminPassword(): string | null {
  const raw = process.env.ADMIN_PASSWORD;
  if (typeof raw === "string" && raw.trim().length > 0) {
    return raw;
  }
  return null;
}

function moveItemInArray<T>(list: T[], index: number, direction: "up" | "down"): T[] {
  const targetIndex = direction === "up" ? index - 1 : index + 1;
  if (targetIndex < 0 || targetIndex >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(index, 1);
  next.splice(targetIndex, 0, item);
  return next;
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
  const posInCategory = sameCategoryIndices.indexOf(
    list.findIndex((m) => m.id === id)
  );
  const swapPos = direction === "up" ? posInCategory - 1 : posInCategory + 1;
  if (swapPos < 0 || swapPos >= sameCategoryIndices.length) return list;

  const idxA = sameCategoryIndices[posInCategory];
  const idxB = sameCategoryIndices[swapPos];
  const next = [...list];
  const temp = next[idxA];
  next[idxA] = next[idxB];
  next[idxB] = temp;
  return next;
}

async function startServer(): Promise<void> {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const app = express();
  app.set("trust proxy", 1);
  app.use(express.json({ limit: "1mb" }));
  app.use(express.text({ type: "text/plain", limit: "64kb" }));

  // Serve uploaded cropped stickers and memes safely
  app.get("/uploads/:filename", (req, res) => {
    const rawName = path.basename(req.params.filename);
    if (!/^[a-zA-Z0-9._-]+$/.test(rawName)) {
      res.status(400).end();
      return;
    }
    const resolved = path.resolve(UPLOADS_DIR, rawName);
    if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
      res.status(403).end();
      return;
    }
    if (!fs.existsSync(resolved)) {
      res.status(404).end();
      return;
    }
    res.sendFile(resolved);
  });

  // Health check
  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  // Public config: visible stickers only
  app.get("/api/stickers", (_req, res) => {
    res.json({
      stickers: stickersStore.filter((s) => !s.hidden),
    });
  });

  // Public config: visible memes only (optional ?category=win|loss|draw)
  app.get("/api/memes", (req, res) => {
    const categoryParam =
      typeof req.query.category === "string"
        ? req.query.category.trim().toLowerCase()
        : "";
    let visible = memesStore.filter((m) => !m.hidden);
    if (
      categoryParam &&
      (MEME_CATEGORIES as readonly string[]).includes(categoryParam)
    ) {
      visible = visible.filter((m) => m.category === categoryParam);
    }
    res.json({ memes: visible });
  });

  // Public config: default theme
  app.get("/api/theme", (_req, res) => {
    res.json({ themeId: defaultThemeId });
  });

  // Public config: forehead image & grid box calibration
  app.get("/api/board", (_req, res) => {
    res.json({ boardConfig: boardConfigStore });
  });

  // Global config SSE stream (stickers / memes / theme / board changes)
  app.get("/api/config/events", (req, res) => {
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.write(": connected\n\n");
    configSubscribers.add(res);

    const heartbeat = setInterval(() => {
      try {
        res.write(": heartbeat\n\n");
      } catch {
        clearInterval(heartbeat);
      }
    }, 20_000);

    req.on("close", () => {
      clearInterval(heartbeat);
      configSubscribers.delete(res);
    });
  });

  // Room creation
  app.post("/api/rooms", (_req, res) => {
    let id = generateRoomId();
    while (rooms.has(id)) {
      id = generateRoomId();
    }
    const now = Date.now();
    const record: RoomRecord = {
      id,
      state: newGame(1),
      createdAt: now,
      expiresAt: now + ROOM_IDLE_MS,
    };
    touchRoom(record);
    rooms.set(id, record);
    res.status(201).json({ id });
  });

  // Get room state
  app.get("/api/rooms/:id", (req, res) => {
    const room = getActiveRoom(req.params.id);
    if (!room) {
      res.status(404).json({ error: "Room not found or expired" });
      return;
    }
    touchRoom(room);
    if (pruneStale(room.state)) {
      broadcastRoomEvent(room.id, "state", room.state);
    }
    res.json({
      id: room.id,
      state: room.state,
      expiresAt: room.expiresAt,
    });
  });

  // Join room (seat X, then O, else spectator)
  app.post("/api/rooms/:id", (req, res) => {
    const room = getActiveRoom(req.params.id);
    if (!room) {
      res.status(404).json({ error: "Room not found or expired" });
      return;
    }

    const playerId =
      typeof req.body?.playerId === "string" ? req.body.playerId.trim() : "";
    if (!playerId || playerId.length > 128) {
      res.status(400).json({ error: "Valid playerId is required" });
      return;
    }

    touchRoom(room);
    const now = Date.now();
    const validName = sanitizeDisplayName(req.body?.name);
    let role: GameSymbol | "spectator" = "spectator";
    let changed = pruneStale(room.state, now);

    if (room.state.players.X === playerId) {
      role = "X";
      room.state.lastSeen.players.X = now;
      if (validName && room.state.names.X !== validName) {
        room.state.names.X = validName;
        changed = true;
      }
      if (playerId in room.state.spectators) {
        delete room.state.spectators[playerId];
        delete room.state.lastSeen.spectators[playerId];
        changed = true;
      }
    } else if (room.state.players.O === playerId) {
      role = "O";
      room.state.lastSeen.players.O = now;
      if (validName && room.state.names.O !== validName) {
        room.state.names.O = validName;
        changed = true;
      }
      if (playerId in room.state.spectators) {
        delete room.state.spectators[playerId];
        delete room.state.lastSeen.spectators[playerId];
        changed = true;
      }
    } else if (room.state.players.X === null) {
      room.state.players.X = playerId;
      room.state.names.X = validName;
      room.state.lastSeen.players.X = now;
      room.state.scores = { X: 0, O: 0 };
      if (playerId in room.state.spectators) {
        delete room.state.spectators[playerId];
        delete room.state.lastSeen.spectators[playerId];
      }
      role = "X";
      changed = true;
    } else if (room.state.players.O === null) {
      room.state.players.O = playerId;
      room.state.names.O = validName;
      room.state.lastSeen.players.O = now;
      room.state.scores = { X: 0, O: 0 };
      if (playerId in room.state.spectators) {
        delete room.state.spectators[playerId];
        delete room.state.lastSeen.spectators[playerId];
      }
      role = "O";
      changed = true;
    } else {
      role = "spectator";
      const display =
        validName || room.state.spectators[playerId] || "Spectator";
      if (room.state.spectators[playerId] !== display) {
        room.state.spectators[playerId] = display;
        changed = true;
      }
      room.state.lastSeen.spectators[playerId] = now;
    }

    if (changed) {
      broadcastRoomEvent(room.id, "state", room.state);
    }

    res.json({
      id: room.id,
      role,
      state: room.state,
      expiresAt: room.expiresAt,
    });
  });

  // Rename seated player or spectator at any time
  app.post("/api/rooms/:id/rename", (req, res) => {
    const room = getActiveRoom(req.params.id);
    if (!room) {
      res.status(404).json({ error: "Room not found or expired" });
      return;
    }

    const playerId =
      typeof req.body?.playerId === "string" ? req.body.playerId.trim() : "";
    if (!playerId || playerId.length > 128) {
      res.status(400).json({ error: "Valid playerId is required" });
      return;
    }

    const validName = sanitizeDisplayName(req.body?.name);
    if (!validName) {
      res.status(400).json({
        error: "Display name must be 2 to 16 characters and cannot be empty",
      });
      return;
    }

    touchRoom(room);
    const now = Date.now();
    pruneStale(room.state, now);

    if (room.state.players.X === playerId) {
      room.state.names.X = validName;
      room.state.lastSeen.players.X = now;
    } else if (room.state.players.O === playerId) {
      room.state.names.O = validName;
      room.state.lastSeen.players.O = now;
    } else {
      room.state.spectators[playerId] = validName;
      room.state.lastSeen.spectators[playerId] = now;
    }

    broadcastRoomEvent(room.id, "state", room.state);
    res.json({ state: room.state });
  });

  // 20s presence heartbeat for both seated players and spectators + 60s stale pruning
  app.post("/api/rooms/:id/heartbeat", (req, res) => {
    const room = getActiveRoom(req.params.id);
    if (!room) {
      res.status(404).json({ error: "Room not found or expired" });
      return;
    }

    touchRoom(room);
    const now = Date.now();
    const playerId =
      typeof req.body?.playerId === "string" ? req.body.playerId.trim() : "";

    if (playerId) {
      if (room.state.players.X === playerId) {
        room.state.lastSeen.players.X = now;
      } else if (room.state.players.O === playerId) {
        room.state.lastSeen.players.O = now;
      } else if (playerId in room.state.spectators) {
        room.state.lastSeen.spectators[playerId] = now;
      }
    }

    if (pruneStale(room.state, now)) {
      broadcastRoomEvent(room.id, "state", room.state);
    }

    res.json({ ok: true, state: room.state });
  });

  // Leave game / tab close cleanup (frees seated slot & resets scores, or removes spectator)
  app.post("/api/rooms/:id/leave", (req, res) => {
    const room = getActiveRoom(req.params.id);
    if (!room) {
      res.json({ ok: true });
      return;
    }

    touchRoom(room);
    let parsedBody: { playerId?: string } = {};
    if (typeof req.body === "string") {
      try {
        parsedBody = JSON.parse(req.body) as { playerId?: string };
      } catch {
        parsedBody = {};
      }
    } else if (req.body && typeof req.body === "object") {
      parsedBody = req.body as { playerId?: string };
    }

    const playerId =
      typeof parsedBody.playerId === "string" ? parsedBody.playerId.trim() : "";
    let changed = pruneStale(room.state);

    if (playerId) {
      if (room.state.players.X === playerId) {
        freeSeat(room.state, "X");
        changed = true;
      } else if (room.state.players.O === playerId) {
        freeSeat(room.state, "O");
        changed = true;
      } else if (playerId in room.state.spectators) {
        delete room.state.spectators[playerId];
        delete room.state.lastSeen.spectators[playerId];
        changed = true;
      }
    }

    if (changed) {
      broadcastRoomEvent(room.id, "state", room.state);
    }

    res.json({ ok: true, state: room.state });
  });

  // SSE stream for real-time room state and sticker reactions
  app.get("/api/rooms/:id/events", (req, res) => {
    const room = getActiveRoom(req.params.id);
    if (!room) {
      res.status(404).json({ error: "Room not found or expired" });
      return;
    }

    const ssePlayerId =
      typeof req.query.playerId === "string" ? req.query.playerId.trim() : "";

    const channel = roomChannel(room.id);
    res.writeHead(200, {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });

    if (!roomSubscribers.has(channel)) {
      roomSubscribers.set(channel, new Set());
    }
    const subs = roomSubscribers.get(channel)!;
    subs.add(res);

    res.write(`event: state\ndata: ${JSON.stringify(room.state)}\n\n`);

    const heartbeat = setInterval(() => {
      try {
        res.write(": heartbeat\n\n");
      } catch {
        clearInterval(heartbeat);
      }
    }, 20_000);

    req.on("close", () => {
      clearInterval(heartbeat);
      subs.delete(res);
      if (subs.size === 0) {
        roomSubscribers.delete(channel);
      }
      if (
        ssePlayerId &&
        room.state.players.X !== ssePlayerId &&
        room.state.players.O !== ssePlayerId &&
        ssePlayerId in room.state.spectators
      ) {
        delete room.state.spectators[ssePlayerId];
        delete room.state.lastSeen.spectators[ssePlayerId];
        broadcastRoomEvent(room.id, "state", room.state);
      }
    });
  });

  // Submit a move
  app.post("/api/rooms/:id/move", (req, res) => {
    const room = getActiveRoom(req.params.id);
    if (!room) {
      res.status(404).json({ error: "Room not found or expired" });
      return;
    }

    const playerId =
      typeof req.body?.playerId === "string" ? req.body.playerId.trim() : "";
    const index = req.body?.index;

    if (
      typeof index !== "number" ||
      !Number.isInteger(index) ||
      index < 0 ||
      index > 8
    ) {
      res.status(400).json({ error: "Cell index must be an integer 0-8" });
      return;
    }

    const { state } = room;
    if (!state.players.X || !state.players.O) {
      res.status(400).json({ error: "Waiting for both players to join" });
      return;
    }

    if (state.winner !== null) {
      res.status(400).json({ error: "Round is already finished" });
      return;
    }

    const expectedPlayerId = state.players[state.turn];
    if (playerId !== expectedPlayerId) {
      res.status(403).json({ error: "Not your turn" });
      return;
    }

    if (state.board[index] !== null) {
      res.status(400).json({ error: "Cell is already occupied" });
      return;
    }

    touchRoom(room);
    const nextBoard = [...state.board];
    nextBoard[index] = state.turn;
    const winner = checkWinner(nextBoard);
    const nextTurn: GameSymbol = state.turn === "X" ? "O" : "X";
    const nextScores = { ...state.scores };
    if (winner === "X" || winner === "O") {
      nextScores[winner] += 1;
    }

    room.state = {
      ...state,
      board: nextBoard,
      scores: nextScores,
      winner,
      turn: winner ? state.turn : nextTurn,
    };

    broadcastRoomEvent(room.id, "state", room.state);
    res.json({ state: room.state });
  });

  // Reset / rematch round (shuffles X/O randomly, keeps names & player scores)
  app.post("/api/rooms/:id/reset", (req, res) => {
    const room = getActiveRoom(req.params.id);
    if (!room) {
      res.status(404).json({ error: "Room not found or expired" });
      return;
    }

    const playerId =
      typeof req.body?.playerId === "string" ? req.body.playerId.trim() : "";
    const { players, names, spectators, scores, lastSeen, round } = room.state;
    if (playerId !== players.X && playerId !== players.O) {
      res.status(403).json({ error: "Only seated players can start a rematch" });
      return;
    }

    touchRoom(room);
    const resetBase = newGame(
      round + 1,
      players,
      names,
      spectators,
      scores,
      lastSeen
    );
    room.state = shuffleSeats(resetBase);
    broadcastRoomEvent(room.id, "state", room.state);
    res.json({ state: room.state });
  });

  // Send reaction sticker (validates against visible stickers only)
  app.post("/api/rooms/:id/react", (req, res) => {
    const room = getActiveRoom(req.params.id);
    if (!room) {
      res.status(404).json({ error: "Room not found or expired" });
      return;
    }

    const playerId =
      typeof req.body?.playerId === "string" ? req.body.playerId.trim() : "";
    const stickerId =
      typeof req.body?.stickerId === "string" ? req.body.stickerId.trim() : "";

    let from: GameSymbol | null = null;
    if (room.state.players.X === playerId) from = "X";
    else if (room.state.players.O === playerId) from = "O";

    if (!from) {
      res.status(403).json({ error: "Only seated players can send reactions" });
      return;
    }

    const sticker = stickersStore.find((s) => s.id === stickerId && !s.hidden);
    if (!sticker) {
      res.status(400).json({ error: "Sticker is unavailable or hidden" });
      return;
    }

    touchRoom(room);
    const reaction = {
      from,
      stickerId: sticker.id,
      sticker,
      key: crypto.randomUUID(),
    };

    broadcastRoomEvent(room.id, "reaction", reaction);
    res.json({ ok: true, reaction });
  });

  // Admin auth status
  app.get("/api/admin/status", (req, res) => {
    const cookies = parseCookies(req.headers.cookie);
    const authenticated = verifyAdminToken(cookies[ADMIN_COOKIE_NAME]);
    const envPassword = getEnvAdminPassword();
    const requiresSetup = !envPassword && claimedAdminHash === null;
    res.json({ authenticated, requiresSetup });
  });

  // One-time admin password claim when ADMIN_PASSWORD env var is not configured
  app.post("/api/admin/setup", (req, res) => {
    if (!verifyCsrfForMutation(req)) {
      res.status(403).json({ error: "Invalid request origin" });
      return;
    }
    if (getEnvAdminPassword() || claimedAdminHash !== null) {
      res.status(409).json({ error: "Admin password is already configured" });
      return;
    }
    const password =
      typeof req.body?.password === "string" ? req.body.password : "";
    if (password.length < 6) {
      res.status(400).json({ error: "Password must be at least 6 characters" });
      return;
    }
    claimedAdminHash = hashPasswordScrypt(password);
    syncDisk();
    const token = signAdminToken(Date.now() + ADMIN_SESSION_SECONDS * 1000);
    setAdminCookie(req, res, token);
    res.json({ ok: true });
  });

  // Admin login
  app.post("/api/admin/login", (req, res) => {
    if (!verifyCsrfForMutation(req)) {
      res.status(403).json({ error: "Invalid request origin" });
      return;
    }
    const password =
      typeof req.body?.password === "string" ? req.body.password : "";

    const envPassword = getEnvAdminPassword();
    let valid = false;
    if (envPassword) {
      valid = verifyConstantTimePassword(password, envPassword);
    } else if (claimedAdminHash) {
      valid = verifyScryptPassword(password, claimedAdminHash);
    } else {
      res.status(400).json({ error: "Admin password must be set up first" });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: "Incorrect admin password" });
      return;
    }

    const token = signAdminToken(Date.now() + ADMIN_SESSION_SECONDS * 1000);
    setAdminCookie(req, res, token);
    res.json({ ok: true });
  });

  // Admin logout
  app.post("/api/admin/logout", (req, res) => {
    if (!verifyCsrfForMutation(req)) {
      res.status(403).json({ error: "Invalid request origin" });
      return;
    }
    clearAdminCookie(req, res);
    res.json({ ok: true });
  });

  // Admin multipart image upload (local disk equivalent of @vercel/blob)
  app.post(
    "/api/admin/upload",
    requireAdmin,
    uploadMiddleware.single("file"),
    (req, res) => {
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: "Image file is required" });
        return;
      }
      const ext = ALLOWED_IMAGE_MIMES[file.mimetype.toLowerCase()];
      if (!ext) {
        res.status(400).json({
          error: "Only PNG, JPG, GIF, and WebP images are allowed",
        });
        return;
      }

      const filename = `${crypto.randomUUID()}${ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, filename);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: "Invalid filename" });
        return;
      }

      fs.writeFileSync(targetPath, file.buffer);
      res.status(201).json({ url: `/uploads/${filename}` });
    }
  );

  // Admin board config: GET & PUT
  app.get("/api/admin/board", requireAdmin, (_req, res) => {
    res.json({ boardConfig: boardConfigStore });
  });

  app.put("/api/admin/board", requireAdmin, (req, res) => {
    const rawUrl =
      typeof req.body?.imageUrl === "string" ? req.body.imageUrl.trim() : "";

    if (rawUrl.length > 0) {
      const check = validateStickerImageUrl(rawUrl, {
        allowLocalUploads: true,
        allowBundledAssets: true,
      });
      if (!check.valid) {
        res.status(400).json({
          error: check.error || "Forehead image URL must be a valid https:// URL",
        });
        return;
      }
    }

    const rawBox = (req.body?.box || {}) as Partial<BoardBox>;
    const nextConfig: BoardConfig = {
      imageUrl: rawUrl,
      box: sanitizeBoardBox(rawBox),
    };

    boardConfigStore = nextConfig;
    syncDisk();
    broadcastConfigEvent("board", { boardConfig: boardConfigStore });
    res.json({ boardConfig: boardConfigStore });
  });

  // Admin stickers: GET all, POST add
  app.get("/api/admin/stickers", requireAdmin, (_req, res) => {
    res.json({ stickers: stickersStore });
  });

  app.post("/api/admin/stickers", requireAdmin, (req, res) => {
    const id = typeof req.body?.id === "string" ? req.body.id.trim() : "";
    const type = req.body?.type === "emoji" ? "emoji" : "image";
    const label =
      typeof req.body?.label === "string" ? req.body.label.trim() : "";

    if (!id || !/^[a-zA-Z0-9_-]{1,32}$/.test(id)) {
      res.status(400).json({
        error: "ID must be 1-32 alphanumeric, dash, or underscore characters",
      });
      return;
    }

    if (stickersStore.some((s) => s.id.toLowerCase() === id.toLowerCase())) {
      res.status(409).json({ error: `Sticker ID "${id}" already exists` });
      return;
    }

    if (type === "emoji") {
      const value =
        typeof req.body?.value === "string" ? req.body.value.trim() : "";
      if (!value || value.length > 16) {
        res.status(400).json({ error: "Emoji value is required" });
        return;
      }
      const nextSticker: Sticker = {
        id,
        type: "emoji",
        label: label || value,
        value,
        hidden: false,
      };
      stickersStore.push(nextSticker);
      syncDisk();
      broadcastConfigEvent("stickers", {
        stickers: stickersStore.filter((s) => !s.hidden),
      });
      res.status(201).json({ sticker: nextSticker, stickers: stickersStore });
      return;
    }

    const url = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    if (!label) {
      res.status(400).json({ error: "Label is required for image stickers" });
      return;
    }
    const urlCheck = validateStickerImageUrl(url, {
      allowLocalUploads: true,
    });
    if (!urlCheck.valid) {
      res.status(400).json({ error: urlCheck.error || "Invalid image URL" });
      return;
    }

    const nextSticker: Sticker = {
      id,
      type: "image",
      label,
      url,
      hidden: false,
      radius: clampRadius(req.body?.radius, 12),
    };
    stickersStore.push(nextSticker);
    syncDisk();
    broadcastConfigEvent("stickers", {
      stickers: stickersStore.filter((s) => !s.hidden),
    });
    res.status(201).json({ sticker: nextSticker, stickers: stickersStore });
  });

  // Admin stickers by ID: PATCH (hide/show, rename, radius, reorder) & DELETE
  app.patch("/api/admin/stickers/:id", requireAdmin, (req, res) => {
    const id = req.params.id.trim();
    const idx = stickersStore.findIndex((s) => s.id === id);
    if (idx === -1) {
      res.status(404).json({ error: "Sticker not found" });
      return;
    }

    let current = { ...stickersStore[idx] };
    if (typeof req.body?.hidden === "boolean") {
      current.hidden = req.body.hidden;
    }
    if (typeof req.body?.label === "string") {
      const nextLabel = req.body.label.trim();
      if (!nextLabel) {
        res.status(400).json({ error: "Label cannot be empty" });
        return;
      }
      current.label = nextLabel;
    }
    if (current.type !== "emoji" && req.body?.radius !== undefined) {
      current = { ...current, radius: clampRadius(req.body.radius, current.radius) };
    }

    stickersStore[idx] = current;

    if (req.body?.move === "up" || req.body?.move === "down") {
      stickersStore = moveItemInArray(stickersStore, idx, req.body.move);
    }

    syncDisk();
    broadcastConfigEvent("stickers", {
      stickers: stickersStore.filter((s) => !s.hidden),
    });
    res.json({ sticker: current, stickers: stickersStore });
  });

  app.delete("/api/admin/stickers/:id", requireAdmin, (req, res) => {
    const id = req.params.id.trim();
    const before = stickersStore.length;
    stickersStore = stickersStore.filter((s) => s.id !== id);
    if (stickersStore.length === before) {
      res.status(404).json({ error: "Sticker not found" });
      return;
    }
    syncDisk();
    broadcastConfigEvent("stickers", {
      stickers: stickersStore.filter((s) => !s.hidden),
    });
    res.json({ stickers: stickersStore });
  });

  // Admin memes: GET all, POST add
  app.get("/api/admin/memes", requireAdmin, (req, res) => {
    const categoryParam =
      typeof req.query.category === "string"
        ? req.query.category.trim().toLowerCase()
        : "";
    const filtered =
      categoryParam &&
      (MEME_CATEGORIES as readonly string[]).includes(categoryParam)
        ? memesStore.filter((m) => m.category === categoryParam)
        : memesStore;
    res.json({ memes: filtered });
  });

  app.post("/api/admin/memes", requireAdmin, (req, res) => {
    const id = typeof req.body?.id === "string" ? req.body.id.trim() : "";
    const category =
      typeof req.body?.category === "string"
        ? req.body.category.trim().toLowerCase()
        : "";
    const imageUrl =
      typeof req.body?.imageUrl === "string" ? req.body.imageUrl.trim() : "";
    const funnyText =
      typeof req.body?.funnyText === "string" ? req.body.funnyText.trim() : "";

    if (!id || !/^[a-zA-Z0-9_-]{1,40}$/.test(id)) {
      res.status(400).json({
        error: "ID must be 1-40 alphanumeric, dash, or underscore characters",
      });
      return;
    }

    if (memesStore.some((m) => m.id.toLowerCase() === id.toLowerCase())) {
      res.status(409).json({ error: `Meme ID "${id}" already exists` });
      return;
    }

    if (!(MEME_CATEGORIES as readonly string[]).includes(category)) {
      res.status(400).json({ error: "Category must be win, loss, or draw" });
      return;
    }

    if (!funnyText) {
      res.status(400).json({ error: "Caption (funnyText) is required" });
      return;
    }

    const urlCheck = validateStickerImageUrl(imageUrl, {
      allowLocalUploads: true,
      allowBundledAssets: true,
    });
    if (!urlCheck.valid) {
      res.status(400).json({ error: urlCheck.error || "Invalid meme image URL" });
      return;
    }

    const nextMeme: MemeItem = {
      id,
      category: category as MemeCategory,
      imageUrl,
      funnyText,
      hidden: false,
      radius: clampRadius(req.body?.radius, 12),
    };

    memesStore.push(nextMeme);
    syncDisk();
    broadcastConfigEvent("memes", {
      memes: memesStore.filter((m) => !m.hidden),
    });
    res.status(201).json({ meme: nextMeme, memes: memesStore });
  });

  // Admin memes by ID: PATCH & DELETE
  app.patch("/api/admin/memes/:id", requireAdmin, (req, res) => {
    const id = req.params.id.trim();
    const idx = memesStore.findIndex((m) => m.id === id);
    if (idx === -1) {
      res.status(404).json({ error: "Meme not found" });
      return;
    }

    const current = { ...memesStore[idx] };
    if (typeof req.body?.hidden === "boolean") {
      current.hidden = req.body.hidden;
    }
    if (typeof req.body?.funnyText === "string") {
      const nextText = req.body.funnyText.trim();
      if (!nextText) {
        res.status(400).json({ error: "Caption cannot be empty" });
        return;
      }
      current.funnyText = nextText;
    }
    if (req.body?.radius !== undefined) {
      current.radius = clampRadius(req.body.radius, current.radius);
    }

    memesStore[idx] = current;

    if (req.body?.move === "up" || req.body?.move === "down") {
      memesStore = moveCategoryItem(memesStore, id, req.body.move);
    }

    syncDisk();
    broadcastConfigEvent("memes", {
      memes: memesStore.filter((m) => !m.hidden),
    });
    res.json({ meme: current, memes: memesStore });
  });

  app.delete("/api/admin/memes/:id", requireAdmin, (req, res) => {
    const id = req.params.id.trim();
    const before = memesStore.length;
    memesStore = memesStore.filter((m) => m.id !== id);
    if (memesStore.length === before) {
      res.status(404).json({ error: "Meme not found" });
      return;
    }
    syncDisk();
    broadcastConfigEvent("memes", {
      memes: memesStore.filter((m) => !m.hidden),
    });
    res.json({ memes: memesStore });
  });

  // Admin theme: GET & PUT
  app.get("/api/admin/theme", requireAdmin, (_req, res) => {
    res.json({ themeId: defaultThemeId });
  });

  app.put("/api/admin/theme", requireAdmin, (req, res) => {
    const themeId =
      typeof req.body?.themeId === "string" ? req.body.themeId.trim() : "";
    if (!THEMES.some((t) => t.id === themeId)) {
      res.status(400).json({ error: "Unknown theme ID" });
      return;
    }
    defaultThemeId = themeId;
    syncDisk();
    broadcastConfigEvent("theme", { themeId: defaultThemeId });
    res.json({ themeId: defaultThemeId });
  });

  // Admin rooms: GET & DELETE
  app.get("/api/admin/rooms", requireAdmin, (_req, res) => {
    pruneExpiredRooms();
    const list = Array.from(rooms.values())
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((r) => ({
        id: r.id,
        round: r.state.round,
        turn: r.state.turn,
        winner: r.state.winner,
        hasX: Boolean(r.state.players.X),
        hasO: Boolean(r.state.players.O),
        createdAt: r.createdAt,
        expiresAt: r.expiresAt,
      }));
    res.json({ rooms: list });
  });

  app.delete("/api/admin/rooms", requireAdmin, (req, res) => {
    const id =
      typeof req.body?.id === "string"
        ? req.body.id.trim().toUpperCase()
        : typeof req.query.id === "string"
        ? req.query.id.trim().toUpperCase()
        : "";
    if (!id || !rooms.has(id)) {
      res.status(404).json({ error: "Room not found" });
      return;
    }
    rooms.delete(id);
    res.json({ ok: true });
  });

  // Frontend middleware / static serving
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`XO · Forehead Edition server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
