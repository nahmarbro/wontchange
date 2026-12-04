// Admin/owner dashboard panel: choose your own verification symbol and name color.
import { useEffect, useState } from "react";
import { supabase } from "./config";
import { useStaff, StaffName } from "./staff";

const SYMBOLS = ["✦", "✔", "★", "♛", "⚡", "☠", "♥", "◆", "⛧", "∞", "☾", "✚"];

export function BadgeEditor({ myName }: { myName: string }) {
  const { map, reload } = useStaff();
  const [uid, setUid] = useState("");
  const [symbol, setSymbol] = useState("✦");
  const [badgeColor, setBadgeColor] = useState("#3b9eff");
  const [nameColor, setNameColor] = useState("#ff7a1a");
  const [msg, setMsg] = useState("");

  useEffect(() => { supabase.auth.getUser().then(({ data }) => setUid(data.user?.id ?? "")); }, []);
  useEffect(() => {
    const s = map[uid];
    if (s) { setSymbol(s.badge_symbol); setBadgeColor(s.badge_color); setNameColor(s.name_color); }
  }, [uid, map]);

  const save = async () => {
    const { error } = await supabase.from("wc_staff_style").upsert({
      user_id: uid, badge_symbol: symbol, badge_color: badgeColor, name_color: nameColor, updated_at: new Date().toISOString(),
    });
    setMsg(error ? "Only admins and owners can set a custom badge." : "Saved.");
    if (!error) await reload();
  };

  return (
    <div className="wc-panel">
      <strong>MY STAFF BADGE</strong>
      <div className="wc-row">
        {SYMBOLS.map((s) => (
          <button key={s} className="wc-btn" aria-pressed={symbol === s} onClick={() => setSymbol(s)}>{s}</button>
        ))}
        <input className="wc-input" style={{ maxWidth: 90 }} maxLength={4} value={symbol}
          onChange={(e) => setSymbol(e.target.value)} aria-label="Custom symbol" />
      </div>
      <div className="wc-row">
        <label className="wc-row" style={{ gap: 4 }}><input type="color" value={badgeColor} onChange={(e) => setBadgeColor(e.target.value)} /><span className="wc-muted">badge</span></label>
        <label className="wc-row" style={{ gap: 4 }}><input type="color" value={nameColor} onChange={(e) => setNameColor(e.target.value)} /><span className="wc-muted">name</span></label>
      </div>
      <div className="wc-row">
        <span className="wc-muted">Preview:</span>
        <span className="wc-name" style={{ color: nameColor }}><span>{myName}</span><span className="wc-badge" style={{ color: badgeColor }}>{symbol}</span></span>
      </div>
      <div className="wc-row">
        <button className="wc-btn primary" onClick={save} disabled={!uid}>SAVE BADGE</button>
        {msg && <span className="wc-muted">{msg}</span>}
      </div>
    </div>
  );
}

