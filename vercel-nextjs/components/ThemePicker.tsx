"use client";

import { useEffect, useState } from "react";
import { THEMES, getThemeById } from "@/config/themes";

const STORAGE_KEY = "xo_bindi_theme_id";

function applyBodyTheme(themeId: string) {
  const theme = getThemeById(themeId);
  const body = document.body;
  body.style.setProperty("--theme-gradient", theme.gradient);
  body.style.setProperty("--theme-surface", theme.surface);
  body.style.setProperty("--theme-border", theme.surfaceBorder);
  body.style.setProperty("--theme-accent", theme.accent);
  body.style.setProperty("--theme-accent-glow", theme.accentGlow);
  body.style.setProperty("--theme-secondary", theme.secondaryAccent);
  body.style.background = theme.gradient;
}

export function ThemePicker({ defaultThemeId }: { defaultThemeId: string }) {
  const [selectedId, setSelectedId] = useState<string>(defaultThemeId);
  const [hasOverride, setHasOverride] = useState(false);

  useEffect(() => {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && THEMES.some((t) => t.id === saved)) {
      setSelectedId(saved);
      setHasOverride(true);
      applyBodyTheme(saved);
    } else {
      setSelectedId(defaultThemeId);
      setHasOverride(false);
      applyBodyTheme(defaultThemeId);
    }
  }, [defaultThemeId]);

  function handleChange(nextId: string) {
    window.localStorage.setItem(STORAGE_KEY, nextId);
    setSelectedId(nextId);
    setHasOverride(true);
    applyBodyTheme(nextId);
  }

  function handleReset() {
    window.localStorage.removeItem(STORAGE_KEY);
    setSelectedId(defaultThemeId);
    setHasOverride(false);
    applyBodyTheme(defaultThemeId);
  }

  return (
    <div className="theme-picker">
      <select
        aria-label="Choose theme"
        value={selectedId}
        onChange={(e) => handleChange(e.target.value)}
        className="theme-select"
      >
        {THEMES.map((theme) => (
          <option key={theme.id} value={theme.id}>
            {theme.name}
          </option>
        ))}
      </select>
      {hasOverride && (
        <button
          type="button"
          onClick={handleReset}
          className="btn-ghost btn-sm"
          title="Reset to default theme"
        >
          Default
        </button>
      )}
    </div>
  );
}
