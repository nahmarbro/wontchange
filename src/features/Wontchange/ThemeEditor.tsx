
import { useEffect, useState } from "react";
import { supabase } from "./config";
import {
  PRESETS,
  applyColors,
  useAppTheme,
  type Colors,
} from "./theme";

const COLOR_LABELS: { key: keyof Colors; label: string }[] = [
  { key: "bg", label: "Background" },
  { key: "surface", label: "Panels" },
  { key: "text", label: "Text" },
  { key: "muted", label: "Muted text" },
  { key: "border", label: "Borders" },
  { key: "accent", label: "Accent" },
];

export function ThemeEditor() {
  const { theme, reload } = useAppTheme();

  const [preset, setPreset] = useState(theme.preset);
  const [colors, setColors] = useState<Colors>(theme.colors);
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPreset(theme.preset);
    setColors(theme.colors);
  }, [theme]);

  function choosePreset(name: string) {
    const selected = PRESETS[name];
    if (!selected) return;

    setPreset(name);
    setColors({ ...selected });
    applyColors(selected);
    setMessage("");
  }

  function changeColor(key: keyof Colors, value: string) {
    const updated = { ...colors, [key]: value };

    setColors(updated);
    setPreset("custom");
    applyColors(updated);
    setMessage("");
  }

  async function saveTheme() {
    setSaving(true);
    setMessage("");

    try {
      const { data: authData, error: authError } =
        await supabase.auth.getUser();

      if (authError) throw authError;

      const { error } = await supabase
        .from("wc_app_theme")
        .upsert(
          {
            id: 1,
            preset,
            colors,
            updated_by: authData.user?.id ?? null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "id" }
        );

      if (error) throw error;

      await reload();
      setMessage("Theme saved successfully.");
    } catch (error) {
      console.error("Theme save failed:", error);
      setMessage(
        error instanceof Error
          ? error.message
          : "Could not save theme. Check your permissions."
      );
    } finally {
      setSaving(false);
    }
  }

  function resetTheme() {
    setPreset(theme.preset);
    setColors({ ...theme.colors });
    applyColors(theme.colors);
    setMessage("Restored the saved theme.");
  }

  return (
    <section className="wc-panel">
      <strong>WONTCHANGE APP THEME</strong>

      <div className="wc-row">
        {Object.entries(PRESETS).map(([name, presetColors]) => (
          <button
            key={name}
            type="button"
            className="wc-btn"
            aria-pressed={preset === name}
            onClick={() => choosePreset(name)}
          >
            {name.toUpperCase()}
          </button>
        ))}
      </div>

      <strong>CUSTOM COLORS</strong>

      <div className="wc-row">
        {COLOR_LABELS.map(({ key, label }) => (
          <label
            key={key}
            className="wc-row"
            style={{ gap: 6 }}
          >
            <input
              type="color"
              value={colors[key]}
              onChange={(event) =>
                changeColor(key, event.target.value)
              }
              aria-label={label}
            />
            <span className="wc-muted">{label}</span>
          </label>
        ))}
      </div>

      <div
        className="wc-panel"
        style={{
          background: colors.surface,
          color: colors.text,
          borderColor: colors.border,
        }}
      >
        <strong>LIVE PREVIEW</strong>
        <span style={{ color: colors.accent }}>
          WONTCHANGE
        </span>
        <span style={{ color: colors.muted }}>
          Community + Clothing
        </span>
      </div>

      <div className="wc-row">
        <button
          type="button"
          className="wc-btn primary"
          onClick={saveTheme}
          disabled={saving}
        >
          {saving ? "SAVING..." : "SAVE COLORS"}
        </button>

        <button
          type="button"
          className="wc-btn"
          onClick={resetTheme}
          disabled={saving}
        >
          RESET
        </button>
      </div>

      {message && (
        <span className="wc-muted" role="status">
          {message}
        </span>
      )}
    </section>
  );
}
