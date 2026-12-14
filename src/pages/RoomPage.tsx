import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  Check,
  Copy,
  LogOut,
  Pencil,
  Plus,
  RotateCcw,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { ForeheadBoard } from "../components/ForeheadBoard";
import type { BoardConfig } from "../config/board";
import {
  sanitizeDisplayName,
  type GameState,
  type Symbol as GameSymbol,
} from "../lib/game";
import {
  DEFAULT_MEME_CAPTIONS,
  DEFAULT_MEME_TITLES,
  type MemeCategory,
  type MemeItem,
} from "../lib/memes";
import {
  getOrCreatePlayerId,
  getStoredPlayerName,
  setStoredPlayerName,
} from "../lib/player";
import {
  playMoveSound,
  playResultSound,
  playStickerSound,
} from "../lib/sound";
import type { Sticker } from "../lib/stickers";

interface FloatingReaction {
  key: string;
  from: GameSymbol;
  sticker: Sticker;
}

interface RoomPageProps {
  roomId: string;
  boardConfig: BoardConfig;
  onNavigate: (path: string) => void;
}

export function RoomPage({ roomId, boardConfig, onNavigate }: RoomPageProps) {
  const normalizedId = roomId.toUpperCase();
  const playerId = useMemo(() => getOrCreatePlayerId(), []);

  const [playerName, setPlayerName] = useState(() => getStoredPlayerName());
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(() => getStoredPlayerName());
  const [nameError, setNameError] = useState<string | null>(null);

  const [gameState, setGameState] = useState<GameState | null>(null);
  const [stickers, setStickers] = useState<Sticker[]>([]);
  const [floating, setFloating] = useState<FloatingReaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [creatingNewRoom, setCreatingNewRoom] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [muted, setMuted] = useState(false);
  const [submittingMove, setSubmittingMove] = useState(false);

  const [overlayResult, setOverlayResult] = useState<{
    round: number;
    outcome: MemeCategory;
    meme: MemeItem | null;
  } | null>(null);
  const shownRoundsRef = useRef<Set<string>>(new Set());
  const manuallyLeftRef = useRef(false);
  const mutedRef = useRef(muted);
  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  // Look up the current player's mark directly from live game state on every render
  const myMark: GameSymbol | null = useMemo(() => {
    if (!gameState) return null;
    if (gameState.players.X === playerId) return "X";
    if (gameState.players.O === playerId) return "O";
    return null;
  }, [gameState, playerId]);

  const role: GameSymbol | "spectator" | null = gameState
    ? myMark ?? "spectator"
    : null;

  // Load visible stickers and subscribe to global sticker updates
  useEffect(() => {
    let active = true;
    fetch("/api/stickers")
      .then((res) => res.json())
      .then((data: { stickers?: Sticker[] }) => {
        if (active && Array.isArray(data.stickers)) {
          setStickers(data.stickers);
        }
      })
      .catch(() => {});

    const configStream = new EventSource("/api/config/events");
    configStream.addEventListener("stickers", (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data) as {
          stickers?: Sticker[];
        };
        if (Array.isArray(data.stickers)) {
          setStickers(data.stickers);
        }
      } catch {
        // ignore
      }
    });

    return () => {
      active = false;
      configStream.close();
    };
  }, []);

  const sendLeaveBeacon = useCallback(() => {
    if (manuallyLeftRef.current) return;
    try {
      navigator.sendBeacon(
        `/api/rooms/${normalizedId}/leave`,
        new Blob([JSON.stringify({ playerId })], { type: "application/json" })
      );
    } catch {
      // ignore
    }
  }, [normalizedId, playerId]);

  // Join room, subscribe to SSE updates, send 20s heartbeat, and leave on unload/pagehide
  useEffect(() => {
    let cancelled = false;
    let roomStream: EventSource | null = null;
    manuallyLeftRef.current = false;
    setLoading(true);
    setNotFound(false);
    setError(null);
    shownRoundsRef.current.clear();
    setOverlayResult(null);

    const initialName = getStoredPlayerName();

    async function joinAndSubscribe() {
      try {
        const res = await fetch(`/api/rooms/${normalizedId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ playerId, name: initialName }),
        });

        if (res.status === 404) {
          if (!cancelled) {
            setNotFound(true);
            setLoading(false);
          }
          return;
        }

        if (!res.ok) {
          throw new Error("Unable to join room");
        }

        const data = (await res.json()) as {
          state: GameState;
        };

        if (cancelled) return;
        setGameState(data.state);
        setLoading(false);

        roomStream = new EventSource(
          `/api/rooms/${normalizedId}/events?playerId=${encodeURIComponent(
            playerId
          )}`
        );
        roomStream.addEventListener("state", (event) => {
          try {
            const nextState = JSON.parse(
              (event as MessageEvent).data
            ) as GameState;
            setGameState(nextState);
          } catch {
            // ignore
          }
        });

        roomStream.addEventListener("reaction", (event) => {
          try {
            const payload = JSON.parse(
              (event as MessageEvent).data
            ) as FloatingReaction;
            setFloating((prev) => [...prev.slice(-14), payload]);
            if (!mutedRef.current) {
              playStickerSound();
            }
            window.setTimeout(() => {
              setFloating((prev) =>
                prev.filter((item) => item.key !== payload.key)
              );
            }, 2500);
          } catch {
            // ignore
          }
        });
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Connection error");
          setLoading(false);
        }
      }
    }

    void joinAndSubscribe();

    // 20-second presence heartbeat for seated players and spectators
    const heartbeat = window.setInterval(() => {
      if (manuallyLeftRef.current) return;
      void fetch(`/api/rooms/${normalizedId}/heartbeat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId }),
      })
        .then(async (res) => {
          if (res.status === 404) {
            setNotFound(true);
            return;
          }
          if (res.ok) {
            const data = (await res.json()) as { state?: GameState };
            if (data.state) setGameState(data.state);
          }
        })
        .catch(() => {});
    }, 20_000);

    const handleUnload = () => {
      sendLeaveBeacon();
    };
    window.addEventListener("pagehide", handleUnload);
    window.addEventListener("beforeunload", handleUnload);

    return () => {
      cancelled = true;
      window.clearInterval(heartbeat);
      window.removeEventListener("pagehide", handleUnload);
      window.removeEventListener("beforeunload", handleUnload);
      roomStream?.close();
      sendLeaveBeacon();
    };
  }, [normalizedId, playerId, sendLeaveBeacon]);

  // Fetch a fresh random visible meme once per round for seated players only
  useEffect(() => {
    if (!gameState || !myMark) return;
    if (!gameState.winner) {
      setOverlayResult(null);
      return;
    }

    const roundKey = `${gameState.round}:${gameState.players.X}:${gameState.players.O}`;
    if (shownRoundsRef.current.has(roundKey)) return;
    shownRoundsRef.current.add(roundKey);

    const outcome: MemeCategory =
      gameState.winner === "draw"
        ? "draw"
        : gameState.winner === myMark
        ? "win"
        : "loss";

    if (!mutedRef.current) {
      playResultSound(outcome === "loss" ? "lose" : outcome);
    }

    let active = true;
    fetch(`/api/memes?category=${outcome}`)
      .then((res) => res.json())
      .then((data: { memes?: MemeItem[] }) => {
        if (!active) return;
        const pool = Array.isArray(data.memes) ? data.memes : [];
        const picked =
          pool.length > 0
            ? pool[Math.floor(Math.random() * pool.length)]
            : null;
        setOverlayResult({
          round: gameState.round,
          outcome,
          meme: picked,
        });
      })
      .catch(() => {
        if (active) {
          setOverlayResult({
            round: gameState.round,
            outcome,
            meme: null,
          });
        }
      });

    return () => {
      active = false;
    };
  }, [gameState, myMark]);

  const xName = gameState?.names?.X || "Player X";
  const oName = gameState?.names?.O || "Player O";

  const statusText = useMemo(() => {
    if (!gameState || !role) return "Connecting...";
    const bothSeated = Boolean(gameState.players.X && gameState.players.O);

    if (gameState.winner === "draw") {
      return "It's a draw";
    }
    if (gameState.winner) {
      if (myMark && gameState.winner === myMark) {
        return "You won!";
      }
      const winName = gameState.winner === "X" ? xName : oName;
      return `${winName} won`;
    }
    if (!bothSeated) {
      return myMark
        ? "Waiting for an opponent. Share the link!"
        : "Spectating";
    }
    if (myMark && gameState.turn === myMark) {
      return "Your turn";
    }
    const activeName = gameState.turn === "X" ? xName : oName;
    return `${activeName}'s turn`;
  }, [gameState, role, myMark, xName, oName]);

  const canPlay = Boolean(
    gameState &&
      myMark &&
      gameState.players.X &&
      gameState.players.O &&
      gameState.winner === null &&
      gameState.turn === myMark &&
      !submittingMove
  );

  async function handleRenameSubmit(e: FormEvent) {
    e.preventDefault();
    setNameError(null);
    const valid = sanitizeDisplayName(nameInput);
    if (!valid) {
      setNameError("Name must be 2 to 16 characters.");
      return;
    }

    try {
      const res = await fetch(`/api/rooms/${normalizedId}/rename`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId, name: valid }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        state?: GameState;
      };
      if (!res.ok) {
        throw new Error(data.error || "Could not update name");
      }
      setStoredPlayerName(valid);
      setPlayerName(valid);
      if (data.state) setGameState(data.state);
      setEditingName(false);
    } catch (err) {
      setNameError(err instanceof Error ? err.message : "Rename failed");
    }
  }

  async function handleCellClick(index: number) {
    if (!canPlay || !gameState || !myMark) return;
    setSubmittingMove(true);
    setError(null);
    try {
      if (!muted) {
        playMoveSound(myMark);
      }
      const res = await fetch(`/api/rooms/${normalizedId}/move`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId, index }),
      });
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Move rejected");
      }
      const data = (await res.json()) as { state: GameState };
      setGameState(data.state);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not play move");
    } finally {
      setSubmittingMove(false);
    }
  }

  async function handleRematch() {
    setError(null);
    try {
      const res = await fetch(`/api/rooms/${normalizedId}/reset`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId }),
      });
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error || "Could not start rematch");
      }
      const data = (await res.json()) as { state: GameState };
      setGameState(data.state);
      setOverlayResult(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reset round");
    }
  }

  async function handleLeaveGame() {
    setLeaving(true);
    manuallyLeftRef.current = true;
    try {
      await fetch(`/api/rooms/${normalizedId}/leave`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId }),
      });
    } catch {
      // ignore
    }
    onNavigate("/");
  }

  async function handleCreateNewRoom() {
    setCreatingNewRoom(true);
    try {
      const res = await fetch("/api/rooms", { method: "POST" });
      if (!res.ok) throw new Error("Failed to create room");
      const data = (await res.json()) as { id: string };
      onNavigate(`/room/${data.id}`);
    } catch {
      onNavigate("/");
    } finally {
      setCreatingNewRoom(false);
    }
  }

  async function handleSendReaction(stickerId: string) {
    if (!myMark) return;
    try {
      await fetch(`/api/rooms/${normalizedId}/react`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId, stickerId }),
      });
    } catch {
      // non-fatal
    }
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-20 text-center">
        <div className="bindi-dot-lg mx-auto mb-4 animate-pulse" />
        <p className="text-base text-slate-300">
          Entering room {normalizedId}...
        </p>
      </main>
    );
  }

  if (notFound || !gameState) {
    return (
      <main className="mx-auto max-w-lg px-4 py-20 text-center space-y-5">
        <h1 className="text-3xl font-bold text-white">Room not found</h1>
        <p className="text-slate-300">
          Room{" "}
          <span className="font-mono-tabular font-semibold">{normalizedId}</span>{" "}
          does not exist or expired after 10 minutes of inactivity.
        </p>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            disabled={creatingNewRoom}
            onClick={handleCreateNewRoom}
            className="inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: "var(--theme-accent)" }}
          >
            <Plus className="h-4 w-4" />
            <span>{creatingNewRoom ? "Creating..." : "Create a new room"}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate("/")}
            className="inline-flex items-center justify-center rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white cursor-pointer"
          >
            Home
          </button>
        </div>
      </main>
    );
  }

  const isSeated = myMark !== null;
  const roundEnded = gameState.winner !== null;
  const spectatorEntries = Object.entries(gameState.spectators || {});
  const hasSpectators = spectatorEntries.length > 0;

  // Bottom bar shows this device's player (or O player for spectators)
  const bottomSeat: GameSymbol = myMark ?? "O";
  // Top bar shows opponent (or X player for spectators)
  const topSeat: GameSymbol = bottomSeat === "X" ? "O" : "X";

  const renderNameBar = (seat: GameSymbol, position: "top" | "bottom") => {
    const occupied = Boolean(gameState.players[seat]);
    const seatName =
      gameState.names?.[seat] || (seat === "X" ? "Player X" : "Player O");
    const seatScore = gameState.scores?.[seat] ?? 0;
    const isActiveTurn =
      Boolean(gameState.players.X && gameState.players.O) &&
      gameState.winner === null &&
      gameState.turn === seat;

    return (
      <div
        className={`w-full max-w-[440px] mx-auto rounded-2xl border px-4 py-3 backdrop-blur-md flex items-center justify-between gap-3 transition-colors ${
          isActiveTurn ? "ring-1 ring-white/30" : ""
        }`}
        style={{
          backgroundColor: "var(--theme-surface)",
          borderColor: isActiveTurn
            ? seat === "X"
              ? "rgba(255, 46, 85, 0.55)"
              : "rgba(34, 211, 238, 0.55)"
            : "var(--theme-border)",
        }}
        data-bar-position={position}
      >
        {!occupied ? (
          <span className="text-sm font-medium text-slate-400">Waiting…</span>
        ) : (
          <div className="flex items-center justify-between w-full gap-3">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm sm:text-base font-bold text-white truncate">
                {seatName}
              </span>
              <span className="text-slate-500" aria-hidden="true">
                ·
              </span>
              <span
                className={`font-marker text-lg leading-none ${
                  seat === "X" ? "text-[#ff2e55]" : "text-[#22d3ee]"
                }`}
              >
                {seat}
              </span>
            </div>

            <span
              aria-label={`${seatName} score`}
              className="font-mono-tabular inline-flex items-center justify-center rounded-lg border border-white/15 bg-black/40 px-2.5 py-1 text-sm font-bold text-white shrink-0"
            >
              {seatScore}
            </span>
          </div>
        )}
      </div>
    );
  };

  return (
    <main className="relative mx-auto max-w-6xl px-4 sm:px-6 py-6 sm:py-10">
      {/* Floating sticker reactions from left (X) and right (O) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden z-30"
      >
        {floating.map((item) => {
          const isLeft = item.from === "X";
          return (
            <div
              key={item.key}
              className={`absolute bottom-24 ${
                isLeft
                  ? "left-6 sm:left-16 animate-float-left"
                  : "right-6 sm:right-16 animate-float-right"
              } flex flex-col items-center gap-1`}
            >
              {item.sticker.type === "emoji" ? (
                <span className="text-6xl sm:text-7xl drop-shadow-xl">
                  {item.sticker.value}
                </span>
              ) : (
                <img
                  src={item.sticker.url}
                  alt={item.sticker.label}
                  referrerPolicy="no-referrer"
                  className="h-[96px] w-[96px] object-cover drop-shadow-xl"
                  style={{ borderRadius: `${item.sticker.radius ?? 12}%` }}
                />
              )}
              <span
                className={`font-marker text-sm ${
                  isLeft ? "text-[#ff2e55]" : "text-[#22d3ee]"
                }`}
              >
                {item.from === "X" ? xName : oName}
              </span>
            </div>
          );
        })}
      </div>

      {/* Main Layout: Game Column + Conditional Sticky Right Spectator Sidebar (240px on desktop) */}
      <div className="flex flex-col lg:flex-row items-start justify-center gap-6">
        <div className="w-full max-w-2xl mx-auto lg:mx-0 flex-1 space-y-4">
          {/* Compact Room Controls Header */}
          <div
            className="rounded-2xl border px-4 py-3.5 backdrop-blur-md"
            style={{
              backgroundColor: "var(--theme-surface)",
              borderColor: "var(--theme-border)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <span className="font-mono-tabular font-semibold text-white">
                  Room {normalizedId}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  Round {gameState.round}
                </span>
                {!isSeated && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Spectating</span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setNameInput(playerName);
                    setNameError(null);
                    setEditingName((v) => !v);
                  }}
                  aria-label="Change display name"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-black/30 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-white/10 transition-colors cursor-pointer min-h-[36px]"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>{playerName || "Set name"}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setMuted((m) => !m)}
                  aria-label={muted ? "Unmute game sounds" : "Mute game sounds"}
                  className="inline-flex items-center justify-center rounded-xl border border-white/15 bg-black/30 p-2 text-slate-200 hover:bg-white/10 transition-colors cursor-pointer min-h-[36px] min-w-[36px]"
                >
                  {muted ? (
                    <VolumeX className="h-4 w-4" />
                  ) : (
                    <Volume2 className="h-4 w-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer whitespace-nowrap min-h-[36px]"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy link</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleLeaveGame}
                  disabled={leaving}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-950/50 px-3 py-1.5 text-xs font-semibold text-rose-200 hover:bg-rose-900/60 transition-colors cursor-pointer whitespace-nowrap min-h-[36px] disabled:opacity-60"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>{leaving ? "Leaving..." : "Leave game"}</span>
                </button>
              </div>
            </div>

            {editingName && (
              <form
                onSubmit={handleRenameSubmit}
                className="mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center gap-2"
              >
                <input
                  type="text"
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  maxLength={16}
                  placeholder="Enter display name (2–16 chars)"
                  className="flex-1 min-w-[180px] rounded-lg border border-white/15 bg-black/40 px-3 py-1.5 text-sm text-white placeholder:text-slate-500 focus:border-white/40 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-lg px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                  style={{ backgroundColor: "var(--theme-accent)" }}
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingName(false)}
                  className="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                {nameError && (
                  <p className="w-full text-xs text-rose-300">{nameError}</p>
                )}
              </form>
            )}
          </div>

          {error && (
            <p
              role="alert"
              className="mx-auto max-w-md text-center text-sm font-medium text-rose-300"
            >
              {error}
            </p>
          )}

          {/* Top Bar: Opponent (or X for spectators) */}
          {renderNameBar(topSeat, "top")}

          {/* Forehead Game Board */}
          <ForeheadBoard
            board={gameState.board}
            canPlay={canPlay}
            onCellClick={handleCellClick}
            disabled={submittingMove}
            boardConfig={boardConfig}
          />

          {/* Status Line (between the board and the bottom bar) */}
          <div className="w-full max-w-[440px] mx-auto flex flex-wrap items-center justify-between gap-3 px-1">
            <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight">
              {statusText}
            </h1>

            {roundEnded && isSeated && (
              <button
                type="button"
                onClick={handleRematch}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold text-white cursor-pointer transition-transform hover:scale-105"
                style={{ backgroundColor: "var(--theme-accent)" }}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Rematch</span>
              </button>
            )}
          </div>

          {/* Bottom Bar: This Device's Player (or O for spectators) */}
          {renderNameBar(bottomSeat, "bottom")}

          {/* Sticker Reaction Bar for Seated Players (72px square tiles) */}
          {isSeated && stickers.length > 0 && (
            <section
              aria-label="Reaction stickers"
              className="mx-auto max-w-2xl rounded-2xl border p-4 backdrop-blur-md"
              style={{
                backgroundColor: "var(--theme-surface)",
                borderColor: "var(--theme-border)",
              }}
            >
              <div className="mb-3 text-xs text-slate-400">
                <span>Send reaction</span>
              </div>
              <div className="flex flex-wrap items-center gap-3">
                {stickers.map((sticker) => (
                  <button
                    key={sticker.id}
                    type="button"
                    onClick={() => handleSendReaction(sticker.id)}
                    title={sticker.label || sticker.id}
                    aria-label={`Send ${sticker.label || sticker.id} reaction`}
                    className="flex h-[72px] w-[72px] shrink-0 items-center justify-center overflow-hidden border border-white/15 bg-black/35 text-4xl transition-transform duration-150 hover:scale-105 hover:border-white/35 active:scale-95 cursor-pointer"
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
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        {/* Spectators Panel: only renders when >= 1 spectator is present */}
        {hasSpectators && (
          <aside
            aria-label="Spectators"
            className="w-full lg:w-[240px] lg:sticky lg:top-6 shrink-0 rounded-2xl border p-4 backdrop-blur-md"
            style={{
              backgroundColor: "var(--theme-surface)",
              borderColor: "var(--theme-border)",
            }}
          >
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-white">Spectators</h2>
              <span className="font-mono-tabular inline-flex items-center justify-center rounded-md bg-white/15 px-2 py-0.5 text-xs font-bold text-white">
                {spectatorEntries.length}
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {spectatorEntries.map(([sid, sname]) => (
                <span
                  key={sid}
                  className="inline-flex items-center rounded-lg border border-white/15 bg-black/35 px-2.5 py-1 text-xs font-medium text-slate-200"
                >
                  {sname || "Spectator"}
                </span>
              ))}
            </div>
          </aside>
        )}
      </div>

      {/* Full-screen Result Meme Overlay (Seated players only, once per round) */}
      {overlayResult && overlayResult.round === gameState.round && isSeated && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Round result"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4 backdrop-blur-md"
        >
          <div className="relative w-full max-w-md rounded-2xl border border-white/20 bg-neutral-950 p-6 text-center shadow-2xl space-y-5">
            <button
              type="button"
              onClick={() => setOverlayResult(null)}
              aria-label="Close result overlay"
              className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>

            {overlayResult.meme && (
              <div
                className="mx-auto w-full max-w-[280px] overflow-hidden border border-white/15 bg-black/40"
                style={{ borderRadius: `${overlayResult.meme.radius ?? 12}%` }}
              >
                <img
                  src={overlayResult.meme.imageUrl}
                  alt={DEFAULT_MEME_TITLES[overlayResult.outcome]}
                  referrerPolicy="no-referrer"
                  className="block w-full h-auto max-h-[340px] object-cover"
                  style={{
                    borderRadius: `${overlayResult.meme.radius ?? 12}%`,
                  }}
                />
              </div>
            )}

            <div className="space-y-1.5 pt-1">
              <h2 className="text-3xl font-extrabold tracking-tight text-white">
                {DEFAULT_MEME_TITLES[overlayResult.outcome]}
              </h2>
              <p className="text-sm text-slate-300">
                {overlayResult.meme
                  ? overlayResult.meme.funnyText
                  : DEFAULT_MEME_CAPTIONS[overlayResult.outcome]}
              </p>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleRematch}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-bold text-white cursor-pointer transition-transform hover:scale-[1.02]"
                style={{ backgroundColor: "var(--theme-accent)" }}
              >
                <RotateCcw className="h-4 w-4" />
                <span>Rematch</span>
              </button>
              <button
                type="button"
                onClick={() => setOverlayResult(null)}
                className="flex-1 rounded-xl border border-white/20 bg-white/10 px-4 py-3 text-sm font-semibold text-white hover:bg-white/20 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
