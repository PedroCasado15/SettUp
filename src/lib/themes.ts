export type AppThemeId = "sett" | "crimson" | "emerald" | "obsidian";

export interface AppThemeOption {
  id: AppThemeId;
  name: string;
  description: string;
  accent: string;
  secondary: string;
  glowA: string;
  glowB: string;
}

export const APP_THEMES: AppThemeOption[] = [
  {
    id: "sett",
    name: "Sett Clássico",
    description: "Dourado metálico com detalhes sutis em carmesim.",
    accent: "#e5a93c",
    secondary: "#c9384a",
    glowA: "rgba(229, 169, 60, 0.13)",
    glowB: "rgba(201, 56, 74, 0.13)",
  },
  {
    id: "crimson",
    name: "Carmesim Arena",
    description: "Energia intensa em vermelho carmesim e âmbar.",
    accent: "#e04a5c",
    secondary: "#e5a93c",
    glowA: "rgba(201, 56, 74, 0.16)",
    glowB: "rgba(229, 169, 60, 0.1)",
  },
  {
    id: "emerald",
    name: "Esmeralda",
    description: "Visual moderno e tranquilo em verde esmeralda e ciano.",
    accent: "#10b981",
    secondary: "#0ea5e9",
    glowA: "rgba(16, 185, 129, 0.14)",
    glowB: "rgba(14, 165, 233, 0.11)",
  },
  {
    id: "obsidian",
    name: "Obsidiana Neutro",
    description: "Minimalista em grafite e prata sobre Mica escuro.",
    accent: "#cbd5e1",
    secondary: "#64748b",
    glowA: "rgba(148, 163, 184, 0.09)",
    glowB: "rgba(71, 85, 105, 0.1)",
  },
];

const STORAGE_KEY = "settup-theme";

export function loadSavedTheme(): AppThemeId {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (
      raw === "sett" ||
      raw === "crimson" ||
      raw === "emerald" ||
      raw === "obsidian"
    ) {
      return raw;
    }
  } catch {
    // Fallback silencioso
  }
  return "sett";
}

export function applyAppTheme(themeId: AppThemeId): void {
  document.documentElement.dataset.theme = themeId;
  try {
    window.localStorage.setItem(STORAGE_KEY, themeId);
  } catch {
    // Ignora falha de storage
  }
}

export function getThemeOption(themeId: string): AppThemeOption {
  return (
    APP_THEMES.find((t) => t.id === themeId) ?? APP_THEMES[0]
  );
}
