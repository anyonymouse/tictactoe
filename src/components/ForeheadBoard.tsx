import { useEffect, useState } from "react";
import {
  DEFAULT_BOARD_CONFIG,
  FOREHEAD_IMAGE_SRC,
  type BoardConfig,
} from "../config/board";
import { getWinningLine, type Cell } from "../lib/game";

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
  const [imgError, setImgError] = useState(false);
  const src = boardConfig.imageUrl || FOREHEAD_IMAGE_SRC;
  const box = boardConfig.box;

  useEffect(() => {
    setImgError(false);
  }, [src]);

  const winningLine = getWinningLine(board);
  const winningSet = new Set(winningLine ?? []);

  return (
    <div className="relative w-full max-w-[440px] mx-auto select-none">
      <div className="relative w-full overflow-hidden rounded-2xl border border-white/15 bg-neutral-900 shadow-2xl">
        {!imgError ? (
          <img
            src={src}
            alt="Forehead Tic-Tac-Toe canvas"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="block w-full h-auto"
            draggable={false}
          />
        ) : (
          <div className="flex aspect-square w-full flex-col items-center justify-center bg-gradient-to-b from-amber-950/60 via-stone-900 to-neutral-950 p-6 text-center">
            <div className="bindi-dot-lg mb-4" />
            <p className="text-sm text-slate-300">
              Could not load forehead image URL
            </p>
          </div>
        )}

        {/* Subtle top vignette for marker clarity */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-b from-black/15 via-transparent to-black/30"
        />

        {/* 3x3 marker grid positioned on the forehead */}
        <div
          className={`absolute grid grid-cols-3 grid-rows-3 ${
            showBounds ? "outline-1 outline-dashed outline-white/70" : ""
          }`}
          style={{
            left: `${box.left}%`,
            top: `${box.top}%`,
            width: `${box.width}%`,
            height: `${box.height}%`,
          }}
        >
          {/* Four red marker-style lines */}
          <span className="marker-line-v1" aria-hidden="true" />
          <span className="marker-line-v2" aria-hidden="true" />
          <span className="marker-line-h1" aria-hidden="true" />
          <span className="marker-line-h2" aria-hidden="true" />

          {board.map((cell, index) => {
            const isOccupied = cell !== null;
            const isWinningCell = winningSet.has(index);
            const isClickable = canPlay && !disabled && !isOccupied;

            return (
              <button
                key={index}
                type="button"
                disabled={!isClickable}
                onClick={() => onCellClick(index)}
                aria-label={`Forehead cell ${index + 1}${
                  cell ? `, marked ${cell}` : ", empty"
                }`}
                className={`relative flex items-center justify-center bg-transparent transition-transform duration-150 focus-visible:outline-2 focus-visible:outline-white/80 ${
                  isClickable
                    ? "cursor-pointer hover:bg-white/10 active:scale-95"
                    : "cursor-default"
                } ${isWinningCell ? "bg-white/15 rounded-md" : ""}`}
              >
                {cell && (
                  <span
                    className={`font-marker text-2xl sm:text-3xl md:text-4xl leading-none tracking-tight transition-transform duration-150 ${
                      cell === "X"
                        ? "text-[#ff2e55] drop-shadow-[0_2px_6px_rgba(255,46,85,0.65)]"
                        : "text-[#22d3ee] drop-shadow-[0_2px_6px_rgba(34,211,238,0.65)]"
                    } ${isWinningCell ? "scale-115" : ""}`}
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
