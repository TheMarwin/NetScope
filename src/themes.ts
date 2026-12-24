export const vars = ["bg", "surface", "surface2", "border", "text", "muted", "accent", "accent2", "good", "warn", "bad"] as const;
export type Theme = Record<(typeof vars)[number], string>;
const base: Theme = { bg: "#0B1120", surface: "#111B2B", surface2: "#152235", border: "#243248", text: "#E5EDF7", muted: "#8797AC", accent: "#38BDF8", accent2: "#22A6D5", good: "#36C991", warn: "#E8B45A", bad: "#E66C75" };
export const builtin: Record<string, Theme> = {
  "Midnight Engineering": base,
  "Arctic Blue": { ...base, bg: "#0a1626", surface: "#0f2036", surface2: "#142a45", border: "#22405f", accent: "#7dd3fc", accent2: "#38bdf8" },
  "Graphite": { ...base, bg: "#111214", surface: "#191b1e", surface2: "#212429", border: "#2e3238", accent: "#60a5fa", accent2: "#3b82f6" },
  "Deep Ocean": { ...base, bg: "#04141a", surface: "#08212a", surface2: "#0c2c37", border: "#16414f", accent: "#2dd4bf", accent2: "#14b8a6" },
  "High Contrast": { ...base, bg: "#000000", surface: "#0a0a0a", surface2: "#171717", border: "#8a8a8a", text: "#ffffff", muted: "#d0d0d0", accent: "#00d5ff", accent2: "#00a8cc", good: "#00ff9c", warn: "#ffd000", bad: "#ff5c6c" },
  "Light Engineering": { bg: "#e9eef5", surface: "#ffffff", surface2: "#f3f6fa", border: "#d3dce8", text: "#132033", muted: "#55657c", accent: "#0369a1", accent2: "#0284c7", good: "#0f7a54", warn: "#955b00", bad: "#c2313c" },
};
export const isTheme = (x: any): x is Theme => !!x && vars.every((v) => /^#[0-9a-f]{6}$/i.test(x[v]));
