const PLAYER_ID_KEY = "xo_bindi_player_id";
const PLAYER_NAME_KEY = "xo-name";
const THEME_STORAGE_KEY = "xo_bindi_theme_id";

export function getOrCreatePlayerId(): string {
  if (typeof window === "undefined") return "";
  let id = window.localStorage.getItem(PLAYER_ID_KEY);
  if (!id) {
    id =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
    window.localStorage.setItem(PLAYER_ID_KEY, id);
  }
  return id;
}

export function getStoredPlayerName(): string {
  if (typeof window === "undefined") return "";
  return window.localStorage.getItem(PLAYER_NAME_KEY) || "";
}

export function setStoredPlayerName(name: string): void {
  if (typeof window === "undefined") return;
  const trimmed = name.trim();
  if (!trimmed) {
    window.localStorage.removeItem(PLAYER_NAME_KEY);
  } else {
    window.localStorage.setItem(PLAYER_NAME_KEY, trimmed);
  }
}

export function getStoredThemeId(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(THEME_STORAGE_KEY);
}

export function setStoredThemeId(themeId: string | null): void {
  if (typeof window === "undefined") return;
  if (themeId === null) {
    window.localStorage.removeItem(THEME_STORAGE_KEY);
  } else {
    window.localStorage.setItem(THEME_STORAGE_KEY, themeId);
  }
}
