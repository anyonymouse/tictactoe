export interface ThemeConfig {
  id: string;
  name: string;
  gradient: string;
  surface: string;
  surfaceBorder: string;
  accent: string;
  accentGlow: string;
  secondaryAccent: string;
}

export const THEMES: ThemeConfig[] = [
  {
    id: "maroon-night",
    name: "Maroon Night",
    gradient:
      "radial-gradient(circle at 20% 10%, #4b0f1f 0%, #1d070f 48%, #0b0508 100%)",
    surface: "rgba(28, 10, 17, 0.78)",
    surfaceBorder: "rgba(255, 107, 138, 0.2)",
    accent: "#ff2e55",
    accentGlow: "rgba(255, 46, 85, 0.65)",
    secondaryAccent: "#f59e0b",
  },
  {
    id: "saffron-sunset",
    name: "Saffron Sunset",
    gradient:
      "radial-gradient(circle at 25% 12%, #5c250b 0%, #241008 48%, #0d0705 100%)",
    surface: "rgba(32, 16, 9, 0.78)",
    surfaceBorder: "rgba(251, 146, 60, 0.22)",
    accent: "#f97316",
    accentGlow: "rgba(249, 115, 22, 0.65)",
    secondaryAccent: "#fde047",
  },
  {
    id: "ocean-bindi",
    name: "Ocean Bindi",
    gradient:
      "radial-gradient(circle at 18% 12%, #0d3b52 0%, #091d2e 50%, #040b12 100%)",
    surface: "rgba(9, 25, 38, 0.78)",
    surfaceBorder: "rgba(56, 189, 248, 0.22)",
    accent: "#f43f5e",
    accentGlow: "rgba(244, 63, 94, 0.65)",
    secondaryAccent: "#22d3ee",
  },
  {
    id: "emerald-temple",
    name: "Emerald Temple",
    gradient:
      "radial-gradient(circle at 20% 10%, #0c3d2e 0%, #071e17 50%, #040c0a 100%)",
    surface: "rgba(8, 28, 22, 0.78)",
    surfaceBorder: "rgba(52, 211, 153, 0.22)",
    accent: "#ef4444",
    accentGlow: "rgba(239, 68, 68, 0.65)",
    secondaryAccent: "#34d399",
  },
  {
    id: "neon-mehendi",
    name: "Neon Mehendi",
    gradient:
      "radial-gradient(circle at 20% 10%, #313d0c 0%, #161d09 50%, #080b04 100%)",
    surface: "rgba(22, 28, 10, 0.78)",
    surfaceBorder: "rgba(163, 230, 53, 0.24)",
    accent: "#ff3366",
    accentGlow: "rgba(255, 51, 102, 0.65)",
    secondaryAccent: "#a3e635",
  },
  {
    id: "midnight-gold",
    name: "Midnight Gold",
    gradient:
      "radial-gradient(circle at 22% 10%, #3b2d10 0%, #171209 50%, #080705 100%)",
    surface: "rgba(24, 19, 10, 0.8)",
    surfaceBorder: "rgba(250, 204, 21, 0.22)",
    accent: "#e11d48",
    accentGlow: "rgba(225, 29, 72, 0.65)",
    secondaryAccent: "#facc15",
  },
];

export const DEFAULT_THEME_ID = "maroon-night";

export function getThemeById(id: string | null | undefined): ThemeConfig {
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
}
