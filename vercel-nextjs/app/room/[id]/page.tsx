"use client";

import { useParams, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { ForeheadBoard } from "@/components/ForeheadBoard";
import { DEFAULT_BOARD_CONFIG, type BoardConfig } from "@/config/board";
import {
  sanitizeDisplayName,
  type GameState,
  type Symbol as GameSymbol,
} from "@/lib/game";
import {
  DEFAULT_MEME_CAPTIONS,
  DEFAULT_MEME_TITLES,
  type MemeCategory,
  type MemeItem,
} from "@/lib/memes";
import { CONFIG_CHANNEL, createPusherClient, roomChannel } from "@/lib/pusher";
import type { Sticker } from "@/lib/stickers";

interface FloatingReaction {
  key: string;
  from: GameSymbol;
  sticker: Sticker;
}

const PLAYER_ID_KEY = "xo_bindi_player_id";
const PLAYER_NAME_KEY = "xo-name";

function getPlayerId(): string {
  let id = window.localStorage.getItem(PLAYER_ID_KEY);
  if (!id) {
    id = crypto.randomUUID();
    window.localStorage.setItem(PLAYER_ID_KEY, id);
  }
  return id;
}

export default function RoomPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const roomId = String(params.id || "").toUpperCase();

  const [playerId, setPlayerId] = useState("");
  const [playerName, setPlayerName] = useState("");
  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);

  const [gameState, setGameState] = useState<GameState | null>(null);
  const [stickers, setStickers] = useState<Sticker[]>([]);
  const [boardConfig, setBoardConfig] =
    useState<BoardConfig>(DEFAULT_BOARD_CONFIG);
  const [floating, setFloating] = useState<FloatingReaction[]>([]);
  const [notFound, setNotFound] = useState(false);
  const [creatingNewRoom, setCreatingNewRoom] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [overlayResult, setOverlayResult] = useState<{
    round: number;
    outcome: MemeCategory;
    meme: MemeItem | null;
  } | null>(null);

  const shownRoundsRef = useRef<Set<string>>(new Set());
  const manuallyLeftRef = useRef(false);

  // Look up the current player's mark directly from live game state on every render
  const myMark: GameSymbol | null =
    gameState && playerId
      ? gameState.players.X === playerId
        ? "X"
        : gameState.players.O === playerId
        ? "O"
        : null
      : null;

  const role: GameSymbol | "spectator" | null = gameState
    ? myMark ?? "spectator"
    : null;

  useEffect(() => {
    const pid = getPlayerId();
    const storedName = window.localStorage.getItem(PLAYER_NAME_KEY) || "";
    setPlayerId(pid);
    setPlayerName(storedName);
    setNameInput(storedName);
    manuallyLeftRef.current = false;
    shownRoundsRef.current.clear();
    setOverlayResult(null);

    fetch("/api/stickers")
      .then((res) => res.json())
      .then((data: { stickers?: Sticker[] }) => {
        if (Array.isArray(data.stickers)) setStickers(data.stickers);
      })
      .catch(() => {});

    fetch("/api/board")
      .then((res) => res.json())
      .then((data: { boardConfig?: BoardConfig }) => {
        if (data.boardConfig) setBoardConfig(data.boardConfig);
      })
      .catch(() => {});

    let active = true;
    const pusher = createPusherClient();

    const channel = pusher.subscribe(roomChannel(roomId));
    channel.bind("state", (nextState: GameState) => {
      if (!active) return;
      setGameState(nextState);
    });

    channel.bind("reaction", (payload: FloatingReaction) => {
      if (!active) return;
      setFloating((prev) => [...prev.slice(-12), payload]);
      window.setTimeout(() => {
        setFloating((prev) => prev.filter((item) => item.key !== payload.key));
      }, 2500);
    });

    const configChannel = pusher.subscribe(CONFIG_CHANNEL);
    configChannel.bind("stickers", (data: { stickers?: Sticker[] }) => {
      if (active && Array.isArray(data.stickers)) {
        setStickers(data.stickers);
      }
    });
    configChannel.bind("board", (data: { boardConfig?: BoardConfig }) => {
      if (active && data.boardConfig) {
        setBoardConfig(data.boardConfig);
      }
    });

    fetch(`/api/rooms/${roomId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playerId: pid, name: storedName }),
    })
      .then(async (res) => {
        if (res.status === 404) {
          if (active) setNotFound(true);
          return;
        }
        if (!res.ok) throw new Error("Failed to join room");
        const data = (await res.json()) as {
          state: GameState;
        };
        if (active) {
          setGameState(data.state);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : "Could not join room");
        }
      });

    // 20-second presence heartbeat for seated players and spectators
    const heartbeat = window.setInterval(() => {
      if (manuallyLeftRef.current) return;
      void fetch(`/api/rooms/${roomId}/heartbeat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId: pid }),
      })
        .then(async (res) => {
          if (res.status === 404 && active) {
            setNotFound(true);
            return;
          }
          if (res.ok && active) {
            const data = (await res.json()) as { state?: GameState };
            if (data.state) setGameState(data.state);
          }
        })
        .catch(() => {});
    }, 20_000);

    const sendLeave = () => {
      if (manuallyLeftRef.current) return;
      try {
        navigator.sendBeacon(
          `/api/rooms/${roomId}/leave`,
          new Blob([JSON.stringify({ playerId: pid })], {
            type: "application/json",
          })
        );
      } catch {
        // ignore
      }
    };
    window.addEventListener("pagehide", sendLeave);
    window.addEventListener("beforeunload", sendLeave);

    return () => {
      active = false;
      window.clearInterval(heartbeat);
      window.removeEventListener("pagehide", sendLeave);
      window.removeEventListener("beforeunload", sendLeave);
      pusher.unsubscribe(roomChannel(roomId));
      pusher.unsubscribe(CONFIG_CHANNEL);
      pusher.disconnect();
      sendLeave();
    };
  }, [roomId]);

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
        setOverlayResult({ round: gameState.round, outcome, meme: picked });
      })
      .catch(() => {
        if (active) {
          setOverlayResult({ round: gameState.round, outcome, meme: null });
        }
      });

    return () => {
      active = false;
    };
  }, [gameState, myMark]);

  const handleLeaveGame = useCallback(async () => {
    setLeaving(true);
    manuallyLeftRef.current = true;
    try {
      await fetch(`/api/rooms/${roomId}/leave`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId }),
      });
    } catch {
      // ignore
    }
    router.push("/");
  }, [roomId, playerId, router]);

  async function handleCreateNewRoom() {
    setCreatingNewRoom(true);
    try {
      const res = await fetch("/api/rooms", { method: "POST" });
      if (!res.ok) throw new Error("Failed to create room");
      const data = (await res.json()) as { id: string };
      router.push(`/room/${data.id}`);
    } catch {
      router.push("/");
    } finally {
      setCreatingNewRoom(false);
    }
  }

  async function handleRenameSubmit(e: FormEvent) {
    e.preventDefault();
    setNameError(null);
    const valid = sanitizeDisplayName(nameInput);
    if (!valid) {
      setNameError("Name must be 2 to 16 characters.");
      return;
    }

    try {
      const res = await fetch(`/api/rooms/${roomId}/rename`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId, name: valid }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        state?: GameState;
      };
      if (!res.ok) throw new Error(data.error || "Could not update name");
      window.localStorage.setItem(PLAYER_NAME_KEY, valid);
      setPlayerName(valid);
      if (data.state) setGameState(data.state);
      setEditingName(false);
    } catch (err) {
      setNameError(err instanceof Error ? err.message : "Rename failed");
    }
  }

  async function handleMove(index: number) {
    if (!gameState || !playerId) return;
    setError(null);
    const res = await fetch(`/api/rooms/${roomId}/move`, {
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
      setError(data.error || "Move rejected");
    }
  }

  async function handleRematch() {
    if (!playerId) return;
    setError(null);
    const res = await fetch(`/api/rooms/${roomId}/reset`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playerId }),
    });
    if (res.status === 404) {
      setNotFound(true);
      return;
    }
    if (res.ok) {
      setOverlayResult(null);
    }
  }

  async function handleReact(stickerId: string) {
    if (!playerId || !myMark) return;
    await fetch(`/api/rooms/${roomId}/react`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ playerId, stickerId }),
    });
  }

  async function handleCopy() {
    await navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  if (notFound) {
    return (
      <main className="container" style={{ textAlign: "center", paddingTop: 80 }}>
        <h1>Room not found</h1>
        <p className="muted">
          This room does not exist or expired after 10 minutes of inactivity.
        </p>
        <div
          style={{
            display: "flex",
            justifyContent: "center",
            gap: 12,
            marginTop: 20,
          }}
        >
          <button
            type="button"
            disabled={creatingNewRoom}
            onClick={handleCreateNewRoom}
            className="btn"
          >
            {creatingNewRoom ? "Creating..." : "Create a new room"}
          </button>
          <button
            type="button"
            onClick={() => router.push("/")}
            className="btn btn-secondary"
          >
            Home
          </button>
        </div>
      </main>
    );
  }

  if (!gameState || !role) {
    return (
      <main className="container" style={{ textAlign: "center", paddingTop: 80 }}>
        <p className="muted">Joining room {roomId}...</p>
      </main>
    );
  }

  const xName = gameState.names?.X || "Player X";
  const oName = gameState.names?.O || "Player O";
  const bothSeated = Boolean(gameState.players.X && gameState.players.O);
  const isSeated = myMark !== null;
  const canPlay =
    isSeated &&
    bothSeated &&
    gameState.winner === null &&
    gameState.turn === myMark;

  let statusText = "Spectating";
  if (gameState.winner === "draw") {
    statusText = "It's a draw";
  } else if (gameState.winner) {
    statusText =
      myMark && gameState.winner === myMark
        ? "You won!"
        : `${gameState.winner === "X" ? xName : oName} won`;
  } else if (!bothSeated) {
    statusText = isSeated
      ? "Waiting for an opponent. Share the link!"
      : "Spectating";
  } else if (myMark && gameState.turn === myMark) {
    statusText = "Your turn";
  } else {
    statusText = `${gameState.turn === "X" ? xName : oName}'s turn`;
  }

  const spectatorEntries = Object.entries(gameState.spectators || {});
  const hasSpectators = spectatorEntries.length > 0;

  // Bottom bar shows this device's player (or O player for spectators)
  const bottomSeat: GameSymbol = myMark ?? "O";
  // Top bar shows opponent (or X player for spectators)
  const topSeat: GameSymbol = bottomSeat === "X" ? "O" : "X";

  const renderNameBar = (seat: GameSymbol) => {
    const occupied = Boolean(gameState.players[seat]);
    const seatName =
      gameState.names?.[seat] || (seat === "X" ? "Player X" : "Player O");
    const seatScore = gameState.scores?.[seat] ?? 0;
    const isActiveTurn =
      bothSeated && gameState.winner === null && gameState.turn === seat;

    return (
      <div
        className={`name-bar ${
          isActiveTurn
            ? seat === "X"
              ? "name-bar-active-x"
              : "name-bar-active-o"
            : ""
        }`}
      >
        {!occupied ? (
          <span className="muted" style={{ fontSize: 14 }}>
            Waiting…
          </span>
        ) : (
          <>
            <div className="name-bar-identity">
              <span className="name-bar-name">{seatName}</span>
              <span className="muted" aria-hidden="true">
                ·
              </span>
              <span
                className={`name-bar-mark ${
                  seat === "X" ? "mark-x" : "mark-o"
                }`}
              >
                {seat}
              </span>
            </div>
            <span className="score-badge" aria-label={`${seatName} score`}>
              {seatScore}
            </span>
          </>
        )}
      </div>
    );
  };

  return (
    <main className="container">
      <div className="floating-layer" aria-hidden="true">
        {floating.map((item) => (
          <div
            key={item.key}
            className={`floating-item ${
              item.from === "X" ? "floating-left" : "floating-right"
            }`}
          >
            {item.sticker.type === "emoji" ? (
              <span style={{ fontSize: 64 }}>{item.sticker.value}</span>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={item.sticker.url}
                alt={item.sticker.label}
                className="floating-sticker-img"
                style={{ borderRadius: `${item.sticker.radius ?? 12}%` }}
              />
            )}
            <span
              className={item.from === "X" ? "mark-x" : "mark-o"}
              style={{ fontSize: 13 }}
            >
              {item.from === "X" ? xName : oName}
            </span>
          </div>
        ))}
      </div>

      <div className="room-layout">
        <div className="room-main">
          <div className="card" style={{ padding: "14px 18px" }}>
            <div className="room-top-row">
              <div className="muted" style={{ fontSize: 13 }}>
                <strong style={{ color: "#ffffff" }}>Room {roomId}</strong> ·
                Round {gameState.round}
                {!isSeated ? " · Spectating" : ""}
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  onClick={() => {
                    setNameInput(playerName);
                    setNameError(null);
                    setEditingName((v) => !v);
                  }}
                  className="btn-ghost btn-sm"
                >
                  {playerName || "Set name"}
                </button>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="btn btn-secondary btn-sm"
                >
                  {copied ? "Copied!" : "Copy link"}
                </button>
                <button
                  type="button"
                  onClick={handleLeaveGame}
                  disabled={leaving}
                  className="btn btn-danger btn-sm"
                >
                  {leaving ? "Leaving..." : "Leave game"}
                </button>
              </div>
            </div>

            {editingName && (
              <form onSubmit={handleRenameSubmit} className="rename-bar">
                <input
                  type="text"
                  maxLength={16}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="Enter display name (2-16 chars)"
                  className="input"
                  style={{ flex: 1, minWidth: 160 }}
                />
                <button type="submit" className="btn btn-sm">
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingName(false)}
                  className="btn-ghost btn-sm"
                >
                  Cancel
                </button>
                {nameError && (
                  <p className="error-text" style={{ width: "100%" }}>
                    {nameError}
                  </p>
                )}
              </form>
            )}

            {error && (
              <p className="error-text" style={{ marginTop: 8 }}>
                {error}
              </p>
            )}
          </div>

          {/* Top Bar: Opponent (or X for spectators) */}
          {renderNameBar(topSeat)}

          <ForeheadBoard
            board={gameState.board}
            canPlay={canPlay}
            onCellClick={handleMove}
            boardConfig={boardConfig}
          />

          {/* Status line between board and bottom bar */}
          <div className="status-bar-row">
            <h1 className="status-title" style={{ margin: 0, fontSize: 20 }}>
              {statusText}
            </h1>
            {gameState.winner !== null && isSeated && (
              <button
                type="button"
                onClick={handleRematch}
                className="btn btn-sm"
              >
                Rematch
              </button>
            )}
          </div>

          {/* Bottom Bar: This device's player (or O for spectators) */}
          {renderNameBar(bottomSeat)}

          {isSeated && stickers.length > 0 && (
            <section
              className="card sticker-bar"
              aria-label="Sticker reactions"
              style={{ marginTop: 4 }}
            >
              <div className="muted" style={{ fontSize: 13 }}>
                Send reaction
              </div>
              <div className="sticker-list">
                {stickers.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="sticker-btn"
                    onClick={() => handleReact(s.id)}
                    title={s.label || s.id}
                    style={{
                      borderRadius:
                        s.type === "emoji" ? "14px" : `${s.radius ?? 12}%`,
                    }}
                  >
                    {s.type === "emoji" ? (
                      s.value
                    ) : (
                      /* eslint-disable-next-line @next/next/no-img-element */
                      <img
                        src={s.url}
                        alt={s.label}
                        className="sticker-img"
                        style={{ borderRadius: `${s.radius ?? 12}%` }}
                      />
                    )}
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>

        {hasSpectators && (
          <aside className="card spectators-sidebar" aria-label="Spectators">
            <div className="spectator-header">
              <strong style={{ fontSize: 14 }}>Spectators</strong>
              <span className="spectator-badge">{spectatorEntries.length}</span>
            </div>
            <div className="spectator-chips">
              {spectatorEntries.map(([sid, sname]) => (
                <span key={sid} className="spectator-chip">
                  {sname || "Spectator"}
                </span>
              ))}
            </div>
          </aside>
        )}
      </div>

      {overlayResult && overlayResult.round === gameState.round && isSeated && (
        <div className="overlay-backdrop" role="dialog" aria-modal="true">
          <div className="overlay-card">
            {overlayResult.meme && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={overlayResult.meme.imageUrl}
                alt={DEFAULT_MEME_TITLES[overlayResult.outcome]}
                className="overlay-meme"
                style={{ borderRadius: `${overlayResult.meme.radius ?? 12}%` }}
              />
            )}
            <h2 style={{ margin: 0, fontSize: 28, fontWeight: 800 }}>
              {DEFAULT_MEME_TITLES[overlayResult.outcome]}
            </h2>
            <p className="muted" style={{ margin: 0 }}>
              {overlayResult.meme
                ? overlayResult.meme.funnyText
                : DEFAULT_MEME_CAPTIONS[overlayResult.outcome]}
            </p>
            <div style={{ display: "flex", gap: 10 }}>
              <button
                type="button"
                onClick={handleRematch}
                className="btn"
                style={{ flex: 1 }}
              >
                Rematch
              </button>
              <button
                type="button"
                onClick={() => setOverlayResult(null)}
                className="btn btn-secondary"
                style={{ flex: 1 }}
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
