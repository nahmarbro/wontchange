import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { supabase } from "./config";

export type Colors = { bg: string; surface: string; text: string; muted: string; border: string; accent: string };

export const PRESETS: Record<string, Colors> = {
  midnight: { bg: "#070707", surface: "#111111", text: "#f2f2f2", muted: "#8a8a8a", border: "#2a2a2a", accent: "#3b9eff" },
  blood:    { bg: "#0a0405", surface: "#170a0c", text: "#f6eaea", muted: "#a08080", border: "#3a1a1e", accent: "#e0283a" },
  toxic:    { bg: "#050806", surface: "#0d140f", text: "#ecf7ee", muted: "#7f9a86", border: "#1f3326", accent: "#39e36b" },
  chrome:   { bg: "#0c0d10", surface: "#16181d", text: "#e9edf3", muted: "#8c94a3", border: "#2c313a", accent: "#c7d0de" },
  sunset:   { bg: "#0b0605", surface: "#170e0a", text: "#fbefe6", muted: "#a88f80", border: "#3b2619", accent: "#ff7a1a" },
  paper:    { bg: "#f4f1ea", surface: "#ffffff", text: "#111111", muted: "#6b6b6b", border: "#d9d4c8", accent: "#111111" },
};

export function applyColors(c: Colors) {
  const r = document.documentElement.style;
  (Object.keys(c) as (keyof Colors)[]).forEach((k) => r.setProperty(`--wc-${k}`, c[k]));
}

type Theme = { preset: string; colors: Colors };
const Ctx = createContext<{ theme: Theme; reload: () => Promise<void> } | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>({ preset: "midnight", colors: PRESETS.midnight! });
  const reload = async () => {
    const { data } = await supabase.from("wc_app_theme").select("preset, colors").eq("id", 1).maybeSingle();
    if (!data) return;
    const base = PRESETS[data.preset] ?? PRESETS.midnight!;
    const colors = { ...base, ...(data.colors as Partial<Colors>) };
    setTheme({ preset: data.preset, colors });
    applyColors(colors);
  };
  useEffect(() => { void reload(); }, []);
  return <Ctx.Provider value={{ theme, reload }}>{children}</Ctx.Provider>;
}

export function useAppTheme() {
  const v = useContext(Ctx);
  if (!v) throw new Error("Wrap your app in <ThemeProvider>");
  return v;
}
