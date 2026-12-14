"use client";

import Link from "next/link";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import { ForeheadBoard } from "@/components/ForeheadBoard";
import { ImageCropperModal } from "@/components/ImageCropperModal";
import { DEFAULT_BOARD_CONFIG, type BoardConfig } from "@/config/board";
import { THEMES } from "@/config/themes";
import type { Cell } from "@/lib/game";
import type { MemeCategory, MemeItem } from "@/lib/memes";
import { validateStickerImageUrl, type Sticker } from "@/lib/stickers";

interface AdminRoomRow {
  id: string;
  round: number;
  turn: "X" | "O";
  winner: "X" | "O" | "draw" | null;
  hasX: boolean;
  hasO: boolean;
}

type VisibilityFilter = "all" | "visible" | "hidden";

const SAMPLE_BOARD: Cell[] = ["X", null, "O", null, "X", null, null, null, "O"];

export default function AdminPage() {
  const [checking, setChecking] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [password, setPassword] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);

  const [stickers, setStickers] = useState<Sticker[]>([]);
  const [memes, setMemes] = useState<MemeItem[]>([]);
  const [defaultThemeId, setDefaultThemeId] = useState("maroon-night");
  const [rooms, setRooms] = useState<AdminRoomRow[]>([]);
  const [boardDraft, setBoardDraft] =
    useState<BoardConfig>(DEFAULT_BOARD_CONFIG);
  const [message, setMessage] = useState<string | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  // Filters & tabs
  const [stickerFilter, setStickerFilter] = useState<VisibilityFilter>("all");
  const [memeTab, setMemeTab] = useState<MemeCategory>("win");
  const [memeFilter, setMemeFilter] = useState<VisibilityFilter>("all");

  // Add sticker state
  const [stickerType, setStickerType] = useState<"image" | "emoji">("image");
  const [stickerSource, setStickerSource] = useState<"upload" | "url">("upload");
  const [stickerId, setStickerId] = useState("");
  const [stickerLabel, setStickerLabel] = useState("");
  const [stickerUrl, setStickerUrl] = useState("");
  const [stickerEmoji, setStickerEmoji] = useState("");
  const [stickerRadius, setStickerRadius] = useState(12);
  const stickerFileRef = useRef<HTMLInputElement>(null);

  // Inline sticker edit
  const [editingStickerId, setEditingStickerId] = useState<string | null>(null);
  const [editStickerLabel, setEditStickerLabel] = useState("");
  const [editStickerRadius, setEditStickerRadius] = useState(12);

  // Add meme state
  const [memeSource, setMemeSource] = useState<"upload" | "url">("upload");
  const [memeId, setMemeId] = useState("");
  const [memeUrl, setMemeUrl] = useState("");
  const [memeText, setMemeText] = useState("");
  const [memeRadius, setMemeRadius] = useState(12);
  const memeFileRef = useRef<HTMLInputElement>(null);

  // Inline meme edit
  const [editingMemeId, setEditingMemeId] = useState<string | null>(null);
  const [editMemeText, setEditMemeText] = useState("");
  const [editMemeRadius, setEditMemeRadius] = useState(12);

  // Cropper & confirmation modal
  const [cropJob, setCropJob] = useState<{
    file: File;
    mode: "sticker" | "meme";
    initialRadius: number;
  } | null>(null);
  const [uploading, setUploading] = useState(false);

  const [pendingDelete, setPendingDelete] = useState<{
    kind: "sticker" | "meme";
    id: string;
    label: string;
  } | null>(null);

  const loadAll = useCallback(async () => {
    const [sRes, mRes, tRes, rRes, bRes] = await Promise.all([
      fetch("/api/admin/stickers"),
      fetch("/api/admin/memes"),
      fetch("/api/admin/theme"),
      fetch("/api/admin/rooms"),
      fetch("/api/admin/board"),
    ]);
    if (sRes.status === 401) {
      setAuthenticated(false);
      return;
    }
    if (sRes.ok) {
      const data = (await sRes.json()) as { stickers: Sticker[] };
      setStickers(data.stickers);
    }
    if (mRes.ok) {
      const data = (await mRes.json()) as { memes: MemeItem[] };
      setMemes(data.memes);
    }
    if (tRes.ok) {
      const data = (await tRes.json()) as { themeId: string };
      setDefaultThemeId(data.themeId);
    }
    if (rRes.ok) {
      const data = (await rRes.json()) as { rooms: AdminRoomRow[] };
      setRooms(data.rooms);
    }
    if (bRes.ok) {
      const data = (await bRes.json()) as { boardConfig?: BoardConfig };
      if (data.boardConfig) setBoardDraft(data.boardConfig);
    }
  }, []);

  useEffect(() => {
    fetch("/api/admin/login")
      .then((res) => res.json())
      .then((data: { authenticated: boolean }) => {
        setAuthenticated(data.authenticated);
        setChecking(false);
        if (data.authenticated) void loadAll();
      })
      .catch(() => setChecking(false));
  }, [loadAll]);

  async function handleLogin(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    const res = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      setAuthError(data.error || "Invalid password");
      return;
    }
    setPassword("");
    setAuthenticated(true);
    await loadAll();
  }

  async function handleLogout() {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthenticated(false);
  }

  async function handleSaveBoard(e: FormEvent) {
    e.preventDefault();
    setMessage(null);
    const trimmedUrl = boardDraft.imageUrl.trim();
    if (trimmedUrl.length > 0) {
      const check = validateStickerImageUrl(trimmedUrl);
      if (!check.valid) {
        setMessage(check.error || "Invalid forehead image URL");
        return;
      }
    }

    const res = await fetch("/api/admin/board", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageUrl: trimmedUrl, box: boardDraft.box }),
    });
    const data = (await res.json()) as {
      error?: string;
      boardConfig?: BoardConfig;
    };
    if (!res.ok) {
      setMessage(data.error || "Could not save board config");
      return;
    }
    if (data.boardConfig) setBoardDraft(data.boardConfig);
    setMessage("Forehead photo & grid calibration saved to Redis.");
  }

  async function handleCopyBoardSnippet() {
    const snippet = `export const DEFAULT_BOARD_CONFIG: BoardConfig = {\n  imageUrl: ${JSON.stringify(
      boardDraft.imageUrl.trim()
    )},\n  box: { left: ${boardDraft.box.left}, top: ${boardDraft.box.top}, width: ${
      boardDraft.box.width
    }, height: ${boardDraft.box.height} },\n};`;
    await navigator.clipboard.writeText(snippet);
    setCopiedSnippet(true);
    window.setTimeout(() => setCopiedSnippet(false), 2000);
  }

  function onSelectFile(e: ChangeEvent<HTMLInputElement>, mode: "sticker" | "meme") {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setCropJob({
      file,
      mode,
      initialRadius: mode === "sticker" ? stickerRadius : memeRadius,
    });
  }

  async function handleCropConfirm(croppedBlob: Blob, radius: number) {
    if (!cropJob) return;
    const mode = cropJob.mode;
    setCropJob(null);
    setUploading(true);
    setMessage(null);

    try {
      const formData = new FormData();
      formData.append(
        "file",
        croppedBlob,
        `${mode}.${croppedBlob.type === "image/jpeg" ? "jpg" : "png"}`
      );
      formData.append("folder", mode === "meme" ? "memes" : "stickers");

      const res = await fetch("/api/admin/upload", {
        method: "POST",
        body: formData,
      });
      const data = (await res.json()) as { url?: string; error?: string };
      if (!res.ok || !data.url) {
        throw new Error(data.error || "Upload failed");
      }

      if (mode === "sticker") {
        setStickerUrl(data.url);
        setStickerRadius(radius);
        setStickerSource("upload");
        setMessage("Sticker cropped & uploaded to Vercel Blob. Give it an ID & label and click Add.");
      } else {
        setMemeUrl(data.url);
        setMemeRadius(radius);
        setMemeSource("upload");
        setMessage("Meme cropped & uploaded to Vercel Blob. Enter a caption and click Add.");
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

  async function handleAddSticker(e: FormEvent) {
    e.preventDefault();
    setMessage(null);

    if (stickerType === "image") {
      const check = validateStickerImageUrl(stickerUrl);
      if (!check.valid) {
        setMessage(check.error || "Upload an image or paste an https:// URL");
        return;
      }
    }

    const cleanId =
      stickerId.trim() ||
      `stk-${Date.now().toString(36)}`;

    const res = await fetch("/api/admin/stickers", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: cleanId,
        type: stickerType,
        label: stickerLabel.trim(),
        url: stickerUrl.trim(),
        value: stickerEmoji.trim(),
        radius: stickerRadius,
      }),
    });
    const data = (await res.json()) as {
      error?: string;
      stickers?: Sticker[];
    };
    if (!res.ok) {
      setMessage(data.error || "Could not add sticker");
      return;
    }
    if (data.stickers) setStickers(data.stickers);
    setStickerId("");
    setStickerLabel("");
    setStickerUrl("");
    setStickerEmoji("");
    setMessage("Sticker added.");
  }

  async function handlePatchSticker(
    id: string,
    patch: {
      hidden?: boolean;
      label?: string;
      radius?: number;
      move?: "up" | "down";
    }
  ) {
    const res = await fetch(`/api/admin/stickers/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { stickers?: Sticker[]; error?: string };
    if (!res.ok) {
      setMessage(data.error || "Failed to update sticker");
      return;
    }
    if (data.stickers) setStickers(data.stickers);
  }

  async function handleAddMeme(e: FormEvent) {
    e.preventDefault();
    setMessage(null);

    const check = validateStickerImageUrl(memeUrl);
    if (!check.valid) {
      setMessage(check.error || "Upload an image or paste an https:// URL");
      return;
    }

    const cleanId =
      memeId.trim() ||
      `meme-${memeTab}-${Date.now().toString(36)}`;

    const res = await fetch("/api/admin/memes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        id: cleanId,
        category: memeTab,
        imageUrl: memeUrl.trim(),
        funnyText: memeText.trim(),
        radius: memeRadius,
      }),
    });
    const data = (await res.json()) as { error?: string; memes?: MemeItem[] };
    if (!res.ok) {
      setMessage(data.error || "Could not add meme");
      return;
    }
    if (data.memes) setMemes(data.memes);
    setMemeId("");
    setMemeUrl("");
    setMemeText("");
    setMessage("Meme added.");
  }

  async function handlePatchMeme(
    id: string,
    patch: {
      hidden?: boolean;
      funnyText?: string;
      radius?: number;
      move?: "up" | "down";
    }
  ) {
    const res = await fetch(`/api/admin/memes/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as { memes?: MemeItem[]; error?: string };
    if (!res.ok) {
      setMessage(data.error || "Failed to update meme");
      return;
    }
    if (data.memes) setMemes(data.memes);
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    const { kind, id } = pendingDelete;
    setPendingDelete(null);

    if (kind === "sticker") {
      const res = await fetch(`/api/admin/stickers/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        const data = (await res.json()) as { stickers: Sticker[] };
        setStickers(data.stickers);
        setMessage("Sticker deleted.");
      }
    } else {
      const res = await fetch(`/api/admin/memes/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        const data = (await res.json()) as { memes: MemeItem[] };
        setMemes(data.memes);
        setMessage("Meme deleted.");
      }
    }
  }

  async function handleThemeSelect(themeId: string) {
    const res = await fetch("/api/admin/theme", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ themeId }),
    });
    if (res.ok) {
      setDefaultThemeId(themeId);
      setMessage("Default theme updated.");
    }
  }

  async function handleDeleteRoom(roomId: string) {
    const res = await fetch(
      `/api/admin/rooms?id=${encodeURIComponent(roomId)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      setRooms((prev) => prev.filter((r) => r.id !== roomId));
    }
  }

  if (checking) {
    return (
      <main className="container">
        <p className="muted">Checking admin session...</p>
      </main>
    );
  }

  if (!authenticated) {
    return (
      <main className="container">
        <form
          onSubmit={handleLogin}
          className="card"
          style={{
            maxWidth: 420,
            margin: "48px auto",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          <h1 style={{ margin: 0 }}>Admin Login</h1>
          <input
            type="password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="ADMIN_PASSWORD"
            className="input"
          />
          {authError && <p className="error-text">{authError}</p>}
          <button type="submit" className="btn">
            Sign in
          </button>
        </form>
      </main>
    );
  }

  const updateBox = (key: "left" | "top" | "width" | "height", val: number) => {
    setBoardDraft((prev) => ({
      ...prev,
      box: { ...prev.box, [key]: Number.isFinite(val) ? val : 0 },
    }));
  };

  const filteredStickers = stickers.filter((s) => {
    if (stickerFilter === "visible") return !s.hidden;
    if (stickerFilter === "hidden") return s.hidden;
    return true;
  });

  const memesInTab = memes.filter((m) => m.category === memeTab);
  const filteredMemes = memesInTab.filter((m) => {
    if (memeFilter === "visible") return !m.hidden;
    if (memeFilter === "hidden") return m.hidden;
    return true;
  });

  return (
    <main className="container admin-stack">
      <div className="room-top-row">
        <h1 style={{ margin: 0 }}>Admin Panel</h1>
        <button
          type="button"
          onClick={handleLogout}
          className="btn btn-secondary btn-sm"
        >
          Sign out
        </button>
      </div>

      {message && (
        <p className="muted" style={{ margin: 0, color: "#f8fafc" }}>
          {message}
        </p>
      )}

      {/* Forehead Photo & Grid Calibration */}
      <section
        className="card"
        style={{ display: "flex", flexDirection: "column", gap: 16 }}
      >
        <h2 style={{ margin: 0 }}>Forehead Photo & Grid Calibration</h2>
        <p className="muted" style={{ margin: 0 }}>
          Set a GitHub raw forehead image URL (or leave blank for /forehead.jpg)
          and tune the box percentages. Saved permanently in Upstash Redis.
        </p>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
            gap: 24,
            alignItems: "start",
          }}
        >
          <form
            onSubmit={handleSaveBoard}
            style={{ display: "flex", flexDirection: "column", gap: 12 }}
          >
            <input
              type="url"
              placeholder="https://raw.githubusercontent.com/... (leave blank for /forehead.jpg)"
              value={boardDraft.imageUrl}
              onChange={(e) =>
                setBoardDraft((prev) => ({ ...prev, imageUrl: e.target.value }))
              }
              className="input"
            />

            {(
              [
                { key: "left", label: "Left (%)" },
                { key: "top", label: "Top (%)" },
                { key: "width", label: "Width (%)" },
                { key: "height", label: "Height (%)" },
              ] as const
            ).map((f) => (
              <label
                key={f.key}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 6,
                  fontSize: 13,
                }}
              >
                <span style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>{f.label}</span>
                  <strong>{boardDraft.box[f.key]}%</strong>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={0.5}
                  value={boardDraft.box[f.key]}
                  onChange={(e) =>
                    updateBox(f.key, parseFloat(e.target.value))
                  }
                />
              </label>
            ))}

            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button type="submit" className="btn btn-sm">
                Save Board Config
              </button>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={() => setBoardDraft(DEFAULT_BOARD_CONFIG)}
              >
                Reset Default
              </button>
              <button
                type="button"
                className="btn-ghost btn-sm"
                onClick={handleCopyBoardSnippet}
              >
                {copiedSnippet ? "Copied config/board.ts!" : "Copy config/board.ts"}
              </button>
            </div>
          </form>

          <ForeheadBoard
            board={SAMPLE_BOARD}
            canPlay={false}
            onCellClick={() => {}}
            boardConfig={boardDraft}
            showBounds
          />
        </div>
      </section>

      {/* Reaction Stickers Studio */}
      <section
        className="card"
        style={{ display: "flex", flexDirection: "column", gap: 16 }}
      >
        <div className="room-top-row">
          <h2 style={{ margin: 0 }}>Reaction Stickers ({stickers.length})</h2>
          <div style={{ display: "flex", gap: 6 }}>
            {(
              [
                { id: "all", label: "All" },
                { id: "visible", label: "Visible only" },
                { id: "hidden", label: "Hidden only" },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStickerFilter(f.id)}
                className={`btn-ghost btn-sm ${
                  stickerFilter === f.id ? "is-active-filter" : ""
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <form
          onSubmit={handleAddSticker}
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 12,
            padding: 14,
            borderRadius: 12,
            border: "1px solid rgba(255,255,255,0.12)",
            background: "rgba(0,0,0,0.25)",
          }}
        >
          <div className="input-row" style={{ flexWrap: "wrap", alignItems: "center" }}>
            <select
              value={stickerType}
              onChange={(e) => setStickerType(e.target.value as "image" | "emoji")}
              className="theme-select"
            >
              <option value="image">Image Sticker</option>
              <option value="emoji">Emoji Sticker</option>
            </select>
            <input
              type="text"
              placeholder="id (optional)"
              value={stickerId}
              onChange={(e) => setStickerId(e.target.value)}
              className="input"
              style={{ maxWidth: 160 }}
            />
            <input
              type="text"
              required={stickerType === "image"}
              placeholder="Label"
              value={stickerLabel}
              onChange={(e) => setStickerLabel(e.target.value)}
              className="input"
              style={{ maxWidth: 180 }}
            />
            {stickerType === "emoji" ? (
              <input
                type="text"
                required
                placeholder="Emoji (e.g. 😎)"
                value={stickerEmoji}
                onChange={(e) => setStickerEmoji(e.target.value)}
                className="input"
                style={{ maxWidth: 150 }}
              />
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setStickerSource("upload")}
                  className={`btn-ghost btn-sm ${
                    stickerSource === "upload" ? "is-active-filter" : ""
                  }`}
                >
                  Upload & Crop
                </button>
                <button
                  type="button"
                  onClick={() => setStickerSource("url")}
                  className={`btn-ghost btn-sm ${
                    stickerSource === "url" ? "is-active-filter" : ""
                  }`}
                >
                  GitHub Raw URL
                </button>
              </>
            )}
          </div>

          {stickerType === "image" && (
            <div
              className="input-row"
              style={{ flexWrap: "wrap", alignItems: "center" }}
            >
              {stickerSource === "upload" ? (
                <>
                  <input
                    ref={stickerFileRef}
                    type="file"
                    accept="image/png,image/jpeg,image/gif,image/webp"
                    style={{ display: "none" }}
                    onChange={(e) => onSelectFile(e, "sticker")}
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => stickerFileRef.current?.click()}
                    className="btn btn-secondary btn-sm"
                  >
                    {uploading ? "Uploading..." : "Choose image to crop (256x256)"}
                  </button>
                </>
              ) : null}

              <input
                type="url"
                required
                placeholder="https://raw.githubusercontent.com/... or Blob URL"
                value={stickerUrl}
                onChange={(e) => setStickerUrl(e.target.value)}
                className="input"
                style={{ flex: 1, minWidth: 220 }}
              />

              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
                <span>Radius {stickerRadius}%</span>
                <input
                  type="range"
                  min={0}
                  max={50}
                  value={stickerRadius}
                  onChange={(e) => setStickerRadius(parseInt(e.target.value, 10))}
                />
              </label>

              {stickerUrl && (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img
                  src={stickerUrl}
                  alt="Preview"
                  style={{
                    width: 48,
                    height: 48,
                    objectFit: "cover",
                    borderRadius: `${stickerRadius}%`,
                  }}
                />
              )}
            </div>
          )}

          <div>
            <button type="submit" className="btn btn-sm">
              Add Sticker
            </button>
          </div>
        </form>

        <div className="admin-grid">
          {filteredStickers.map((s) => {
            const globalIndex = stickers.findIndex((item) => item.id === s.id);
            const isEditing = editingStickerId === s.id;
            return (
              <div
                key={s.id}
                className={`admin-item-card ${s.hidden ? "is-hidden-item" : ""}`}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <div
                    style={{
                      width: 72,
                      height: 72,
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      background: "rgba(0,0,0,0.4)",
                      borderRadius:
                        s.type === "emoji" ? "14px" : `${s.radius ?? 12}%`,
                      overflow: "hidden",
                      flexShrink: 0,
                    }}
                  >
                    {s.type === "emoji" ? (
                      <span style={{ fontSize: 34 }}>{s.value}</span>
                    ) : (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={s.url}
                        alt={s.label}
                        className="sticker-img"
                        style={{ borderRadius: `${s.radius ?? 12}%` }}
                      />
                    )}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>
                      {s.label || (s.type === "emoji" ? s.value : s.id)}
                    </div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {s.id}
                      {s.type === "image" ? ` · r=${s.radius ?? 12}%` : ""}
                    </div>
                    {s.hidden && <span className="hidden-badge">Hidden</span>}
                  </div>
                </div>

                {isEditing && (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <input
                      type="text"
                      value={editStickerLabel}
                      onChange={(e) => setEditStickerLabel(e.target.value)}
                      className="input"
                      placeholder="Label"
                    />
                    {s.type === "image" && (
                      <label style={{ fontSize: 12 }}>
                        Radius {editStickerRadius}%
                        <input
                          type="range"
                          min={0}
                          max={50}
                          value={editStickerRadius}
                          onChange={(e) =>
                            setEditStickerRadius(parseInt(e.target.value, 10))
                          }
                          style={{ width: "100%" }}
                        />
                      </label>
                    )}
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-sm"
                        onClick={async () => {
                          await handlePatchSticker(s.id, {
                            label: editStickerLabel,
                            ...(s.type === "image"
                              ? { radius: editStickerRadius }
                              : {}),
                          });
                          setEditingStickerId(null);
                        }}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        className="btn-ghost btn-sm"
                        onClick={() => setEditingStickerId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    disabled={globalIndex <= 0}
                    onClick={() => handlePatchSticker(s.id, { move: "up" })}
                  >
                    Up
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    disabled={globalIndex >= stickers.length - 1}
                    onClick={() => handlePatchSticker(s.id, { move: "down" })}
                  >
                    Down
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    onClick={() => {
                      setEditingStickerId(s.id);
                      setEditStickerLabel(
                        s.label || (s.type === "emoji" ? s.value : s.id)
                      );
                      setEditStickerRadius(
                        s.type === "image" ? s.radius ?? 12 : 12
                      );
                    }}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    className="btn-ghost btn-sm"
                    onClick={() =>
                      handlePatchSticker(s.id, { hidden: !s.hidden })
                    }
                  >
                    {s.hidden ? "Show" : "Hide"}
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() =>
                      setPendingDelete({
                        kind: "sticker",
                        id: s.id,
                        label: s.label || s.id,
                      })
                    }
                  >
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Memes Studio */}
      <section
        className="card"
        style={{ display: "flex", flexDirection: "column", gap: 16 }}
      >
        <div className="room-top-row">
          <h2 style={{ margin: 0 }}>Post-Match Memes</h2>
          <div style={{ display: "flex", gap: 6 }}>
            {(
              [
                { id: "win", label: "Win" },
                { id: "loss", label: "Loss" },
                { id: "draw", label: "Draw" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setMemeTab(t.id)}
                className={`btn-ghost btn-sm ${
                  memeTab === t.id ? "is-active-filter" : ""
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: "flex", gap: 6 }}>
          {(
            [
              { id: "all", label: "All" },
              { id: "visible", label: "Visible only" },
              { id: "hidden", label: "Hidden only" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setMemeFilter(f.id)}
              className={`btn-ghost btn-sm ${
                memeFilter === f.id ? "is-active-filter" : ""
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={handleAddMeme}
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 12,
            padding: 14,
            borderRadius: 12,
            border: "1px solid rgba(255,255,255,0.12)",
            background: "rgba(0,0,0,0.25)",
          }}
        >
          <div className="input-row" style={{ flexWrap: "wrap", alignItems: "center" }}>
            <button
              type="button"
              onClick={() => setMemeSource("upload")}
              className={`btn-ghost btn-sm ${
                memeSource === "upload" ? "is-active-filter" : ""
              }`}
            >
              Upload & Crop
            </button>
            <button
              type="button"
              onClick={() => setMemeSource("url")}
              className={`btn-ghost btn-sm ${
                memeSource === "url" ? "is-active-filter" : ""
              }`}
            >
              GitHub Raw URL
            </button>
            <input
              type="text"
              placeholder="id (optional)"
              value={memeId}
              onChange={(e) => setMemeId(e.target.value)}
              className="input"
              style={{ maxWidth: 160 }}
            />
            <input
              type="text"
              required
              placeholder="Funny caption shown under YOU WON / YOU LOST"
              value={memeText}
              onChange={(e) => setMemeText(e.target.value)}
              className="input"
              style={{ flex: 1, minWidth: 220 }}
            />
          </div>

          <div className="input-row" style={{ flexWrap: "wrap", alignItems: "center" }}>
            {memeSource === "upload" && (
              <>
                <input
                  ref={memeFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  style={{ display: "none" }}
                  onChange={(e) => onSelectFile(e, "meme")}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => memeFileRef.current?.click()}
                  className="btn btn-secondary btn-sm"
                >
                  {uploading ? "Uploading..." : "Choose meme image (1:1 or 4:5)"}
                </button>
              </>
            )}

            <input
              type="url"
              required
              placeholder="https://raw.githubusercontent.com/... or Blob URL"
              value={memeUrl}
              onChange={(e) => setMemeUrl(e.target.value)}
              className="input"
              style={{ flex: 1, minWidth: 220 }}
            />

            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12 }}>
              <span>Radius {memeRadius}%</span>
              <input
                type="range"
                min={0}
                max={50}
                value={memeRadius}
                onChange={(e) => setMemeRadius(parseInt(e.target.value, 10))}
              />
            </label>
          </div>

          <div>
            <button type="submit" className="btn btn-sm">
              Add {memeTab.toUpperCase()} Meme
            </button>
          </div>
        </form>

        {filteredMemes.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>
            No {memeTab} memes in this view yet. Empty categories fall back to
            title + default caption.
          </p>
        ) : (
          <div className="admin-grid">
            {filteredMemes.map((m, idx) => {
              const isEditing = editingMemeId === m.id;
              return (
                <div
                  key={m.id}
                  className={`admin-item-card ${m.hidden ? "is-hidden-item" : ""}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={m.imageUrl}
                    alt={m.funnyText}
                    style={{
                      width: "100%",
                      height: 170,
                      objectFit: "cover",
                      borderRadius: `${m.radius ?? 12}%`,
                    }}
                  />
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>
                      {m.funnyText}
                    </div>
                    <div className="muted" style={{ fontSize: 12 }}>
                      {m.id} · r={m.radius ?? 12}%
                    </div>
                    {m.hidden && <span className="hidden-badge">Hidden</span>}
                  </div>

                  {isEditing && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                      <input
                        type="text"
                        value={editMemeText}
                        onChange={(e) => setEditMemeText(e.target.value)}
                        className="input"
                      />
                      <label style={{ fontSize: 12 }}>
                        Radius {editMemeRadius}%
                        <input
                          type="range"
                          min={0}
                          max={50}
                          value={editMemeRadius}
                          onChange={(e) =>
                            setEditMemeRadius(parseInt(e.target.value, 10))
                          }
                          style={{ width: "100%" }}
                        />
                      </label>
                      <div style={{ display: "flex", gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          onClick={async () => {
                            await handlePatchMeme(m.id, {
                              funnyText: editMemeText,
                              radius: editMemeRadius,
                            });
                            setEditingMemeId(null);
                          }}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className="btn-ghost btn-sm"
                          onClick={() => setEditingMemeId(null)}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      disabled={idx <= 0}
                      onClick={() => handlePatchMeme(m.id, { move: "up" })}
                    >
                      Up
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      disabled={idx >= memesInTab.length - 1}
                      onClick={() => handlePatchMeme(m.id, { move: "down" })}
                    >
                      Down
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      onClick={() => {
                        setEditingMemeId(m.id);
                        setEditMemeText(m.funnyText);
                        setEditMemeRadius(m.radius ?? 12);
                      }}
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      className="btn-ghost btn-sm"
                      onClick={() =>
                        handlePatchMeme(m.id, { hidden: !m.hidden })
                      }
                    >
                      {m.hidden ? "Show" : "Hide"}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() =>
                        setPendingDelete({
                          kind: "meme",
                          id: m.id,
                          label: m.funnyText,
                        })
                      }
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Default Theme */}
      <section
        className="card"
        style={{ display: "flex", flexDirection: "column", gap: 16 }}
      >
        <h2 style={{ margin: 0 }}>Default Theme</h2>
        <div className="theme-grid">
          {THEMES.map((theme) => (
            <button
              key={theme.id}
              type="button"
              onClick={() => handleThemeSelect(theme.id)}
              className={`theme-card ${
                theme.id === defaultThemeId ? "is-active" : ""
              }`}
            >
              <div
                className="theme-swatch"
                style={{ background: theme.gradient }}
              />
              <div style={{ fontWeight: 700 }}>{theme.name}</div>
              <div className="muted" style={{ fontSize: 12 }}>
                {theme.id === defaultThemeId
                  ? "Active default"
                  : "Click to activate"}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Active Rooms */}
      <section
        className="card"
        style={{ display: "flex", flexDirection: "column", gap: 16 }}
      >
        <h2 style={{ margin: 0 }}>Active Rooms ({rooms.length})</h2>
        <table className="admin-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Round</th>
              <th>Seats</th>
              <th>Status</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {rooms.map((r) => (
              <tr key={r.id}>
                <td>{r.id}</td>
                <td>{r.round}</td>
                <td>
                  {r.hasX ? "X" : "-"} / {r.hasO ? "O" : "-"}
                </td>
                <td>
                  {r.winner === "draw"
                    ? "Draw"
                    : r.winner
                    ? `${r.winner} won`
                    : `${r.turn}'s turn`}
                </td>
                <td>
                  <div style={{ display: "flex", gap: 8 }}>
                    <Link href={`/room/${r.id}`} className="btn-ghost btn-sm">
                      Open
                    </Link>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => handleDeleteRoom(r.id)}
                    >
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {cropJob && (
        <ImageCropperModal
          file={cropJob.file}
          mode={cropJob.mode}
          initialRadius={cropJob.initialRadius}
          onCancel={() => setCropJob(null)}
          onConfirm={(blob, radius) => handleCropConfirm(blob, radius)}
        />
      )}

      {pendingDelete && (
        <div
          className="overlay-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm deletion"
        >
          <div className="overlay-card" style={{ maxWidth: 380 }}>
            <h3 style={{ margin: 0 }}>
              Delete {pendingDelete.kind === "sticker" ? "sticker" : "meme"}?
            </h3>
            <p className="muted" style={{ margin: 0 }}>
              Are you sure you want to permanently delete{" "}
              <strong>{pendingDelete.label}</strong>? You can use Hide instead
              to keep it saved.
            </p>
            <div style={{ display: "flex", gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary"
                style={{ flex: 1 }}
                onClick={() => setPendingDelete(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                style={{ flex: 1 }}
                onClick={handleConfirmDelete}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
