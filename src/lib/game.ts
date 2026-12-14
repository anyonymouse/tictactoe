export type Symbol = "X" | "O";
export type Cell = Symbol | null;

export interface GamePlayers {
  X: string | null;
  O: string | null;
}

export interface GameNames {
  X: string | null;
  O: string | null;
}

export interface GameScores {
  X: number;
  O: number;
}

export interface GameLastSeen {
  players: {
    X: number | null;
    O: number | null;
  };
  spectators: Record<string, number>;
}

export interface GameState {
  board: Cell[];
  players: GamePlayers;
  names: GameNames;
  scores: GameScores;
  spectators: Record<string, string>;
  lastSeen: GameLastSeen;
  turn: Symbol;
  winner: Symbol | "draw" | null;
  round: number;
}

export const WIN_LINES: readonly [number, number, number][] = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

export const STALE_PLAYER_MS = 60_000;

export function sanitizeDisplayName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (trimmed.length < 2 || trimmed.length > 16) return null;
  return trimmed;
}

export function normalizeGameState(raw: GameState): GameState {
  return {
    ...raw,
    names: raw.names ?? { X: null, O: null },
    scores: raw.scores ?? { X: 0, O: 0 },
    spectators: raw.spectators ?? {},
    lastSeen: raw.lastSeen ?? {
      players: { X: null, O: null },
      spectators: {},
    },
  };
}

export function newGame(
  round = 1,
  players: GamePlayers = { X: null, O: null },
  names: GameNames = { X: null, O: null },
  spectators: Record<string, string> = {},
  scores: GameScores = { X: 0, O: 0 },
  lastSeen: GameLastSeen = { players: { X: null, O: null }, spectators: {} }
): GameState {
  return {
    board: Array<Cell>(9).fill(null),
    players: { ...players },
    names: { ...names },
    scores: { ...scores },
    spectators: { ...spectators },
    lastSeen: {
      players: { ...lastSeen.players },
      spectators: { ...lastSeen.spectators },
    },
    turn: "X",
    winner: null,
    round,
  };
}

export function checkWinner(board: Cell[]): Symbol | "draw" | null {
  for (const [a, b, c] of WIN_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return board[a];
    }
  }
  if (board.every((cell) => cell !== null)) {
    return "draw";
  }
  return null;
}

export function getWinningLine(
  board: Cell[]
): readonly [number, number, number] | null {
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return line;
    }
  }
  return null;
}

export function freeSeat(state: GameState, seat: Symbol): void {
  state.players[seat] = null;
  state.names[seat] = null;
  state.lastSeen.players[seat] = null;
  state.scores = { X: 0, O: 0 };
  state.board = Array<Cell>(9).fill(null);
  state.winner = null;
  state.turn = "X";
}

export function pruneStale(state: GameState, now = Date.now()): boolean {
  const cutoff = now - STALE_PLAYER_MS;
  let changed = false;

  for (const seat of ["X", "O"] as const) {
    if (state.players[seat] !== null) {
      const seen = state.lastSeen.players[seat];
      if (typeof seen === "number" && seen < cutoff) {
        freeSeat(state, seat);
        changed = true;
      }
    }
  }

  for (const [pid, ts] of Object.entries(state.lastSeen.spectators)) {
    if (!Number.isFinite(ts) || ts < cutoff) {
      delete state.lastSeen.spectators[pid];
      if (pid in state.spectators) {
        delete state.spectators[pid];
        changed = true;
      }
    }
  }

  for (const pid of Object.keys(state.spectators)) {
    if (!(pid in state.lastSeen.spectators)) {
      delete state.spectators[pid];
      changed = true;
    }
  }

  return changed;
}

export function shuffleSeats(state: GameState): GameState {
  const shouldSwap = Math.random() < 0.5;
  if (!shouldSwap) {
    return {
      ...state,
      players: { ...state.players },
      names: { ...state.names },
      scores: { ...state.scores },
      lastSeen: {
        players: { ...state.lastSeen.players },
        spectators: { ...state.lastSeen.spectators },
      },
      turn: "X",
    };
  }

  return {
    ...state,
    players: {
      X: state.players.O,
      O: state.players.X,
    },
    names: {
      X: state.names.O,
      O: state.names.X,
    },
    scores: {
      X: state.scores.O,
      O: state.scores.X,
    },
    lastSeen: {
      players: {
        X: state.lastSeen.players.O,
        O: state.lastSeen.players.X,
      },
      spectators: { ...state.lastSeen.spectators },
    },
    turn: "X",
  };
}
