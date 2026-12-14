import { useCallback, useEffect, useState } from "react";
import { ThemePicker } from "./components/ThemePicker";
import { DEFAULT_BOARD_CONFIG, type BoardConfig } from "./config/board";
import { DEFAULT_THEME_ID, getThemeById } from "./config/themes";
import { getStoredThemeId, setStoredThemeId } from "./lib/player";
import { AdminPage } from "./pages/AdminPage";
import { HomePage } from "./pages/HomePage";
import { RoomPage } from "./pages/RoomPage";

export default function App() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== "undefined" ? window.location.pathname : "/"
  );
  const [serverDefaultThemeId, setServerDefaultThemeId] =
    useState<string>(DEFAULT_THEME_ID);
  const [localThemeId, setLocalThemeId] = useState<string | null>(() =>
    getStoredThemeId()
  );
  const [boardConfig, setBoardConfig] = useState<BoardConfig>(
    DEFAULT_BOARD_CONFIG
  );

  const activeThemeId = localThemeId ?? serverDefaultThemeId;

  const applyThemeToBody = useCallback((themeId: string) => {
    const theme = getThemeById(themeId);
    const root = document.documentElement;
    root.style.setProperty("--theme-gradient", theme.gradient);
    root.style.setProperty("--theme-surface", theme.surface);
    root.style.setProperty("--theme-border", theme.surfaceBorder);
    root.style.setProperty("--theme-accent", theme.accent);
    root.style.setProperty("--theme-accent-glow", theme.accentGlow);
    root.style.setProperty("--theme-secondary", theme.secondaryAccent);
    document.body.style.background = theme.gradient;
  }, []);

  useEffect(() => {
    applyThemeToBody(activeThemeId);
  }, [activeThemeId, applyThemeToBody]);

  // Fetch server default theme & board config and subscribe to live updates
  useEffect(() => {
    let active = true;
    fetch("/api/theme")
      .then((res) => res.json())
      .then((data: { themeId?: string }) => {
        if (active && data.themeId) {
          setServerDefaultThemeId(data.themeId);
        }
      })
      .catch(() => {});

    fetch("/api/board")
      .then((res) => res.json())
      .then((data: { boardConfig?: BoardConfig }) => {
        if (active && data.boardConfig) {
          setBoardConfig(data.boardConfig);
        }
      })
      .catch(() => {});

    const es = new EventSource("/api/config/events");
    es.addEventListener("theme", (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data) as {
          themeId?: string;
        };
        if (data.themeId) {
          setServerDefaultThemeId(data.themeId);
        }
      } catch {
        // ignore
      }
    });

    es.addEventListener("board", (e) => {
      try {
        const data = JSON.parse((e as MessageEvent).data) as {
          boardConfig?: BoardConfig;
        };
        if (data.boardConfig) {
          setBoardConfig(data.boardConfig);
        }
      } catch {
        // ignore
      }
    });

    return () => {
      active = false;
      es.close();
    };
  }, []);

  // Browser back/forward navigation
  useEffect(() => {
    const onPopState = () => {
      setPathname(window.location.pathname);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const navigate = useCallback((nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, "", nextPath);
      setPathname(nextPath);
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, []);

  function handleSelectLocalTheme(themeId: string) {
    setStoredThemeId(themeId);
    setLocalThemeId(themeId);
  }

  function handleResetLocalTheme() {
    setStoredThemeId(null);
    setLocalThemeId(null);
  }

  const roomMatch = pathname.match(/^\/room\/([A-Za-z0-9_-]+)\/?$/);
  const isAdmin = pathname === "/admin" || pathname === "/admin/";

  return (
    <div className="min-h-screen flex flex-col">
      {/* Three-zone Top Navigation Bar */}
      <header className="border-b border-white/10 bg-black/25 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8 py-4">
          {/* Zone 1: Brand wordmark */}
          <a
            href="/"
            onClick={(e) => {
              e.preventDefault();
              navigate("/");
            }}
            className="inline-flex items-center gap-2.5 text-lg font-extrabold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            <span className="bindi-dot shrink-0" aria-hidden="true" />
            <span>XO · Forehead Edition</span>
          </a>

          {/* Zone 2: Clean single-line navigation links */}
          <nav className="flex items-center gap-6 text-sm font-medium text-slate-300">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                navigate("/");
              }}
              className={`hover:text-white transition-colors whitespace-nowrap shrink-0 ${
                !roomMatch && !isAdmin
                  ? "text-white underline underline-offset-4"
                  : ""
              }`}
            >
              Lobby
            </a>
          </nav>

          {/* Zone 3: Theme picker action */}
          <div className="flex items-center shrink-0">
            <ThemePicker
              activeThemeId={activeThemeId}
              hasLocalOverride={localThemeId !== null}
              onSelectTheme={handleSelectLocalTheme}
              onResetToDefault={handleResetLocalTheme}
            />
          </div>
        </div>
      </header>

      <div className="flex-1">
        {roomMatch ? (
          <RoomPage
            roomId={roomMatch[1]}
            boardConfig={boardConfig}
            onNavigate={navigate}
          />
        ) : isAdmin ? (
          <AdminPage
            onNavigate={navigate}
            onDefaultThemeChanged={setServerDefaultThemeId}
            onBoardConfigChanged={setBoardConfig}
          />
        ) : (
          <HomePage onNavigate={navigate} />
        )}
      </div>
    </div>
  );
}
