import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { Check, X, ZoomIn } from "lucide-react";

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
  const [imageUrl, setImageUrl] = useState<string>("");
  const [naturalSize, setNaturalSize] = useState<{ w: number; h: number }>({
    w: 1,
    h: 1,
  });
  const [aspect, setAspect] = useState<CropAspect>("1:1");
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [radius, setRadius] = useState(initialRadius);
  const [exporting, setExporting] = useState(false);

  const draggingRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  }>({ active: false, startX: 0, startY: 0, originX: 0, originY: 0 });

  const frameRef = useRef<HTMLDivElement>(null);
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

  // Base cover scale so the image always fills the crop box at zoom = 1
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

      // Map crop viewport back to natural image coordinates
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
      role="dialog"
      aria-modal="true"
      aria-label="Crop and style image"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md"
    >
      <div className="w-full max-w-md rounded-2xl border border-white/20 bg-neutral-950 p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-white">
              {mode === "sticker"
                ? "Crop Sticker (256×256)"
                : "Crop Meme Image"}
            </h3>
            <p className="text-xs text-slate-400">
              Drag to reposition, zoom, and preview corner radius.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel crop"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {mode === "meme" && (
          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 mr-1">Aspect ratio:</span>
            {(["1:1", "4:5"] as const).map((ratio) => (
              <button
                key={ratio}
                type="button"
                onClick={() => setAspect(ratio)}
                className={`rounded-lg px-3 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                  aspect === ratio
                    ? "bg-white text-neutral-950"
                    : "border border-white/15 bg-black/40 text-slate-300 hover:text-white"
                }`}
              >
                {ratio}
              </button>
            ))}
          </div>
        )}

        {/* Drag & Zoom Crop Stage */}
        <div className="flex justify-center">
          <div
            ref={frameRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="relative overflow-hidden border-2 border-dashed border-white/50 bg-neutral-900 touch-none cursor-grab active:cursor-grabbing select-none"
            style={{
              width: frameWidth,
              height: frameHeight,
              borderRadius: `${radius}%`,
            }}
          >
            {imageUrl && (
              <img
                ref={imgRef}
                src={imageUrl}
                alt="Crop preview"
                onLoad={(e) => {
                  const target = e.currentTarget;
                  setNaturalSize({
                    w: target.naturalWidth || 1,
                    h: target.naturalHeight || 1,
                  });
                }}
                draggable={false}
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

        {/* Zoom & Radius Controls */}
        <div className="space-y-3">
          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5">
                <ZoomIn className="h-3.5 w-3.5" />
                Zoom
              </span>
              <span className="font-mono-tabular">{zoom.toFixed(2)}×</span>
            </div>
            <input
              type="range"
              min={1}
              max={3.5}
              step={0.05}
              value={zoom}
              onChange={(e) => setZoom(parseFloat(e.target.value))}
              className="w-full accent-[var(--theme-accent)] cursor-pointer"
            />
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>Corner radius</span>
              <span className="font-mono-tabular">{radius}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={50}
              step={1}
              value={radius}
              onChange={(e) => setRadius(parseInt(e.target.value, 10))}
              className="w-full accent-[var(--theme-accent)] cursor-pointer"
            />
          </div>
        </div>

        <div className="flex items-center gap-3 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/20 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleExport}
            disabled={exporting}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2.5 text-sm font-bold text-white cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: "var(--theme-accent)" }}
          >
            <Check className="h-4 w-4" />
            <span>{exporting ? "Cropping..." : "Apply & Upload"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
