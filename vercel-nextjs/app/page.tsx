"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { sanitizeDisplayName } from "@/lib/game";

const NAME_KEY = "xo-name";

export default function HomePage() {
  const router = useRouter();
  const [displayName, setDisplayName] = useState("");
  const [code, setCode] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem(NAME_KEY);
    if (saved) setDisplayName(saved);
  }, []);

  function saveValidNameOrError(): boolean {
    if (displayName.length === 0) {
      window.localStorage.removeItem(NAME_KEY);
      return true;
    }
    const valid = sanitizeDisplayName(displayName);
    if (!valid) {
      setError("Display name must be 2 to 16 characters (no spaces-only).");
      return false;
    }
    window.localStorage.setItem(NAME_KEY, valid);
    return true;
  }

  async function handleCreate() {
    setError(null);
    if (!saveValidNameOrError()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/rooms", { method: "POST" });
      const data = (await res.json().catch(() => ({}))) as {
        id?: string;
        error?: string;
      };
      if (!res.ok || !data.id) {
        throw new Error(data.error || "Failed to create room");
      }
      router.push(`/room/${data.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create room");
      setCreating(false);
    }
  }

  function handleJoin(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!saveValidNameOrError()) return;
    const cleaned = code.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (cleaned.length !== 6) {
      setError("Enter a valid 6-character room code.");
      return;
    }
    router.push(`/room/${cleaned}`);
  }

  return (
    <main className="container">
      <div
        className="home-shell"
        style={{ textAlign: "center", alignItems: "center" }}
      >
        <span className="bindi-dot-lg" aria-hidden="true" />

        <h1 className="hero-title">
          <span className="mark-x">X</span>
          <span className="mark-o">O</span> Forehead Edition
        </h1>

        <p className="muted" style={{ margin: 0 }}>
          Two-player forehead Tic-Tac-Toe with live Pusher reactions, custom
          themes, and post-round memes.
        </p>

        <div
          className="card"
          style={{
            width: "100%",
            display: "flex",
            flexDirection: "column",
            gap: 16,
            textAlign: "left",
          }}
        >
          <div>
            <label htmlFor="player-name" className="field-label">
              Display name
            </label>
            <input
              id="player-name"
              type="text"
              maxLength={16}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name (2-16 chars)"
              className="input"
            />
          </div>

          <button
            type="button"
            className="btn"
            onClick={handleCreate}
            disabled={creating}
          >
            {creating ? "Creating room..." : "Create room"}
          </button>

          <form onSubmit={handleJoin} className="input-row">
            <input
              type="text"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="ROOM CODE"
              aria-label="Room code"
              className="input code-input"
            />
            <button type="submit" className="btn btn-secondary">
              Join
            </button>
          </form>

          {error && <p className="error-text">{error}</p>}
        </div>
      </div>
    </main>
  );
}
