import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Eye,
  EyeOff,
  ExternalLink,
  Lock,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { ForeheadBoard } from "../components/ForeheadBoard";
import { ImageCropperModal } from "../components/ImageCropperModal";
import { DEFAULT_BOARD_CONFIG, type BoardConfig } from "../config/board";
import { THEMES } from "../config/themes";
import type { Cell } from "../lib/game";
import type { MemeCategory, MemeItem } from "../lib/memes";
import { validateStickerImageUrl, type Sticker } from "../lib/stickers";

interface AdminRoomRow {
  id: string;
  round: number;
  turn: "X" | "O";
  winner: "X" | "O" | "draw" | null;
  hasX: boolean;
  hasO: boolean;
  createdAt: number;
  expiresAt: number;
}

type VisibilityFilter = "all" | "visible" | "hidden";

interface AdminPageProps {
  onNavigate: (path: string) => void;
  onDefaultThemeChanged: (themeId: string) => void;
  onBoardConfigChanged: (config: BoardConfig) => void;
}

const ADMIN_HEADERS = {
  "Content-Type": "application/json",
  "X-Requested-With": "XMLHttpRequest",
};

const CALIBRATION_SAMPLE_BOARD: Cell[] = [
  "X",
  null,
  "O",
  null,
  "X",
  null,
  null,
  null,
  "O",
];

export function AdminPage({
  onNavigate,
  onDefaultThemeChanged,
  onBoardConfigChanged,
}: AdminPageProps) {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [requiresSetup, setRequiresSetup] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSubmitting, setAuthSubmitting] = useState(false);

  // Admin data
  const [stickers, setStickers] = useState<Sticker[]>([]);
  const [memes, setMemes] = useState<MemeItem[]>([]);
  const [defaultThemeId, setDefaultThemeId] = useState<string>("maroon-night");
  const [rooms, setRooms] = useState<AdminRoomRow[]>([]);
  const [boardDraft, setBoardDraft] =
    useState<BoardConfig>(DEFAULT_BOARD_CONFIG);
  const [savingBoard, setSavingBoard] = useState(false);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);

  // Filters
  const [stickerFilter, setStickerFilter] = useState<VisibilityFilter>("all");
  const [memeTab, setMemeTab] = useState<MemeCategory>("win");
  const [memeFilter, setMemeFilter] = useState<VisibilityFilter>("all");

  // Add Sticker state
  const [stickerMode, setStickerMode] = useState<"upload" | "url" | "emoji">(
    "upload"
  );
  const [stickerId, setStickerId] = useState("");
  const [stickerLabel, setStickerLabel] = useState("");
  const [stickerValue, setStickerValue] = useState("");
  const [stickerUrl, setStickerUrl] = useState("");
  const [stickerRadius, setStickerRadius] = useState(12);
  const [uploadingSticker, setUploadingSticker] = useState(false);
  const stickerFileRef = useRef<HTMLInputElement>(null);

  // Add Meme state
  const [memeMode, setMemeMode] = useState<"upload" | "url">("upload");
  const [memeId, setMemeId] = useState("");
  const [memeUrl, setMemeUrl] = useState("");
  const [memeFunnyText, setMemeFunnyText] = useState("");
  const [memeRadius, setMemeRadius] = useState(12);
  const [uploadingMeme, setUploadingMeme] = useState(false);
  const memeFileRef = useRef<HTMLInputElement>(null);

  // Cropper modal state
  const [cropTarget, setCropTarget] = useState<{
    mode: "sticker" | "meme";
    file: File;
  } | null>(null);

  // Inline edit state for sticker / meme
  const [editingStickerId, setEditingStickerId] = useState<string | null>(null);
  const [editingStickerLabel, setEditingStickerLabel] = useState("");
  const [editingStickerRadius, setEditingStickerRadius] = useState(12);

  const [editingMemeId, setEditingMemeId] = useState<string | null>(null);
  const [editingMemeText, setEditingMemeText] = useState("");
  const [editingMemeRadius, setEditingMemeRadius] = useState(12);

  // In-app delete confirmation modal
  const [confirmDelete, setConfirmDelete] = useState<{
    kind: "sticker" | "meme";
    id: string;
    label: string;
  } | null>(null);

  const loadDashboardData = useCallback(async () => {
    setActionError(null);
    try {
      const [stickersRes, memesRes, themeRes, roomsRes, boardRes] =
        await Promise.all([
          fetch("/api/admin/stickers", { credentials: "same-origin" }),
          fetch("/api/admin/memes", { credentials: "same-origin" }),
          fetch("/api/admin/theme", { credentials: "same-origin" }),
          fetch("/api/admin/rooms", { credentials: "same-origin" }),
          fetch("/api/admin/board", { credentials: "same-origin" }),
        ]);

      if (stickersRes.status === 401) {
        setAuthenticated(false);
        return;
      }

      if (stickersRes.ok) {
        const sData = (await stickersRes.json()) as { stickers: Sticker[] };
        setStickers(sData.stickers);
      }
      if (memesRes.ok) {
        const mData = (await memesRes.json()) as { memes: MemeItem[] };
        setMemes(mData.memes);
      }
      if (themeRes.ok) {
        const tData = (await themeRes.json()) as { themeId: string };
        setDefaultThemeId(tData.themeId);
      }
      if (roomsRes.ok) {
        const rData = (await roomsRes.json()) as { rooms: AdminRoomRow[] };
        setRooms(rData.rooms);
      }
      if (boardRes.ok) {
        const bData = (await boardRes.json()) as { boardConfig: BoardConfig };
        if (bData.boardConfig) {
          setBoardDraft(bData.boardConfig);
        }
      }
    } catch {
      setActionError("Failed to load admin data.");
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/admin/status", { credentials: "same-origin" })
      .then((res) => res.json())
      .then((data: { authenticated: boolean; requiresSetup: boolean }) => {
        if (!active) return;
        setAuthenticated(data.authenticated);
        setRequiresSetup(data.requiresSetup);
        setCheckingAuth(false);
        if (data.authenticated) {
          void loadDashboardData();
        }
      })
      .catch(() => {
        if (active) setCheckingAuth(false);
      });
    return () => {
      active = false;
    };
  }, [loadDashboardData]);

  async function handleAuthSubmit(e: FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setAuthSubmitting(true);
    try {
      const endpoint = requiresSetup ? "/api/admin/setup" : "/api/admin/login";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: ADMIN_HEADERS,
        credentials: "same-origin",
        body: JSON.stringify({ password: passwordInput }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || "Authentication failed");
      }
      setPasswordInput("");
      setRequiresSetup(false);
      setAuthenticated(true);
      await loadDashboardData();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setAuthSubmitting(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/admin/logout", {
      method: "POST",
      headers: ADMIN_HEADERS,
      credentials: "same-origin",
    });
    setAuthenticated(false);
  }

  async function uploadCroppedBlob(blob: Blob, filename: string): Promise<string> {
    const formData = new FormData();
    formData.append("file", blob, filename);
    const res = await fetch("/api/admin/upload", {
      method: "POST",
      headers: { "X-Requested-With": "XMLHttpRequest" },
      credentials: "same-origin",
      body: formData,
    });
    const data = (await res.json().catch(() => ({}))) as {
      url?: string;
      error?: string;
    };
    if (!res.ok || !data.url) {
      throw new Error(data.error || "Upload failed");
    }
    return data.url;
  }

  function handleSelectStickerFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCropTarget({ mode: "sticker", file });
    e.target.value = "";
  }

  function handleSelectMemeFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setCropTarget({ mode: "meme", file });
    e.target.value = "";
  }

  async function handleCropConfirm(blob: Blob, chosenRadius: number) {
    if (!cropTarget) return;
    const { mode } = cropTarget;
    setCropTarget(null);
    setActionError(null);

    if (mode === "sticker") {
      setUploadingSticker(true);
      try {
        const url = await uploadCroppedBlob(blob, "sticker.png");
        setStickerUrl(url);
        setStickerRadius(chosenRadius);
        setActionSuccess("Cropped 256×256 sticker uploaded. Add ID & label to save.");
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Upload failed");
      } finally {
        setUploadingSticker(false);
      }
    } else {
      setUploadingMeme(true);
      try {
        const url = await uploadCroppedBlob(blob, "meme.png");
        setMemeUrl(url);
        setMemeRadius(chosenRadius);
        setActionSuccess("Cropped meme uploaded. Enter caption to save.");
      } catch (err) {
        setActionError(err instanceof Error ? err.message : "Upload failed");
      } finally {
        setUploadingMeme(false);
      }
    }
  }

  async function handleSaveBoardConfig(e: FormEvent) {
    e.preventDefault();
    setActionError(null);
    setActionSuccess(null);

    const trimmedUrl = boardDraft.imageUrl.trim();
    if (trimmedUrl.length > 0) {
      const check = validateStickerImageUrl(trimmedUrl, {
        allowLocalUploads: true,
        allowBundledAssets: true,
      });
      if (!check.valid) {
        setActionError(check.error || "Forehead image URL must be HTTPS");
        return;
      }
    }

    setSavingBoard(true);
    try {
      const res = await fetch("/api/admin/board", {
        method: "PUT",
        headers: ADMIN_HEADERS,
        credentials: "same-origin",
        body: JSON.stringify({
          imageUrl: trimmedUrl,
          box: boardDraft.box,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        boardConfig?: BoardConfig;
      };
      if (!res.ok) {
        throw new Error(data.error || "Failed to save board configuration");
      }
      if (data.boardConfig) {
        setBoardDraft(data.boardConfig);
        onBoardConfigChanged(data.boardConfig);
      }
      setActionSuccess(
        "Forehead photo and grid box coordinates saved permanently."
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Could not save board config"
      );
    } finally {
      setSavingBoard(false);
    }
  }

  async function handleCopyBoardSnippet() {
    const snippet = `export const BOARD_BOX = {\n  left: ${boardDraft.box.left},\n  top: ${boardDraft.box.top},\n  width: ${boardDraft.box.width},\n  height: ${boardDraft.box.height},\n};`;
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedSnippet(true);
      window.setTimeout(() => setCopiedSnippet(false), 2000);
    } catch {
      setCopiedSnippet(false);
    }
  }

  async function handleAddSticker(e: FormEvent) {
    e.preventDefault();
    setActionError(null);
    setActionSuccess(null);

    const trimmedId = stickerId.trim();
    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(trimmedId)) {
      setActionError(
        "Sticker ID must be 1–32 letters, numbers, dashes, or underscores."
      );
      return;
    }

    if (stickerMode !== "emoji") {
      if (!stickerLabel.trim()) {
        setActionError("Label is required for image stickers.");
        return;
      }
      const check = validateStickerImageUrl(stickerUrl, {
        allowLocalUploads: true,
      });
      if (!check.valid) {
        setActionError(check.error || "Invalid HTTPS URL");
        return;
      }
    }

    try {
      const res = await fetch("/api/admin/stickers", {
        method: "POST",
        headers: ADMIN_HEADERS,
        credentials: "same-origin",
        body: JSON.stringify({
          id: trimmedId,
          type: stickerMode === "emoji" ? "emoji" : "image",
          label: stickerLabel.trim() || stickerValue.trim(),
          value: stickerValue.trim(),
          url: stickerUrl.trim(),
          radius: stickerRadius,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        stickers?: Sticker[];
      };
      if (!res.ok) {
        throw new Error(data.error || "Failed to add sticker");
      }
      if (data.stickers) setStickers(data.stickers);
      setStickerId("");
      setStickerLabel("");
      setStickerValue("");
      setStickerUrl("");
      setStickerRadius(12);
      setActionSuccess(`Added sticker "${trimmedId}".`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Error adding sticker");
    }
  }

  async function handlePatchSticker(
    id: string,
    payload: {
      hidden?: boolean;
      label?: string;
      radius?: number;
      move?: "up" | "down";
    }
  ) {
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await fetch(`/api/admin/stickers/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: ADMIN_HEADERS,
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        stickers?: Sticker[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Update failed");
      if (data.stickers) setStickers(data.stickers);
      setEditingStickerId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Update failed");
    }
  }

  async function handleAddMeme(e: FormEvent) {
    e.preventDefault();
    setActionError(null);
    setActionSuccess(null);

    const trimmedId =
      memeId.trim() || `${memeTab}-${Date.now().toString(36)}`;
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(trimmedId)) {
      setActionError("Meme ID must be alphanumeric, dash, or underscore.");
      return;
    }

    if (!memeFunnyText.trim()) {
      setActionError("Caption (funny text) is required.");
      return;
    }

    const check = validateStickerImageUrl(memeUrl, {
      allowLocalUploads: true,
      allowBundledAssets: true,
    });
    if (!check.valid) {
      setActionError(check.error || "Invalid meme image URL");
      return;
    }

    try {
      const res = await fetch("/api/admin/memes", {
        method: "POST",
        headers: ADMIN_HEADERS,
        credentials: "same-origin",
        body: JSON.stringify({
          id: trimmedId,
          category: memeTab,
          imageUrl: memeUrl.trim(),
          funnyText: memeFunnyText.trim(),
          radius: memeRadius,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        memes?: MemeItem[];
      };
      if (!res.ok) throw new Error(data.error || "Failed to add meme");
      if (data.memes) setMemes(data.memes);
      setMemeId("");
      setMemeUrl("");
      setMemeFunnyText("");
      setMemeRadius(12);
      setActionSuccess(`Added meme "${trimmedId}" to ${memeTab}.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Error adding meme");
    }
  }

  async function handlePatchMeme(
    id: string,
    payload: {
      hidden?: boolean;
      funnyText?: string;
      radius?: number;
      move?: "up" | "down";
    }
  ) {
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await fetch(`/api/admin/memes/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: ADMIN_HEADERS,
        credentials: "same-origin",
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as {
        memes?: MemeItem[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Update failed");
      if (data.memes) setMemes(data.memes);
      setEditingMemeId(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Update failed");
    }
  }

  async function executeConfirmedDelete() {
    if (!confirmDelete) return;
    setActionError(null);
    setActionSuccess(null);
    try {
      const url =
        confirmDelete.kind === "sticker"
          ? `/api/admin/stickers/${encodeURIComponent(confirmDelete.id)}`
          : `/api/admin/memes/${encodeURIComponent(confirmDelete.id)}`;
      const res = await fetch(url, {
        method: "DELETE",
        headers: ADMIN_HEADERS,
        credentials: "same-origin",
      });
      const data = (await res.json()) as {
        stickers?: Sticker[];
        memes?: MemeItem[];
        error?: string;
      };
      if (!res.ok) throw new Error(data.error || "Delete failed");
      if (confirmDelete.kind === "sticker" && data.stickers) {
        setStickers(data.stickers);
      } else if (confirmDelete.kind === "meme" && data.memes) {
        setMemes(data.memes);
      }
      setActionSuccess(`Deleted "${confirmDelete.label}".`);
      setConfirmDelete(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Delete failed");
    }
  }

  async function handleSelectDefaultTheme(themeId: string) {
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await fetch("/api/admin/theme", {
        method: "PUT",
        headers: ADMIN_HEADERS,
        credentials: "same-origin",
        body: JSON.stringify({ themeId }),
      });
      const data = (await res.json()) as { themeId?: string; error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to update theme");
      if (data.themeId) {
        setDefaultThemeId(data.themeId);
        onDefaultThemeChanged(data.themeId);
        setActionSuccess("Default site theme updated.");
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Theme update failed");
    }
  }

  async function handleDeleteRoom(id: string) {
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/rooms?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: ADMIN_HEADERS,
        credentials: "same-origin",
      });
      if (!res.ok) throw new Error("Could not delete room");
      setRooms((prev) => prev.filter((r) => r.id !== id));
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Delete room failed");
    }
  }

  if (checkingAuth) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-20 text-center">
        <p className="text-slate-300">Checking admin session...</p>
      </main>
    );
  }

  if (!authenticated) {
    return (
      <main className="mx-auto max-w-md px-4 py-16">
        <div
          className="rounded-2xl border p-6 sm:p-8 space-y-6 backdrop-blur-md"
          style={{
            backgroundColor: "var(--theme-surface)",
            borderColor: "var(--theme-border)",
          }}
        >
          <div className="space-y-2">
            <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-white/10 text-white">
              <Lock className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-bold text-white">
              {requiresSetup ? "Claim Admin Access" : "Admin Sign In"}
            </h1>
            <p className="text-sm text-slate-300">
              {requiresSetup
                ? "No ADMIN_PASSWORD secret is configured in the environment yet. Choose a password (min 6 characters) to lock this admin panel."
                : "Enter the server ADMIN_PASSWORD to manage stickers, memes, forehead calibration, themes, and active rooms."}
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="admin-password"
                className="block text-sm font-medium text-slate-200"
              >
                {requiresSetup ? "Create Admin Password" : "Admin Password"}
              </label>
              <input
                id="admin-password"
                type="password"
                required
                minLength={requiresSetup ? 6 : 1}
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter password"
                className="w-full rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-white placeholder:text-slate-500 focus:border-white/40 focus:outline-none"
              />
            </div>

            {authError && (
              <p role="alert" className="text-sm font-medium text-rose-300">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full rounded-xl px-5 py-3 text-sm font-bold text-white cursor-pointer transition-transform hover:scale-[1.01] disabled:opacity-60"
              style={{ backgroundColor: "var(--theme-accent)" }}
            >
              {authSubmitting
                ? "Verifying..."
                : requiresSetup
                ? "Set Password & Sign In"
                : "Sign In"}
            </button>
          </form>
        </div>
      </main>
    );
  }

  const filteredStickers = stickers.filter((s) => {
    if (stickerFilter === "visible") return !s.hidden;
    if (stickerFilter === "hidden") return s.hidden;
    return true;
  });

  const categoryMemes = memes.filter((m) => m.category === memeTab);
  const filteredMemes = categoryMemes.filter((m) => {
    if (memeFilter === "visible") return !m.hidden;
    if (memeFilter === "hidden") return m.hidden;
    return true;
  });

  const updateBoxField = (
    field: "left" | "top" | "width" | "height",
    val: number
  ) => {
    setBoardDraft((prev) => ({
      ...prev,
      box: {
        ...prev.box,
        [field]: Number.isFinite(val) ? val : 0,
      },
    }));
  };

  return (
    <main className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-8 space-y-10">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold text-white tracking-tight">
            Admin Console
          </h1>
          <p className="text-sm text-slate-300 mt-1">
            Manage reaction stickers, result memes, forehead calibration,
            default theme, and active rooms.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void loadDashboardData()}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-black/30 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
          >
            <RefreshCw className="h-4 w-4" />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign out</span>
          </button>
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-3 text-sm text-rose-200"
        >
          {actionError}
        </div>
      )}

      {actionSuccess && (
        <div
          role="status"
          className="rounded-xl border border-emerald-500/40 bg-emerald-950/50 px-4 py-3 text-sm text-emerald-200"
        >
          {actionSuccess}
        </div>
      )}

      {/* Section 1: Reaction Stickers */}
      <section
        className="rounded-2xl border p-6 space-y-6 backdrop-blur-md"
        style={{
          backgroundColor: "var(--theme-surface)",
          borderColor: "var(--theme-border)",
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-white">Reaction Stickers</h2>
            <p className="text-sm text-slate-300">
              Square 72px tiles in the bar, 96px when floating. Crop uploads to
              256×256 or paste a GitHub raw URL.
            </p>
          </div>

          <div className="flex items-center gap-1 rounded-xl border border-white/15 bg-black/40 p-1 self-start">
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
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  stickerFilter === f.id
                    ? "bg-white text-neutral-950"
                    : "text-slate-300 hover:text-white"
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Add Sticker Form */}
        <form
          onSubmit={handleAddSticker}
          className="rounded-xl border border-white/10 bg-black/30 p-4 space-y-4"
        >
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "upload", label: "Upload & Crop (256×256)" },
                { id: "url", label: "GitHub Raw / HTTPS URL" },
                { id: "emoji", label: "Emoji" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setStickerMode(m.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  stickerMode === m.id
                    ? "bg-white/20 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-3">
              <label
                htmlFor="sticker-id"
                className="block text-xs text-slate-400 mb-1"
              >
                ID
              </label>
              <input
                id="sticker-id"
                type="text"
                required
                value={stickerId}
                onChange={(e) => setStickerId(e.target.value)}
                placeholder="e.g. side_eye"
                className="font-mono-tabular w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-white/40 focus:outline-none"
              />
            </div>

            <div className="md:col-span-3">
              <label
                htmlFor="sticker-label"
                className="block text-xs text-slate-400 mb-1"
              >
                Label
              </label>
              <input
                id="sticker-label"
                type="text"
                required={stickerMode !== "emoji"}
                value={stickerLabel}
                onChange={(e) => setStickerLabel(e.target.value)}
                placeholder="e.g. Side-eye"
                className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-white/40 focus:outline-none"
              />
            </div>

            {stickerMode === "emoji" ? (
              <div className="md:col-span-4">
                <label
                  htmlFor="sticker-emoji"
                  className="block text-xs text-slate-400 mb-1"
                >
                  Emoji
                </label>
                <input
                  id="sticker-emoji"
                  type="text"
                  required
                  value={stickerValue}
                  onChange={(e) => setStickerValue(e.target.value)}
                  placeholder="😎"
                  className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-white/40 focus:outline-none"
                />
              </div>
            ) : stickerMode === "upload" ? (
              <div className="md:col-span-4">
                <span className="block text-xs text-slate-400 mb-1">
                  Image File (PNG, JPG, GIF, WebP)
                </span>
                <input
                  ref={stickerFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  onChange={handleSelectStickerFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => stickerFileRef.current?.click()}
                  disabled={uploadingSticker}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 bg-black/40 px-3 py-2 text-sm font-medium text-white hover:bg-white/10 cursor-pointer"
                >
                  <Upload className="h-4 w-4" />
                  <span>
                    {uploadingSticker
                      ? "Uploading..."
                      : stickerUrl
                      ? "Replace cropped image"
                      : "Choose image & crop"}
                  </span>
                </button>
              </div>
            ) : (
              <div className="md:col-span-4">
                <label
                  htmlFor="sticker-url"
                  className="block text-xs text-slate-400 mb-1"
                >
                  GitHub Raw / HTTPS URL
                </label>
                <input
                  id="sticker-url"
                  type="url"
                  required
                  value={stickerUrl}
                  onChange={(e) => setStickerUrl(e.target.value)}
                  placeholder="https://raw.githubusercontent.com/..."
                  className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-white/40 focus:outline-none"
                />
              </div>
            )}

            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-bold text-white cursor-pointer min-h-[38px]"
                style={{ backgroundColor: "var(--theme-accent)" }}
              >
                <Plus className="h-4 w-4" />
                <span>Add</span>
              </button>
            </div>
          </div>

          {stickerMode !== "emoji" && (
            <div className="flex flex-wrap items-center gap-6 pt-2 border-t border-white/10">
              <div className="flex items-center gap-3">
                <div
                  className="h-[72px] w-[72px] shrink-0 overflow-hidden border border-white/20 bg-black/50 flex items-center justify-center text-xs text-slate-500"
                  style={{ borderRadius: `${stickerRadius}%` }}
                >
                  {stickerUrl ? (
                    <img
                      src={stickerUrl}
                      alt="Sticker radius preview"
                      className="h-[72px] w-[72px] object-cover"
                      style={{ borderRadius: `${stickerRadius}%` }}
                    />
                  ) : (
                    <span>72px</span>
                  )}
                </div>
                <div className="w-48 space-y-1">
                  <div className="flex justify-between text-xs text-slate-300">
                    <span>Corner radius</span>
                    <span className="font-mono-tabular">{stickerRadius}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={50}
                    step={1}
                    value={stickerRadius}
                    onChange={(e) =>
                      setStickerRadius(parseInt(e.target.value, 10))
                    }
                    className="w-full accent-[var(--theme-accent)] cursor-pointer"
                  />
                </div>
              </div>
            </div>
          )}
        </form>

        {/* Stickers Square Tile Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredStickers.map((sticker) => {
            const globalIdx = stickers.findIndex((s) => s.id === sticker.id);
            const isEditing = editingStickerId === sticker.id;
            return (
              <div
                key={sticker.id}
                className={`rounded-xl border border-white/15 bg-black/35 p-4 space-y-3 transition-opacity ${
                  sticker.hidden ? "opacity-55" : ""
                }`}
              >
                <div className="flex items-start gap-3.5">
                  <div
                    className="flex h-[72px] w-[72px] shrink-0 items-center justify-center overflow-hidden border border-white/15 bg-black/50 text-4xl"
                    style={{
                      borderRadius:
                        sticker.type === "emoji"
                          ? "14px"
                          : `${sticker.radius ?? 12}%`,
                    }}
                  >
                    {sticker.type === "emoji" ? (
                      <span>{sticker.value}</span>
                    ) : (
                      <img
                        src={sticker.url}
                        alt={sticker.label}
                        referrerPolicy="no-referrer"
                        className="h-[72px] w-[72px] object-cover"
                        style={{ borderRadius: `${sticker.radius ?? 12}%` }}
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white truncate">
                        {sticker.label ||
                          (sticker.type === "emoji"
                            ? sticker.value
                            : sticker.id)}
                      </span>
                      {sticker.hidden && (
                        <span className="rounded bg-white/15 px-1.5 py-0.5 text-[11px] font-medium text-slate-200 shrink-0">
                          Hidden
                        </span>
                      )}
                    </div>
                    <div className="font-mono-tabular text-xs text-slate-400 truncate">
                      {sticker.id}
                      {sticker.type !== "emoji" && ` · ${sticker.radius ?? 12}%`}
                    </div>
                  </div>
                </div>

                {isEditing && (
                  <div className="space-y-2.5 pt-2 border-t border-white/10">
                    <input
                      type="text"
                      value={editingStickerLabel}
                      onChange={(e) => setEditingStickerLabel(e.target.value)}
                      placeholder="Label"
                      className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-1.5 text-sm text-white"
                    />
                    {sticker.type !== "emoji" && (
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs text-slate-300">
                          <span>Corner radius</span>
                          <span className="font-mono-tabular">
                            {editingStickerRadius}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={50}
                          value={editingStickerRadius}
                          onChange={(e) =>
                            setEditingStickerRadius(parseInt(e.target.value, 10))
                          }
                          className="w-full accent-[var(--theme-accent)]"
                        />
                      </div>
                    )}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          void handlePatchSticker(sticker.id, {
                            label: editingStickerLabel,
                            radius:
                              sticker.type !== "emoji"
                                ? editingStickerRadius
                                : undefined,
                          })
                        }
                        className="flex-1 rounded-lg px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                        style={{ backgroundColor: "var(--theme-accent)" }}
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingStickerId(null)}
                        className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-300 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={globalIdx <= 0}
                      onClick={() =>
                        void handlePatchSticker(sticker.id, { move: "up" })
                      }
                      aria-label={`Move ${sticker.id} up`}
                      className="rounded-lg border border-white/15 bg-black/30 p-1.5 text-slate-200 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={globalIdx >= stickers.length - 1}
                      onClick={() =>
                        void handlePatchSticker(sticker.id, { move: "down" })
                      }
                      aria-label={`Move ${sticker.id} down`}
                      className="rounded-lg border border-white/15 bg-black/30 p-1.5 text-slate-200 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingStickerId(sticker.id);
                        setEditingStickerLabel(
                          sticker.label ||
                            (sticker.type === "emoji"
                              ? sticker.value
                              : sticker.id)
                        );
                        setEditingStickerRadius(
                          sticker.type === "emoji" ? 12 : sticker.radius ?? 12
                        );
                      }}
                      aria-label={`Edit ${sticker.id}`}
                      className="rounded-lg border border-white/15 bg-black/30 p-1.5 text-slate-200 hover:bg-white/10 cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {/* Hide is the primary default action */}
                    <button
                      type="button"
                      onClick={() =>
                        void handlePatchSticker(sticker.id, {
                          hidden: !sticker.hidden,
                        })
                      }
                      className="inline-flex items-center gap-1 rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
                    >
                      {sticker.hidden ? (
                        <>
                          <Eye className="h-3.5 w-3.5" />
                          <span>Show</span>
                        </>
                      ) : (
                        <>
                          <EyeOff className="h-3.5 w-3.5" />
                          <span>Hide</span>
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDelete({
                          kind: "sticker",
                          id: sticker.id,
                          label: sticker.label || sticker.id,
                        })
                      }
                      aria-label={`Delete ${sticker.id}`}
                      className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-1.5 text-rose-200 hover:bg-rose-900/50 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: Result Memes */}
      <section
        className="rounded-2xl border p-6 space-y-6 backdrop-blur-md"
        style={{
          backgroundColor: "var(--theme-surface)",
          borderColor: "var(--theme-border)",
        }}
      >
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-white">Result Memes</h2>
            <p className="text-sm text-slate-300">
              Shown once per round to seated players. Win and Loss pick randomly;
              Draw is optional.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Win / Loss / Draw Sub-tabs */}
            <div className="flex items-center gap-1 rounded-xl border border-white/15 bg-black/40 p-1">
              {(["win", "loss", "draw"] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setMemeTab(cat)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-bold capitalize transition-colors cursor-pointer ${
                    memeTab === cat
                      ? "text-white"
                      : "text-slate-300 hover:text-white"
                  }`}
                  style={
                    memeTab === cat
                      ? { backgroundColor: "var(--theme-accent)" }
                      : undefined
                  }
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Visibility Filter */}
            <div className="flex items-center gap-1 rounded-xl border border-white/15 bg-black/40 p-1">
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
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    memeFilter === f.id
                      ? "bg-white text-neutral-950"
                      : "text-slate-300 hover:text-white"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Add Meme Form */}
        <form
          onSubmit={handleAddMeme}
          className="rounded-xl border border-white/10 bg-black/30 p-4 space-y-4"
        >
          <div className="flex items-center gap-2">
            {(
              [
                { id: "upload", label: "Upload & Crop (1:1 or 4:5)" },
                { id: "url", label: "GitHub Raw / HTTPS URL" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMemeMode(m.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  memeMode === m.id
                    ? "bg-white/20 text-white"
                    : "text-slate-400 hover:text-white"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
            <div className="md:col-span-2">
              <label
                htmlFor="meme-id"
                className="block text-xs text-slate-400 mb-1"
              >
                ID (optional)
              </label>
              <input
                id="meme-id"
                type="text"
                value={memeId}
                onChange={(e) => setMemeId(e.target.value)}
                placeholder={`${memeTab}-1`}
                className="font-mono-tabular w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            {memeMode === "upload" ? (
              <div className="md:col-span-4">
                <span className="block text-xs text-slate-400 mb-1">
                  Image File (PNG, JPG, GIF, WebP)
                </span>
                <input
                  ref={memeFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/gif,image/webp"
                  onChange={handleSelectMemeFile}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => memeFileRef.current?.click()}
                  disabled={uploadingMeme}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-white/20 bg-black/40 px-3 py-2 text-sm font-medium text-white hover:bg-white/10 cursor-pointer"
                >
                  <Upload className="h-4 w-4" />
                  <span>
                    {uploadingMeme
                      ? "Uploading..."
                      : memeUrl
                      ? "Replace cropped meme"
                      : "Choose image & crop"}
                  </span>
                </button>
              </div>
            ) : (
              <div className="md:col-span-4">
                <label
                  htmlFor="meme-url"
                  className="block text-xs text-slate-400 mb-1"
                >
                  GitHub Raw / HTTPS URL
                </label>
                <input
                  id="meme-url"
                  type="url"
                  required
                  value={memeUrl}
                  onChange={(e) => setMemeUrl(e.target.value)}
                  placeholder="https://raw.githubusercontent.com/..."
                  className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-slate-500"
                />
              </div>
            )}

            <div className="md:col-span-4">
              <label
                htmlFor="meme-caption"
                className="block text-xs text-slate-400 mb-1"
              >
                Funny Caption (below YOU WON / YOU LOST)
              </label>
              <input
                id="meme-caption"
                type="text"
                required
                value={memeFunnyText}
                onChange={(e) => setMemeFunnyText(e.target.value)}
                placeholder="e.g. Forehead undefeated."
                className="w-full rounded-lg border border-white/15 bg-black/40 px-3 py-2 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div className="md:col-span-2">
              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-bold text-white cursor-pointer min-h-[38px]"
                style={{ backgroundColor: "var(--theme-accent)" }}
              >
                <Plus className="h-4 w-4" />
                <span>Add Meme</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-4 pt-2 border-t border-white/10">
            {memeUrl && (
              <img
                src={memeUrl}
                alt="Meme preview"
                className="h-16 w-16 object-cover border border-white/20"
                style={{ borderRadius: `${memeRadius}%` }}
              />
            )}
            <div className="w-52 space-y-1">
              <div className="flex justify-between text-xs text-slate-300">
                <span>Corner radius</span>
                <span className="font-mono-tabular">{memeRadius}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={50}
                value={memeRadius}
                onChange={(e) => setMemeRadius(parseInt(e.target.value, 10))}
                className="w-full accent-[var(--theme-accent)] cursor-pointer"
              />
            </div>
          </div>
        </form>

        {/* Memes Grid */}
        {filteredMemes.length === 0 ? (
          <p className="text-sm text-slate-400 py-4">
            No {memeFilter === "all" ? "" : `${memeFilter} `}memes in{" "}
            <strong className="capitalize">{memeTab}</strong>.{" "}
            {memeTab === "draw" &&
              "When empty, draw overlays display the fixed title and default caption."}
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredMemes.map((meme, idx) => {
              const isEditing = editingMemeId === meme.id;
              return (
                <div
                  key={meme.id}
                  className={`rounded-xl border border-white/15 bg-black/35 p-4 space-y-3 transition-opacity ${
                    meme.hidden ? "opacity-55" : ""
                  }`}
                >
                  <div className="relative overflow-hidden bg-black/40 border border-white/10">
                    <img
                      src={meme.imageUrl}
                      alt={meme.funnyText}
                      referrerPolicy="no-referrer"
                      className="block w-full aspect-square object-cover"
                      style={{ borderRadius: `${meme.radius ?? 12}%` }}
                    />
                    {meme.hidden && (
                      <span className="absolute top-2 right-2 rounded bg-black/80 px-2 py-0.5 text-xs font-semibold text-slate-200 border border-white/20">
                        Hidden
                      </span>
                    )}
                  </div>

                  <div className="space-y-1">
                    <p className="text-sm font-medium text-white line-clamp-2">
                      {meme.funnyText}
                    </p>
                    <p className="font-mono-tabular text-xs text-slate-400">
                      {meme.id} · {meme.radius ?? 12}%
                    </p>
                  </div>

                  {isEditing && (
                    <div className="space-y-2.5 pt-2 border-t border-white/10">
                      <input
                        type="text"
                        value={editingMemeText}
                        onChange={(e) => setEditingMemeText(e.target.value)}
                        placeholder="Caption"
                        className="w-full rounded-lg border border-white/15 bg-black/50 px-3 py-1.5 text-sm text-white"
                      />
                      <div className="space-y-1">
                        <div className="flex justify-between text-xs text-slate-300">
                          <span>Corner radius</span>
                          <span className="font-mono-tabular">
                            {editingMemeRadius}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={50}
                          value={editingMemeRadius}
                          onChange={(e) =>
                            setEditingMemeRadius(parseInt(e.target.value, 10))
                          }
                          className="w-full accent-[var(--theme-accent)]"
                        />
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            void handlePatchMeme(meme.id, {
                              funnyText: editingMemeText,
                              radius: editingMemeRadius,
                            })
                          }
                          className="flex-1 rounded-lg px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                          style={{ backgroundColor: "var(--theme-accent)" }}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingMemeId(null)}
                          className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-300 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() =>
                          void handlePatchMeme(meme.id, { move: "up" })
                        }
                        aria-label={`Move ${meme.id} up`}
                        className="rounded-lg border border-white/15 bg-black/30 p-1.5 text-slate-200 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === filteredMemes.length - 1}
                        onClick={() =>
                          void handlePatchMeme(meme.id, { move: "down" })
                        }
                        aria-label={`Move ${meme.id} down`}
                        className="rounded-lg border border-white/15 bg-black/30 p-1.5 text-slate-200 hover:bg-white/10 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingMemeId(meme.id);
                          setEditingMemeText(meme.funnyText);
                          setEditingMemeRadius(meme.radius ?? 12);
                        }}
                        aria-label={`Edit ${meme.id}`}
                        className="rounded-lg border border-white/15 bg-black/30 p-1.5 text-slate-200 hover:bg-white/10 cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          void handlePatchMeme(meme.id, {
                            hidden: !meme.hidden,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-white/20 cursor-pointer"
                      >
                        {meme.hidden ? (
                          <>
                            <Eye className="h-3.5 w-3.5" />
                            <span>Show</span>
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3.5 w-3.5" />
                            <span>Hide</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDelete({
                            kind: "meme",
                            id: meme.id,
                            label: meme.funnyText,
                          })
                        }
                        aria-label={`Delete ${meme.id}`}
                        className="rounded-lg border border-rose-500/30 bg-rose-950/30 p-1.5 text-rose-200 hover:bg-rose-900/50 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Section 3: Forehead Photo & Box Calibration */}
      <section
        className="rounded-2xl border p-6 space-y-6 backdrop-blur-md"
        style={{
          backgroundColor: "var(--theme-surface)",
          borderColor: "var(--theme-border)",
        }}
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-xl font-bold text-white">
              Forehead Photo & Grid Calibration
            </h2>
            <p className="text-sm text-slate-300">
              Set a permanent GitHub raw image URL and tune the 3x3 marker box
              percentages.
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyBoardSnippet}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-black/30 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
          >
            {copiedSnippet ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" />
                <span>Copied config</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copy config/board.ts</span>
              </>
            )}
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <form
            onSubmit={handleSaveBoardConfig}
            className="lg:col-span-7 space-y-5"
          >
            <div className="space-y-1.5">
              <label
                htmlFor="forehead-url"
                className="block text-sm font-medium text-slate-200"
              >
                Forehead Image URL (GitHub Raw or HTTPS, leave blank for default)
              </label>
              <input
                id="forehead-url"
                type="url"
                value={boardDraft.imageUrl}
                onChange={(e) =>
                  setBoardDraft((prev) => ({
                    ...prev,
                    imageUrl: e.target.value,
                  }))
                }
                placeholder="https://raw.githubusercontent.com/username/repo/main/forehead.jpg"
                className="w-full rounded-xl border border-white/15 bg-black/40 px-4 py-2.5 text-sm text-white placeholder:text-slate-500 focus:border-white/40 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {(
                [
                  { key: "left", label: "Left (%)", min: 0, max: 85 },
                  { key: "top", label: "Top (%)", min: 0, max: 85 },
                  { key: "width", label: "Width (%)", min: 10, max: 100 },
                  { key: "height", label: "Height (%)", min: 10, max: 100 },
                ] as const
              ).map((item) => (
                <div
                  key={item.key}
                  className="rounded-xl border border-white/10 bg-black/30 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <label
                      htmlFor={`box-${item.key}`}
                      className="font-medium text-slate-200"
                    >
                      {item.label}
                    </label>
                    <input
                      id={`box-${item.key}`}
                      type="number"
                      step="0.5"
                      min={item.min}
                      max={item.max}
                      value={boardDraft.box[item.key]}
                      onChange={(e) =>
                        updateBoxField(item.key, parseFloat(e.target.value))
                      }
                      className="font-mono-tabular w-20 rounded-md border border-white/15 bg-black/50 px-2 py-1 text-right text-xs text-white focus:border-white/40 focus:outline-none"
                    />
                  </div>
                  <input
                    type="range"
                    min={item.min}
                    max={item.max}
                    step="0.5"
                    value={boardDraft.box[item.key]}
                    onChange={(e) =>
                      updateBoxField(item.key, parseFloat(e.target.value))
                    }
                    className="w-full accent-[var(--theme-accent)] cursor-pointer"
                  />
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={savingBoard}
                className="inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-bold text-white cursor-pointer transition-transform hover:scale-[1.01] disabled:opacity-60"
                style={{ backgroundColor: "var(--theme-accent)" }}
              >
                <Save className="h-4 w-4" />
                <span>{savingBoard ? "Saving..." : "Save Board Config"}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setBoardDraft((prev) => ({
                    ...prev,
                    box: { left: 24, top: 4, width: 52, height: 30 },
                  }))
                }
                className="rounded-xl border border-white/15 bg-black/30 px-4 py-2.5 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
              >
                Preset: Square Close-up (24 / 4 / 52 / 30)
              </button>

              <button
                type="button"
                onClick={() => setBoardDraft(DEFAULT_BOARD_CONFIG)}
                className="rounded-xl border border-white/15 bg-black/30 px-4 py-2.5 text-xs font-medium text-slate-300 hover:bg-white/10 transition-colors cursor-pointer"
              >
                Reset Default
              </button>
            </div>
          </form>

          <div className="lg:col-span-5 space-y-2">
            <div className="flex items-center justify-between text-xs text-slate-400 px-1">
              <span>Live Calibration Preview</span>
              <span className="font-mono-tabular">
                {boardDraft.box.left}% · {boardDraft.box.top}% ·{" "}
                {boardDraft.box.width}% × {boardDraft.box.height}%
              </span>
            </div>
            <ForeheadBoard
              board={CALIBRATION_SAMPLE_BOARD}
              canPlay={false}
              onCellClick={() => {}}
              boardConfig={boardDraft}
              showBounds
            />
          </div>
        </div>
      </section>

      {/* Section 4: Default Theme Selection */}
      <section
        className="rounded-2xl border p-6 space-y-5 backdrop-blur-md"
        style={{
          backgroundColor: "var(--theme-surface)",
          borderColor: "var(--theme-border)",
        }}
      >
        <div>
          <h2 className="text-xl font-bold text-white">Default Theme</h2>
          <p className="text-sm text-slate-300">
            Sets the default backdrop gradient for new visitors who have not
            chosen a personal override.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {THEMES.map((theme) => {
            const isActive = theme.id === defaultThemeId;
            return (
              <button
                key={theme.id}
                type="button"
                onClick={() => handleSelectDefaultTheme(theme.id)}
                className={`group rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                  isActive
                    ? "border-white bg-white/10"
                    : "border-white/15 bg-black/30 hover:border-white/35"
                }`}
              >
                <div
                  className="h-20 w-full rounded-lg border border-white/15 mb-3 flex items-center justify-center"
                  style={{ background: theme.gradient }}
                >
                  <span
                    className="h-4 w-4 rounded-full"
                    style={{
                      backgroundColor: theme.accent,
                      boxShadow: `0 0 16px ${theme.accentGlow}`,
                    }}
                  />
                </div>
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white text-sm">
                    {theme.name}
                  </span>
                  <span className="text-xs text-slate-300">
                    {isActive ? "Active default" : "Set default"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Section 5: Active Rooms */}
      <section
        className="rounded-2xl border p-6 space-y-4 backdrop-blur-md"
        style={{
          backgroundColor: "var(--theme-surface)",
          borderColor: "var(--theme-border)",
        }}
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-white">Active Rooms</h2>
            <p className="text-sm text-slate-300">
              Rooms expire after 10 minutes of inactivity.
            </p>
          </div>
          <span className="font-mono-tabular text-xs text-slate-400">
            {rooms.length} active
          </span>
        </div>

        {rooms.length === 0 ? (
          <p className="text-sm text-slate-400 py-4">
            No active rooms right now.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-white/10 text-xs text-slate-400">
                  <th className="py-3 pr-4 font-medium">Room</th>
                  <th className="py-3 pr-4 font-medium">Round</th>
                  <th className="py-3 pr-4 font-medium">Seats</th>
                  <th className="py-3 pr-4 font-medium">Status</th>
                  <th className="py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/10">
                {rooms.map((room) => (
                  <tr key={room.id}>
                    <td className="py-3 pr-4 font-mono-tabular font-semibold text-white">
                      {room.id}
                    </td>
                    <td className="py-3 pr-4 font-mono-tabular text-slate-300">
                      {room.round}
                    </td>
                    <td className="py-3 pr-4 text-slate-300">
                      {room.hasX ? "X" : "–"} / {room.hasO ? "O" : "–"}
                    </td>
                    <td className="py-3 pr-4 text-slate-300">
                      {room.winner === "draw"
                        ? "Draw"
                        : room.winner
                        ? `${room.winner} won`
                        : room.hasX && room.hasO
                        ? `${room.turn}'s turn`
                        : "Waiting"}
                    </td>
                    <td className="py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/room/${room.id}`)}
                          className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-black/30 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-white/10 transition-colors cursor-pointer"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>Open</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteRoom(room.id)}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-950/30 px-3 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-900/50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Cropper Modal */}
      {cropTarget && (
        <ImageCropperModal
          file={cropTarget.file}
          mode={cropTarget.mode}
          initialRadius={
            cropTarget.mode === "sticker" ? stickerRadius : memeRadius
          }
          onCancel={() => setCropTarget(null)}
          onConfirm={(blob, rad) => void handleCropConfirm(blob, rad)}
        />
      )}

      {/* Delete Confirmation Modal */}
      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm rounded-2xl border border-white/20 bg-neutral-950 p-6 space-y-4 shadow-2xl">
            <h3 className="text-lg font-bold text-white">
              Delete {confirmDelete.kind}?
            </h3>
            <p className="text-sm text-slate-300">
              Are you sure you want to permanently delete{" "}
              <strong className="text-white">{confirmDelete.label}</strong>? You
              can hide it instead if you might bring it back later.
            </p>
            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="flex-1 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void executeConfirmedDelete()}
                className="flex-1 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-rose-500 cursor-pointer"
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
