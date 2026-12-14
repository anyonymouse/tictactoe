import { useEffect, useRef, useState } from "react";
import { Palette, RotateCcw } from "lucide-react";
import { THEMES, getThemeById } from "../config/themes";

interface ThemePickerProps {
  activeThemeId: string;
  hasLocalOverride: boolean;
  onSelectTheme: (themeId: string) => void;
  onResetToDefault: () => void;
}

export function ThemePicker({
  activeThemeId,
  hasLocalOverride,
  onSelectTheme,
  onResetToDefault,
}: ThemePickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const activeTheme = getThemeById(activeThemeId);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(e.target as Node)
      ) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label="Choose visual theme"
        className="inline-flex items-center gap-2 rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm font-medium text-slate-100 transition-colors hover:border-white/30 hover:bg-black/45 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white whitespace-nowrap shrink-0 min-h-[40px]"
      >
        <span
          className="h-3.5 w-3.5 rounded-full shrink-0 border border-white/30"
          style={{ background: activeTheme.gradient }}
        />
        <Palette className="h-4 w-4 text-slate-300 shrink-0" />
        <span className="hidden sm:inline">{activeTheme.name}</span>
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-64 rounded-xl border border-white/15 bg-neutral-950/95 p-2 shadow-2xl backdrop-blur-xl z-50"
        >
          <div className="flex items-center justify-between px-2.5 py-1.5 text-xs text-slate-400">
            <span>Theme</span>
            {hasLocalOverride && (
              <button
                type="button"
                onClick={() => {
                  onResetToDefault();
                  setOpen(false);
                }}
                className="inline-flex items-center gap-1 text-slate-300 hover:text-white transition-colors"
              >
                <RotateCcw className="h-3 w-3" />
                Use site default
              </button>
            )}
          </div>
          <div className="mt-1 space-y-1">
            {THEMES.map((theme) => {
              const selected = theme.id === activeThemeId;
              return (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => {
                    onSelectTheme(theme.id);
                    setOpen(false);
                  }}
                  className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-sm transition-colors ${
                    selected
                      ? "bg-white/15 text-white font-semibold"
                      : "text-slate-300 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className="h-5 w-5 rounded-md border border-white/25 shrink-0"
                      style={{ background: theme.gradient }}
                    />
                    <span>{theme.name}</span>
                  </span>
                  <span
                    className="h-2.5 w-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: theme.accent,
                      boxShadow: `0 0 8px ${theme.accentGlow}`,
                    }}
                  />
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
