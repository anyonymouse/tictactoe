import { useState, type FormEvent } from "react";
import { ArrowRight, Plus } from "lucide-react";
import { sanitizeDisplayName } from "../lib/game";
import { getStoredPlayerName, setStoredPlayerName } from "../lib/player";

interface HomePageProps {
  onNavigate: (path: string) => void;
}

export function HomePage({ onNavigate }: HomePageProps) {
  const [displayName, setDisplayName] = useState(() => getStoredPlayerName());
  const [roomCode, setRoomCode] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function saveValidNameOrError(): boolean {
    if (displayName.length === 0) {
      setStoredPlayerName("");
      return true;
    }
    const valid = sanitizeDisplayName(displayName);
    if (!valid) {
      setError("Display name must be 2 to 16 characters (no spaces-only).");
      return false;
    }
    setStoredPlayerName(valid);
    return true;
  }

  async function handleCreateRoom() {
    setError(null);
    if (!saveValidNameOrError()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/rooms", { method: "POST" });
      if (!res.ok) {
        throw new Error("Could not create room");
      }
      const data = (await res.json()) as { id: string };
      onNavigate(`/room/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create room");
    } finally {
      setCreating(false);
    }
  }

  function handleJoinRoom(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!saveValidNameOrError()) return;
    const cleaned = roomCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (cleaned.length !== 6) {
      setError("Enter a 6-character room code.");
      return;
    }
    onNavigate(`/room/${cleaned}`);
  }

  return (
    <main className="min-h-[calc(100vh-80px)] flex items-center justify-center px-4 sm:px-6 py-12">
      <section className="w-full max-w-lg mx-auto text-center space-y-8">
        <div className="space-y-4 flex flex-col items-center">
          <span className="bindi-dot-lg shrink-0" aria-hidden="true" />

          <h1 className="text-5xl sm:text-6xl font-extrabold tracking-tight text-white leading-none [text-wrap:balance]">
            <span className="font-marker text-[#ff2e55]">X</span>
            <span className="font-marker text-[#22d3ee]">O</span>{" "}
            <span className="text-white/95">Forehead Edition</span>
          </h1>

          <p className="max-w-md text-base text-slate-300 leading-relaxed">
            Two-player Tic-Tac-Toe drawn directly on a forehead with live
            sticker reactions and post-match memes.
          </p>
        </div>

        <div
          className="rounded-2xl border p-6 space-y-5 backdrop-blur-md text-left"
          style={{
            backgroundColor: "var(--theme-surface)",
            borderColor: "var(--theme-border)",
          }}
        >
          <div className="space-y-1.5">
            <label
              htmlFor="player-name"
              className="block text-xs font-medium text-slate-300"
            >
              Display name
            </label>
            <input
              id="player-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              maxLength={16}
              placeholder="Your name (2–16 chars)"
              className="w-full rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-base text-white placeholder:text-slate-500 focus:border-white/40 focus:outline-none"
            />
          </div>

          <button
            type="button"
            onClick={handleCreateRoom}
            disabled={creating}
            className="flex w-full items-center justify-center gap-2.5 rounded-xl px-6 py-4 text-base font-bold text-white shadow-lg transition-transform duration-150 hover:scale-[1.01] active:scale-[0.99] disabled:opacity-60 cursor-pointer whitespace-nowrap"
            style={{
              backgroundColor: "var(--theme-accent)",
              boxShadow: "0 10px 30px -6px var(--theme-accent-glow)",
            }}
          >
            <Plus className="h-5 w-5 shrink-0" />
            <span>{creating ? "Creating room..." : "Create room"}</span>
          </button>

          <div className="flex items-center gap-3 text-xs text-slate-400">
            <div className="h-px flex-1 bg-white/10" />
            <span>or join with code</span>
            <div className="h-px flex-1 bg-white/10" />
          </div>

          <form onSubmit={handleJoinRoom} className="flex gap-3">
            <input
              type="text"
              value={roomCode}
              onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
              maxLength={6}
              placeholder="6-CHAR CODE"
              aria-label="Room code"
              className="font-mono-tabular flex-1 rounded-xl border border-white/15 bg-black/40 px-4 py-3 text-base font-semibold tracking-widest text-white placeholder:text-slate-500 focus:border-white/40 focus:outline-none uppercase"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-white/20 cursor-pointer whitespace-nowrap shrink-0 min-h-[44px]"
            >
              <span>Join</span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </form>

          {error && (
            <p role="alert" className="text-sm font-medium text-rose-300">
              {error}
            </p>
          )}
        </div>
      </section>
    </main>
  );
}
