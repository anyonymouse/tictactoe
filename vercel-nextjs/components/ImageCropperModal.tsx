"use client";

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";

export type CropAspect = "1:1" | "4:5";

interface ImageCropperModalProps {
  file: File;
  mode: "sticker" | "meme";
  initialRadius?: number;
  onCancel: () => void;
  onConfirm: (croppedBlob: Blob, radius: number, aspect: CropAspect) => void;
}

export function ImageCropperModal({
  file,
  mode,
  initialRadius = 12,
  onCancel,
  onConfirm,
}: ImageCropperModalProps) {
  const [imageUrl, setImageUrl] = useState("");
  const [naturalSize, setNaturalSize] = useState({ w: 1, h: 1 });
  const [aspect, setAspect] = useState<CropAspect>("1:1");
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [radius, setRadius] = useState(initialRadius);
  const [exporting, setExporting] = useState(false);

  const draggingRef = useRef({
    active: false,
    startX: 0,
    startY: 0,
    originX: 0,
    originY: 0,
  });

  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const objectUrl = URL.createObjectURL(file);
    setImageUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  const frameWidth = 280;
  const frameHeight = aspect === "4:5" ? 350 : 280;

  const baseScale = Math.max(
    frameWidth / Math.max(1, naturalSize.w),
    frameHeight / Math.max(1, naturalSize.h)
  );
  const currentScale = baseScale * zoom;
  const renderedW = naturalSize.w * currentScale;
  const renderedH = naturalSize.h * currentScale;

  const clampOffset = (nextX: number, nextY: number) => {
    const maxX = Math.max(0, (renderedW - frameWidth) / 2);
    const maxY = Math.max(0, (renderedH - frameHeight) / 2);
    return {
      x: Math.min(maxX, Math.max(-maxX, nextX)),
      y: Math.min(maxY, Math.max(-maxY, nextY)),
    };
  };

  useEffect(() => {
    setOffset((prev) => clampOffset(prev.x, prev.y));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, aspect, naturalSize.w, naturalSize.h]);

  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = {
      active: true,
      startX: e.clientX,
      startY: e.clientY,
      originX: offset.x,
      originY: offset.y,
    };
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!draggingRef.current.active) return;
    const dx = e.clientX - draggingRef.current.startX;
    const dy = e.clientY - draggingRef.current.startY;
    setOffset(
      clampOffset(
        draggingRef.current.originX + dx,
        draggingRef.current.originY + dy
      )
    );
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    draggingRef.current.active = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }

  async function handleExport() {
    const img = imgRef.current;
    if (!img) return;
    setExporting(true);

    try {
      const outW = mode === "sticker" ? 256 : 512;
      const outH = mode === "sticker" ? 256 : aspect === "4:5" ? 640 : 512;

      const canvas = document.createElement("canvas");
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas context unavailable");

      const imgLeftInFrame = (frameWidth - renderedW) / 2 + offset.x;
      const imgTopInFrame = (frameHeight - renderedH) / 2 + offset.y;

      const sx = -imgLeftInFrame / currentScale;
      const sy = -imgTopInFrame / currentScale;
      const sWidth = frameWidth / currentScale;
      const sHeight = frameHeight / currentScale;

      ctx.drawImage(img, sx, sy, sWidth, sHeight, 0, 0, outW, outH);

      const outputMime =
        file.type === "image/jpeg" ? "image/jpeg" : "image/png";
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), outputMime, 0.92)
      );
      if (!blob) throw new Error("Failed to export cropped image");
      onConfirm(blob, radius, aspect);
    } finally {
      setExporting(false);
    }
  }

  return (
    <div
      className="overlay-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Crop and style image"
    >
      <div className="overlay-card" style={{ maxWidth: 440, textAlign: "left" }}>
        <div className="room-top-row">
          <div>
            <h3 style={{ margin: 0 }}>
              {mode === "sticker" ? "Crop Sticker (256x256)" : "Crop Meme Image"}
            </h3>
            <p className="muted" style={{ margin: "4px 0 0", fontSize: 12 }}>
              Drag to reposition, zoom, and adjust corner radius.
            </p>
          </div>
          <button type="button" onClick={onCancel} className="btn-ghost btn-sm">
            Close
          </button>
        </div>

        {mode === "meme" && (
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <span className="muted" style={{ fontSize: 12 }}>
              Aspect ratio:
            </span>
            {(["1:1", "4:5"] as const).map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => setAspect(ratio)}
                className={`btn-ghost btn-sm ${
                  aspect === ratio ? "is-active-filter" : ""
                }`}
              >
                {ratio}
              </button>
            ))}
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "center" }}>
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="crop-stage"
            style={{
              width: frameWidth,
              height: frameHeight,
              borderRadius: `${radius}%`,
            }}
          >
            {imageUrl && (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                ref={imgRef}
                src={imageUrl}
                alt="Crop preview"
                draggable={false}
                onLoad={(e) => {
                  const t = e.currentTarget;
                  setNaturalSize({
                    w: t.naturalWidth || 1,
                    h: t.naturalHeight || 1,
                  });
                }}
                style={{
                  position: "absolute",
                  left: "50%",
                  top: "50%",
                  width: renderedW,
                  height: renderedH,
                  maxWidth: "none",
                  transform: `translate(calc(-50% + ${offset.x}px), calc(-50% + ${offset.y}px))`,
                  pointerEvents: "none",
                }}
              />
            )}
          </div>
        </div>

        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
          <span style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Zoom</span>
            <strong>{zoom.toFixed(2)}x</strong>
          </span>
          <input
            type="range"
            min={1}
            max={3.5}
            step={0.05}
            value={zoom}
            onChange={(e) => setZoom(parseFloat(e.target.value))}
          />
        </label>

        <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 13 }}>
          <span style={{ display: "flex", justifyContent: "space-between" }}>
            <span>Corner radius</span>
            <strong>{radius}%</strong>
          </span>
          <input
            type="range"
            min={0}
            max={50}
            step={1}
            value={radius}
            onChange={(e) => setRadius(parseInt(e.target.value, 10))}
          />
        </label>

        <div style={{ display: "flex", gap: 10 }}>
          <button
            type="button"
            onClick={onCancel}
            className="btn btn-secondary"
            style={{ flex: 1 }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            className="btn"
            style={{ flex: 1 }}
          >
            {exporting ? "Cropping..." : "Apply & Upload"}
          </button>
        </div>
      </div>
    </div>
  );
}
