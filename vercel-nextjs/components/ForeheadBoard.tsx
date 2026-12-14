"use client";

import {
  DEFAULT_BOARD_CONFIG,
  type BoardConfig,
} from "@/config/board";
import type { Cell } from "@/lib/game";

interface ForeheadBoardProps {
  board: Cell[];
  canPlay: boolean;
  onCellClick: (index: number) => void;
  disabled?: boolean;
  boardConfig?: BoardConfig;
  showBounds?: boolean;
}

export function ForeheadBoard({
  board,
  canPlay,
  onCellClick,
  disabled = false,
  boardConfig = DEFAULT_BOARD_CONFIG,
  showBounds = false,
}: ForeheadBoardProps) {
  const src = boardConfig.imageUrl || "/forehead.jpg";
  const box = boardConfig.box;

  return (
    <div className="forehead-board-shell">
      <div className="forehead-frame">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt="Forehead Tic-Tac-Toe board"
          className="forehead-photo"
          draggable={false}
        />

        <div
          className="forehead-grid"
          style={{
            left: `${box.left}%`,
            top: `${box.top}%`,
            width: `${box.width}%`,
            height: `${box.height}%`,
            outline: showBounds ? "1px dashed rgba(255,255,255,0.75)" : "none",
          }}
        >
          <span className="marker-line marker-v1" aria-hidden="true" />
          <span className="marker-line marker-v2" aria-hidden="true" />
          <span className="marker-line marker-h1" aria-hidden="true" />
          <span className="marker-line marker-h2" aria-hidden="true" />

          {board.map((cell, index) => {
            const clickable = canPlay && !disabled && cell === null;
            return (
              <button
                key={index}
                type="button"
                disabled={!clickable}
                onClick={() => onCellClick(index)}
                aria-label={`Cell ${index + 1}${cell ? `, ${cell}` : ""}`}
                className={`forehead-cell ${clickable ? "is-clickable" : ""}`}
              >
                {cell && (
                  <span
                    className={`marker-piece ${
                      cell === "X" ? "piece-x" : "piece-o"
                    }`}
                  >
                    {cell}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
