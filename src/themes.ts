export const vars = ["bg", "panel", "border", "text", "muted", "accent", "good", "warn", "bad"] as const;
const t = (bg: string, panel: string, border: string, accent: string, text = "#e5edf7", muted = "#8796ab") =>
  ({ bg, panel, border, text, muted, accent, good: "#5ed6a0", warn: "#f5b942", bad: "#ee6a6a" });
export const themes: Record<string, Record<string, string>> = {
  ice: t("#0a101c", "#121a2a", "#233049", "#4cc9ff"),
  graphite: t("#111214", "#191b1f", "#2b2f36", "#3b82f6"),
  terminal: t("#070d0a", "#0d1712", "#1c3227", "#4ade80"),
  amber: t("#100d08", "#1a150d", "#342a18", "#f59e0b"),
  violet: t("#0e0b18", "#171327", "#2b2445", "#a78bfa"),
  daylight: t("#eef2f7", "#ffffff", "#d5ddea", "#0369a1", "#111827", "#566377"),
};
