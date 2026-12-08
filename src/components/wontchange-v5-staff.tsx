// WONTCHANGE v5 staff, comment-identity and phone-layout additions.
// Standalone: imports React only. Your app supplies its existing Supabase client.
// No Lovable service, credentials, auth provider, or global app replacement.
import React, { useEffect, useState } from "react";
import { BadgeUploadPanel, CustomVerificationBadge } from "./wontchange-v63-badges";

export type SupabaseLike = any;
export type StaffRole = "owner" | "admin" | "moderator";

export interface StaffStyleRow {
  user_id: string;
  badge_symbol: string;
  badge_color: string;
  name_color: string;
}

export interface StaffScheme {
  id: string;
  label: string;
  background: string;
  foreground: string;
  card: string;
  accent: string;
  colorScheme: "light" | "dark";
}

export interface StaffAppearanceRow {
  user_id: string;
  scheme_id: string;
  background: string;
  foreground: string;
  card: string;
  accent: string;
}

export const STAFF_SCHEMES: readonly StaffScheme[] = [
  {
    id: "classic",
    label: "Classic",
    background: "#090909",
    foreground: "#F5F5F5",
    card: "#151515",
    accent: "#E292FE",
    colorScheme: "dark",
  },
  {
    id: "paper",
    label: "Paper",
    background: "#F5F1E8",
    foreground: "#191714",
    card: "#FFFFFF",
    accent: "#7C3AED",
    colorScheme: "light",
  },
  {
    id: "bubblegum",
    label: "Bubblegum",
    background: "#FFF0F6",
    foreground: "#351522",
    card: "#FFFFFF",
    accent: "#C2185B",
    colorScheme: "light",
  },
  {
    id: "ocean",
    label: "Ocean",
    background: "#071A26",
    foreground: "#EAF7FF",
    card: "#0D2B3A",
    accent: "#38BDF8",
    colorScheme: "dark",
  },
  {
    id: "forest",
    label: "Forest",
    background: "#0C1A12",
    foreground: "#EDF8EF",
    card: "#14301E",
    accent: "#86EFAC",
    colorScheme: "dark",
  },
  {
    id: "sunset",
    label: "Sunset",
    background: "#211108",
    foreground: "#FFF4E8",
    card: "#351C0E",
    accent: "#FB923C",
    colorScheme: "dark",
  },
  {
    id: "midnight",
    label: "Midnight",
    background: "#080D1F",
    foreground: "#F2F5FF",
    card: "#111A35",
    accent: "#A5B4FC",
    colorScheme: "dark",
  },
  {
    id: "mono",
    label: "Mono",
    background: "#000000",
    foreground: "#FFFFFF",
    card: "#111111",
    accent: "#FFFFFF",
    colorScheme: "dark",
  },
  {
    id: "cherry",
    label: "Cherry",
    background: "#22080E",
    foreground: "#FFF1F2",
    card: "#3A0D18",
    accent: "#FDA4AF",
    colorScheme: "dark",
  },
  {
    id: "cobalt",
    label: "Cobalt",
    background: "#07133D",
    foreground: "#F3F6FF",
    card: "#102365",
    accent: "#93C5FD",
    colorScheme: "dark",
  },
  {
    id: "mint",
    label: "Mint",
    background: "#071D18",
    foreground: "#ECFDF5",
    card: "#0D352B",
    accent: "#6EE7B7",
    colorScheme: "dark",
  },
  {
    id: "contrast",
    label: "High Contrast",
    background: "#000000",
    foreground: "#FFFFFF",
    card: "#000000",
    accent: "#FFFF00",
    colorScheme: "dark",
  },
] as const;

const HEX_COLOR = /^#[0-9a-f]{6}$/i;
export const APPEARANCE_EVENT = "wc5:appearance-changed";
const IDENTITY_EVENT = "wc5:identity-changed";

export function normalizeHexColor(value: string): string {
  const color = value.trim().toUpperCase();
  if (!HEX_COLOR.test(color)) throw new Error("Use a six-digit hex color such as #38BDF8.");
  return color;
}

export function normalizeBadgeSymbol(value: string): string {
  const symbol = value.trim();
  if (!symbol || symbol.length > 8 || /[<>\u0000-\u001f\u007f]/.test(symbol)) {
    throw new Error("Use one text or emoji badge symbol, up to 8 characters, without brackets.");
  }
  return symbol;
}

function luminance(color: string): number {
  const hex = normalizeHexColor(color).slice(1);
  const channels = [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  const linear = channels.map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * (linear[0] ?? 0) + 0.7152 * (linear[1] ?? 0) + 0.0722 * (linear[2] ?? 0);
}

export function contrastRatio(a: string, b: string): number {
  const first = luminance(a);
  const second = luminance(b);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

export function readableTextOn(background: string): string {
  return contrastRatio(background, "#000000") >= contrastRatio(background, "#FFFFFF")
    ? "#000000"
    : "#FFFFFF";
}

export function appearanceIssue(
  row: Pick<StaffAppearanceRow, "background" | "foreground" | "card" | "accent">,
): string {
  try {
    if (contrastRatio(row.background, row.foreground) < 4.5)
      return "Background and text need a contrast ratio of at least 4.5:1.";
    if (contrastRatio(row.card, row.foreground) < 4.5)
      return "Cards and text need a contrast ratio of at least 4.5:1.";
    if (contrastRatio(row.accent, readableTextOn(row.accent)) < 4.5)
      return "Choose a brighter or darker accent so button text stays readable.";
    return "";
  } catch (error) {
    return error instanceof Error ? error.message : "Check the selected colors.";
  }
}

export function StaffIdentity({
  supabase,
  userId,
  label,
  href,
  fallbackBadge = null,
  staffStyle = null,
  skipLoad = false,
  textStyle,
  truncate = false,
}: {
  supabase: SupabaseLike;
  userId: string;
  label: string;
  href?: string;
  fallbackBadge?: React.ReactNode;
  staffStyle?: StaffStyleRow | null;
  skipLoad?: boolean;
  textStyle?: React.CSSProperties;
  truncate?: boolean;
}) {
  const [loadedStyle, setLoadedStyle] = useState<StaffStyleRow | null>(null);
  useEffect(() => {
    let active = true;
    if (skipLoad) return;
    setLoadedStyle(null);
    const load = async () => {
      try {
        const { data, error } = await supabase
          .from("wc5_staff_styles")
          .select("user_id, badge_symbol, badge_color, name_color")
          .eq("user_id", userId)
          .maybeSingle();
        if (active) setLoadedStyle(error ? null : (data ?? null));
      } catch {
        if (active) setLoadedStyle(null);
      }
    };
    void load();
    window.addEventListener(IDENTITY_EVENT, load);
    return () => {
      active = false;
      window.removeEventListener(IDENTITY_EVENT, load);
    };
  }, [supabase, userId, skipLoad]);
  const style = skipLoad ? staffStyle : loadedStyle;
  const nameStyle: React.CSSProperties = {
    color: style?.name_color || "inherit",
    minWidth: 0,
    ...(truncate ? { overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" } : {}),
    ...textStyle,
  };
  const name = <span style={nameStyle}>{label}</span>;
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        minWidth: 0,
        maxWidth: "100%",
      }}
    >
      {href ? (
        <a href={href} style={{ color: "inherit", textDecoration: "none", minWidth: 0 }}>
          {name}
        </a>
      ) : (
        name
      )}
      <span className="inline-flex size-5 shrink-0"><CustomVerificationBadge client={supabase} userId={userId} fallback={style ? (
        <span
          role="img"
          aria-label="Custom staff verification symbol"
          title="Staff verification"
          style={{ color: style.badge_color, flexShrink: 0, lineHeight: 1 }}
        >
          {style.badge_symbol}
        </span>
      ) : (
        fallbackBadge
      )} /></span>
    </span>
  );
}

export function PhoneSafeArea() {
  useEffect(() => {
    const meta =
      document.querySelector('meta[name="viewport"]') ??
      document.head.appendChild(document.createElement("meta"));
    meta.setAttribute("name", "viewport");
    const oldViewport = meta.getAttribute("content");
    const parts = (oldViewport || "width=device-width, initial-scale=1")
      .split(",")
      .map((part) => part.trim())
      .filter((part) => !part.startsWith("viewport-fit="));
    meta.setAttribute("content", [...parts, "viewport-fit=cover"].join(", "));
    const style = document.createElement("style");
    style.setAttribute("data-wc5-phone", "true");
    style.textContent = `
      :root { --wc5-safe-top: env(safe-area-inset-top, 0px); --wc5-safe-right: env(safe-area-inset-right, 0px); --wc5-safe-bottom: env(safe-area-inset-bottom, 0px); --wc5-safe-left: env(safe-area-inset-left, 0px); }
      body { box-sizing: border-box; min-width: 320px; padding-top: var(--wc5-safe-top); padding-right: var(--wc5-safe-right); padding-bottom: var(--wc5-safe-bottom); padding-left: var(--wc5-safe-left); }
      body > #root { min-height: 100dvh; }
      img, video, canvas, audio { max-width: 100%; }
      [data-wc5-fixed-header] { padding-top: var(--wc5-safe-top); }
      @media (max-width: 640px) { input, textarea, select { font-size: 16px; } }
    `;
    document.head.appendChild(style);
    return () => {
      if (oldViewport === null) meta.removeAttribute("content");
      else meta.setAttribute("content", oldViewport);
      style.remove();
    };
  }, []);
  return null;
}

function applyStaffAppearance(row: StaffAppearanceRow | null): () => void {
  if (!row || typeof document === "undefined") return () => {};
  const foreground = normalizeHexColor(row.foreground);
  const background = normalizeHexColor(row.background);
  const card = normalizeHexColor(row.card);
  const accent = normalizeHexColor(row.accent);
  const onAccent = readableTextOn(accent);
  const variables: Record<string, string> = {
    "--wc-bg": background,
    "--wc-explore-backdrop": `color-mix(in srgb, ${background} 42%, #000)`,
    "--wc-text": foreground,
    "--wc-surface": card,
    "--wc-muted": `color-mix(in oklab, ${foreground} 68%, ${background})`,
    "--wc-border": `color-mix(in oklab, ${foreground} 20%, ${background})`,
    "--wc-accent": accent,
    "--background": background,
    "--foreground": foreground,
    "--card": card,
    "--card-foreground": foreground,
    "--popover": card,
    "--popover-foreground": foreground,
    "--secondary": card,
    "--secondary-foreground": foreground,
    "--muted": card,
    "--muted-foreground": `color-mix(in oklab, ${foreground} 68%, transparent)`,
    "--primary": accent,
    "--primary-foreground": onAccent,
    "--accent": accent,
    "--accent-foreground": onAccent,
    "--verified": accent,
    "--ring": accent,
    "--border": `color-mix(in oklab, ${foreground} 20%, transparent)`,
    "--input": `color-mix(in oklab, ${foreground} 24%, transparent)`,
  };
  const root = document.documentElement;
  const previous = Object.entries(variables).map(
    ([key]) => [key, root.style.getPropertyValue(key)] as const,
  );
  const oldColorScheme = root.style.colorScheme;
  const wasDark = root.classList.contains("dark");
  const isDark = luminance(background) <= 0.35;
  for (const [key, value] of Object.entries(variables)) root.style.setProperty(key, value);
  root.style.colorScheme = isDark ? "dark" : "light";
  root.classList.toggle("dark", isDark);
  return () => {
    for (const [key, value] of previous) {
      if (value) root.style.setProperty(key, value);
      else root.style.removeProperty(key);
    }
    root.style.colorScheme = oldColorScheme;
    root.classList.toggle("dark", wasDark);
  };
}

export function StaffAppearance({
  supabase,
  currentUserId,
}: {
  supabase: SupabaseLike;
  currentUserId: string | null;
}) {
  useEffect(() => {
    let active = true;
    let restore: () => void = () => {};
    let revision = 0;
    async function load() {
      const version = ++revision;
      try {
        if (!currentUserId) return;
        const { data, error } = await supabase
          .from("wc5_staff_appearance")
          .select("user_id, scheme_id, background, foreground, card, accent")
          .eq("user_id", currentUserId)
          .maybeSingle();
        if (!active || version !== revision) return;
        restore();
        restore = () => {};
        if (error || !data || appearanceIssue(data)) return;
        restore = applyStaffAppearance(data as StaffAppearanceRow);
      } catch {
        /* Keep the original appearance when the private read is unavailable. */
      }
    }
    void load();
    const listener = (event: Event) => {
      const row = (event as CustomEvent<StaffAppearanceRow>).detail;
      if (!row || row.user_id !== currentUserId || appearanceIssue(row)) return;
      revision++;
      restore();
      restore = applyStaffAppearance(row);
    };
    window.addEventListener(APPEARANCE_EVENT, listener);
    return () => {
      active = false;
      restore();
      window.removeEventListener(APPEARANCE_EVENT, listener);
    };
  }, [supabase, currentUserId]);
  return null;
}

const panelStyle: React.CSSProperties = {
  minWidth: 0,
  maxWidth: "100%",
  display: "grid",
  gap: 16,
  width: "min(100%, 720px)",
  padding: 16,
  border: "1px solid var(--border)",
  background: "var(--card)",
  color: "var(--card-foreground)",
  boxSizing: "border-box",
  fontSize: 13,
};
const controlStyle: React.CSSProperties = {
  minWidth: 0,
  maxWidth: "100%",
  width: "100%",
  boxSizing: "border-box",
  padding: "9px 10px",
  border: "1px solid var(--border)",
  background: "var(--background)",
  color: "var(--foreground)",
};
const actionStyle: React.CSSProperties = {
  padding: "10px 14px",
  border: "1px solid var(--primary)",
  background: "var(--primary)",
  color: "var(--primary-foreground)",
  fontWeight: 700,
  cursor: "pointer",
};
const badgeChoices = ["✓", "*", "+", "#", "@", "^", "~", "<3"];

function ColorField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label style={{ display: "grid", gap: 6, fontSize: 12 }}>
      <span>{label}</span>
      <span style={{ display: "grid", gridTemplateColumns: "44px minmax(0,1fr)", gap: 8 }}>
        <input
          aria-label={`${label} picker`}
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
          style={{
            width: 44,
            height: 38,
            padding: 0,
            border: "1px solid var(--border)",
            background: "transparent",
          }}
        />
        <input
          aria-label={label}
          value={value}
          maxLength={7}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
          style={controlStyle}
        />
      </span>
    </label>
  );
}

export function StaffDashboardPanel({
  supabase,
  currentUserId,
  Button = (props: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button {...props} />,
}: {
  supabase: SupabaseLike;
  currentUserId: string | null;
  Button?: React.ComponentType<React.ButtonHTMLAttributes<HTMLButtonElement>>;
}) {
  const initial = STAFF_SCHEMES[0];
  if (!initial) throw new Error("Staff schemes are not configured.");
  const [role, setRole] = useState<StaffRole | null>(null);
  const [checked, setChecked] = useState(false);
  const [eligible, setEligible] = useState(false);
  const [schemeId, setSchemeId] = useState(initial.id);
  const [background, setBackground] = useState(initial.background);
  const [foreground, setForeground] = useState(initial.foreground);
  const [card, setCard] = useState(initial.card);
  const [accent, setAccent] = useState(initial.accent);
  const [badge, setBadge] = useState("✓");
  const [badgeColor, setBadgeColor] = useState("#38BDF8");
  const [nameColor, setNameColor] = useState("#38BDF8");
  const [busy, setBusy] = useState<"appearance" | "identity" | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [appearanceFeedback, setAppearanceFeedback] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setRole(null);
      setChecked(false);
      setError("");
      setMessage("");
      if (!currentUserId) {
        if (active) setChecked(true);
        return;
      }
      const [roleResult, accessResult] = await Promise.all([
        supabase.rpc("wc63_my_staff_role"),
        supabase.rpc("wc61_theme_access"),
      ]);
      if (accessResult.error) {
        setError("Could not check access to Colors. Reload this page and try again.");
        setChecked(true);
        return;
      }
      setEligible(accessResult.data === true);
      const nextRole = roleResult.data as StaffRole | null;
      if (!active) return;
      if (!roleResult.error && ["owner", "admin", "moderator"].includes(nextRole ?? ""))
        setRole(nextRole);
      if (accessResult.data !== true) {
        setChecked(true);
        return;
      }
      const [styleResult, appearanceResult] = await Promise.all([
        supabase
          .from("wc5_staff_styles")
          .select("user_id, badge_symbol, badge_color, name_color")
          .eq("user_id", currentUserId)
          .maybeSingle(),
        supabase
          .from("wc5_staff_appearance")
          .select("user_id, scheme_id, background, foreground, card, accent")
          .eq("user_id", currentUserId)
          .maybeSingle(),
      ]);
      if (!active) return;
      const style = styleResult.data;
      if (style) {
        setBadge(style.badge_symbol);
        setBadgeColor(style.badge_color);
        setNameColor(style.name_color);
      }
      const appearance = appearanceResult.data;
      if (appearance) {
        setSchemeId(appearance.scheme_id);
        setBackground(appearance.background);
        setForeground(appearance.foreground);
        setCard(appearance.card);
        setAccent(appearance.accent);
      }
      setChecked(true);
    }
    void load();
    return () => {
      active = false;
    };
  }, [supabase, currentUserId]);

  if (!currentUserId || !checked) return null;
  if (!eligible) return <p role="alert">{error || "Your account does not have access to Colors."}</p>;
  function chooseScheme(scheme: StaffScheme) {
    setSchemeId(scheme.id);
    setBackground(scheme.background);
    setForeground(scheme.foreground);
    setCard(scheme.card);
    setAccent(scheme.accent);
    setAppearanceFeedback(null);
  }
  function customColor(setter: (value: string) => void, value: string) {
    setSchemeId("custom");
    setter(value);
    setAppearanceFeedback(null);
  }
  async function saveAppearance(event: React.FormEvent) {
    event.preventDefault();
    const row = { user_id: currentUserId, scheme_id: schemeId, background, foreground, card, accent };
    const issue = appearanceIssue(row);
    if (issue) {
      setAppearanceFeedback({ text: issue, error: true });
      return;
    }
    const saved = {
      ...row,
      background: normalizeHexColor(background),
      foreground: normalizeHexColor(foreground),
      card: normalizeHexColor(card),
      accent: normalizeHexColor(accent),
    };
    setBusy("appearance");
    setAppearanceFeedback(null);
    try {
      const result = await supabase.from("wc5_staff_appearance").upsert(saved);
      if (result.error) throw result.error;
      window.dispatchEvent(new CustomEvent(APPEARANCE_EVENT, { detail: saved }));
      setAppearanceFeedback({ text: "Color scheme saved and applied." });
    } catch (cause) {
      const message = cause && typeof cause === "object" && "message" in cause && typeof cause.message === "string"
        ? cause.message : "Please try again.";
      setAppearanceFeedback({ text: `Could not save your color scheme. ${message}`, error: true });
    } finally {
      setBusy(null);
    }
  }
  async function saveIdentity(event: React.FormEvent) {
    event.preventDefault();
    setBusy("identity");
    setError("");
    setMessage("");
    try {
      const result = await supabase.from("wc5_staff_styles").upsert({
        user_id: currentUserId,
        badge_symbol: normalizeBadgeSymbol(badge),
        badge_color: normalizeHexColor(badgeColor),
        name_color: normalizeHexColor(nameColor),
      });
      if (result.error) throw result.error;
      window.dispatchEvent(new CustomEvent(IDENTITY_EVENT));
      setMessage("Your staff badge and colored name are saved.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Your staff identity could not be saved.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-label="Staff appearance and verification dashboard" style={panelStyle}>
      <div>
        <h2 style={{ margin: 0, fontSize: 18 }}>MY APPEARANCE</h2>
        <p style={{ margin: "6px 0 0", opacity: 0.75 }}>
          Signed in as {role ?? "verified member"}. Your saved colors also show on your public profile.
        </p>
      </div>
      <form onSubmit={saveAppearance} style={{ display: "grid", gap: 12 }}>
        <strong>MY COLOR SCHEME</strong>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
            gap: 8,
          }}
        >
          {STAFF_SCHEMES.map((scheme) => (
            <label
              key={scheme.id}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 7,
                padding: 8,
                border: "1px solid var(--border)",
              }}
            >
              <input
                type="radio"
                name="wc5-scheme"
                checked={schemeId === scheme.id}
                onChange={() => chooseScheme(scheme)}
              />
              <span
                aria-hidden
                style={{
                  width: 16,
                  height: 16,
                  borderRadius: "50%",
                  background: scheme.accent,
                  border: "1px solid var(--border)",
                }}
              />
              <span>{scheme.label}</span>
            </label>
          ))}
        </div>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
            gap: 10,
          }}
        >
          <ColorField
            label="Background color"
            value={background}
            onChange={(value) => customColor(setBackground, value)}
          />
          <ColorField
            label="Text color"
            value={foreground}
            onChange={(value) => customColor(setForeground, value)}
          />
          <ColorField
            label="Card color"
            value={card}
            onChange={(value) => customColor(setCard, value)}
          />
          <ColorField
            label="Accent color"
            value={accent}
            onChange={(value) => customColor(setAccent, value)}
          />
        </div>
        <div aria-label="Color scheme preview" style={{ padding: 10, border: "1px solid var(--border)", background, color: foreground }}>
          <div style={{ padding: 10, background }}>
            Preview
            <div style={{ marginTop: 6, padding: 8, background: card }}>
              Card text <span style={{ color: accent }}>· Accent</span>
            </div>
          </div>
        </div>
        {appearanceFeedback && (
          <p role={appearanceFeedback.error ? "alert" : "status"} style={{ margin: 0 }}>
            {appearanceFeedback.text}
          </p>
        )}
        <Button type="submit" disabled={busy !== null} style={actionStyle}>
          {busy === "appearance" ? "Saving…" : "Save my color scheme"}
        </Button>
      </form>
      {role && (
        <form onSubmit={saveIdentity} style={{ display: "grid", gap: 12 }}>
          <strong>MY PUBLIC STAFF IDENTITY</strong>
          <label style={{ display: "grid", gap: 6 }}>
            Custom verification symbol
            <input
              aria-label="Custom verification symbol"
              value={badge}
              maxLength={8}
              onChange={(event) => setBadge(event.target.value)}
              style={controlStyle}
            />
          </label>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {badgeChoices.map((symbol) => (
              <Button
                key={symbol}
                type="button"
                aria-label={`Use ${symbol} badge`}
                onClick={() => setBadge(symbol)}
                style={{ ...controlStyle, width: 40, padding: 8 }}
              >
                {symbol}
              </Button>
            ))}
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
              gap: 10,
            }}
          >
            <ColorField
              label="Verification symbol color"
              value={badgeColor}
              onChange={setBadgeColor}
            />
            <ColorField label="Staff name color" value={nameColor} onChange={setNameColor} />
          </div>
          <div
            aria-label="Staff identity preview"
            style={{
              padding: 14,
              border: "1px solid var(--border)",
              background: "var(--background)",
              color: "var(--foreground)",
            }}
          >
            Preview: <strong style={{ color: nameColor }}>@{role}</strong>{" "}
            <span role="img" aria-label="Badge preview" style={{ color: badgeColor }}>
              {badge || "✓"}
            </span>
          </div>
          <Button type="submit" disabled={busy !== null} style={actionStyle}>
            {busy === "identity" ? "Saving…" : "Save badge and name color"}
          </Button>
        </form>
      )}
      <BadgeUploadPanel client={supabase} currentUserId={currentUserId} Button={Button} />
      {message && (
        <p role="status" style={{ margin: 0 }}>
          {message}
        </p>
      )}
      {error && (
        <p role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}
    </section>
  );
}

export const StaffDashboard = StaffDashboardPanel;
export const StaffName = StaffIdentity;
