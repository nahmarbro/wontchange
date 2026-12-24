/**
 * WONTCHANGE Add-On Kit (Zero Lovable dependencies)
 * Drop directly into your GitHub repo (e.g. src/components/wontchange-addons-kit.tsx).
 * Does not modify your existing UI, CSS, or tables.
 */
import React, { useEffect, useState } from "react";

export interface MinimalSupabaseClient {
  from: (table: string) => any;
  auth?: { signOut: () => Promise<any> };
}

/* -------------------------------------------------------------------------- */
/* 1. LIGHTER AI MODERATION WRAPPER (NON-DESTRUCTIVE)                          */
/* Wraps your existing AI moderation scores without replacing your provider.  */
/* Keeps strict blocks on severe harm, relaxes false positives on fashion,    */
/* archival/streetwear imagery, props, and mild edgy slang.                   */
/* -------------------------------------------------------------------------- */
export interface ModerationScores {
  harassment?: number;
  hate?: number;
  violence?: number;
  weapons?: number;
  self_harm?: number;
  sexual_minors?: number;
  illegal_threats?: number;
}

export interface ModerationDecision {
  allowed: boolean;
  action: "allow" | "soft_warn" | "block";
  reason?: string;
}

export function evaluateWithLighterModeration(
  scores: ModerationScores,
  overrides?: {
    weaponsThreshold?: number;
    violenceThreshold?: number;
    harassmentThreshold?: number;
    hateThreshold?: number;
  }
): ModerationDecision {
  // Always hard-block severe safety violations
  if ((scores.sexual_minors ?? 0) >= 0.2) {
    return { allowed: false, action: "block", reason: "Severe safety policy violation." };
  }
  if ((scores.self_harm ?? 0) >= 0.5) {
    return { allowed: false, action: "block", reason: "Self-harm content is not permitted." };
  }
  if ((scores.illegal_threats ?? 0) >= 0.7) {
    return { allowed: false, action: "block", reason: "Direct threats are not permitted." };
  }
  // Lighter thresholds for edgy fashion, music/streetwear aesthetics, props, and mild slang
  const weaponsLimit = overrides?.weaponsThreshold ?? 0.92;
  const violenceLimit = overrides?.violenceThreshold ?? 0.9;
  const harassmentLimit = overrides?.harassmentThreshold ?? 0.88;
  const hateLimit = overrides?.hateThreshold ?? 0.85;
  if (
    (scores.weapons ?? 0) >= weaponsLimit ||
    (scores.violence ?? 0) >= violenceLimit ||
    (scores.harassment ?? 0) >= harassmentLimit ||
    (scores.hate ?? 0) >= hateLimit
  ) {
    return { allowed: false, action: "block", reason: "Content exceeded community limits." };
  }
  if ((scores.weapons ?? 0) >= 0.75 || (scores.harassment ?? 0) >= 0.72) {
    return { allowed: true, action: "soft_warn" };
  }
  return { allowed: true, action: "allow" };
}

/* -------------------------------------------------------------------------- */
/* 2. PROFILE PROFESSIONS / WORK / BUSINESSES / INTERESTS (BELOW NAME)         */
/* -------------------------------------------------------------------------- */
export interface ProfileDetails {
  profession: string;
  business: string;
  interests: string[];
}

export function ProfileRoleTags({
  supabase,
  userId,
  isOwnProfile,
}: {
  supabase: MinimalSupabaseClient;
  userId: string;
  isOwnProfile: boolean;
}) {
  const [details, setDetails] = useState<ProfileDetails>({
    profession: "",
    business: "",
    interests: [],
  });
  const [editing, setEditing] = useState(false);
  const [interestsInput, setInterestsInput] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    supabase
      .from("profile_details")
      .select("profession, business, interests")
      .eq("user_id", userId)
      .maybeSingle()
      .then(({ data }: any) => {
        if (data) {
          setDetails({
            profession: data.profession ?? "",
            business: data.business ?? "",
            interests: data.interests ?? [],
          });
          setInterestsInput((data.interests ?? []).join(", "));
        }
      });
  }, [supabase, userId]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    const parsedInterests = interestsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);
    const payload = {
      user_id: userId,
      profession: details.profession.trim().slice(0, 60),
      business: details.business.trim().slice(0, 60),
      interests: parsedInterests,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabase.from("profile_details").upsert(payload);
    if (!error) {
      setDetails({
        profession: payload.profession,
        business: payload.business,
        interests: payload.interests,
      });
      setEditing(false);
    }
    setSaving(false);
  }

  if (editing && isOwnProfile) {
    return (
      <form onSubmit={save} style={{ display: "grid", gap: 8, marginTop: 8, maxWidth: 360 }}>
        <input
          value={details.profession}
          onChange={(e) => setDetails({ ...details, profession: e.target.value })}
          placeholder="Profession / Role (e.g. Stylist, Photographer)"
          style={{ background: "#0a0a0a", border: "1px solid #2a2a2a", color: "#fff", padding: "7px 10px", fontSize: 12 }}
        />
        <input
          value={details.business}
          onChange={(e) => setDetails({ ...details, business: e.target.value })}
          placeholder="Work / Business (e.g. @brandname)"
          style={{ background: "#0a0a0a", border: "1px solid #2a2a2a", color: "#fff", padding: "7px 10px", fontSize: 12 }}
        />
        <input
          value={interestsInput}
          onChange={(e) => setInterestsInput(e.target.value)}
          placeholder="Interests (comma-separated, e.g. archive, denim, music)"
          style={{ background: "#0a0a0a", border: "1px solid #2a2a2a", color: "#fff", padding: "7px 10px", fontSize: 12 }}
        />
        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="submit"
            disabled={saving}
            style={{ background: "#fff", color: "#080808", border: "none", padding: "6px 12px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
          >
            {saving ? "SAVING..." : "SAVE"}
          </button>
          <button
            type="button"
            onClick={() => setEditing(false)}
            style={{ background: "none", color: "#999", border: "1px solid #333", padding: "6px 12px", fontSize: 11, cursor: "pointer" }}
          >
            CANCEL
          </button>
        </div>
      </form>
    );
  }

  const hasContent = details.profession || details.business || details.interests.length > 0;

  return (
    <div style={{ marginTop: 6, fontSize: 12, color: "var(--foreground)" }}>
      {(details.profession || details.business) && (
        <p style={{ margin: "0 0 4px", color: "var(--foreground)", fontWeight: 500 }}>
          {[details.profession, details.business].filter(Boolean).join(" · ")}
        </p>
      )}
      {details.interests.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 4 }}>
          {details.interests.map((tag) => (
            <span
              key={tag}
              style={{ border: "1px solid var(--border)", borderRadius: 9999, padding: "3px 10px", fontSize: 12, color: "var(--foreground)" }}
            >
              {tag}
            </span>
          ))}
        </div>
      )}
      {isOwnProfile && (
        <button
          type="button"
          onClick={() => setEditing(true)}
          style={{ background: "none", border: "none", padding: 0, marginTop: 6, color: "var(--muted-foreground)", fontSize: 12, textDecoration: "underline", cursor: "pointer" }}
        >
          {hasContent ? "Edit work & interests" : "+ Add profession, business, or interests"}
        </button>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. DIRECT MESSAGING BETWEEN ACCOUNTS                                        */
/* -------------------------------------------------------------------------- */
interface DirectMessageRow {
  id: string;
  sender_id: string;
  recipient_id: string;
  body: string;
  created_at: string;
}

export function DirectMessagesPanel({
  supabase,
  currentUserId,
  peerUserId,
  peerHandle,
}: {
  supabase: MinimalSupabaseClient;
  currentUserId: string | null;
  peerUserId: string;
  peerHandle: string;
}) {
  const [messages, setMessages] = useState<DirectMessageRow[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!currentUserId || currentUserId === peerUserId) return;
    supabase
      .from("direct_messages")
      .select("id, sender_id, recipient_id, body, created_at")
      .or(
        `and(sender_id.eq.${currentUserId},recipient_id.eq.${peerUserId}),and(sender_id.eq.${peerUserId},recipient_id.eq.${currentUserId})`
      )
      .order("created_at", { ascending: true })
      .then(({ data }: any) => {
        if (data) setMessages(data);
      });
  }, [supabase, currentUserId, peerUserId]);

  if (!currentUserId || currentUserId === peerUserId) return null;

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (trimmed.length > 1000) return setError("Keep messages under 1000 characters.");
    const { data, error: sendError } = await supabase
      .from("direct_messages")
      .insert({ sender_id: currentUserId, recipient_id: peerUserId, body: trimmed })
      .select()
      .single();
    if (sendError) return setError(sendError.message);
    if (data) setMessages((prev) => [...prev, data]);
    setDraft("");
    setError("");
  }

  return (
    <div style={{ border: "1px solid #222", background: "#0d0d0d", padding: 14, maxWidth: 440 }}>
      <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: "0.14em", textTransform: "uppercase", color: "#fff", marginBottom: 10 }}>
        MESSAGE @{peerHandle}
      </div>
      <div style={{ maxHeight: 240, overflowY: "auto", display: "flex", flexDirection: "column", gap: 8, marginBottom: 10 }}>
        {messages.length === 0 ? (
          <p style={{ fontSize: 12, color: "#777", margin: 0 }}>No messages yet. Say hello.</p>
        ) : (
          messages.map((m) => {
            const mine = m.sender_id === currentUserId;
            return (
              <div
                key={m.id}
                style={{
                  alignSelf: mine ? "flex-end" : "flex-start",
                  background: mine ? "#fff" : "#1c1c1c",
                  color: mine ? "#080808" : "#f0f0f0",
                  padding: "7px 10px",
                  fontSize: 12,
                  maxWidth: "80%",
                }}
              >
                {m.body}
              </div>
            );
          })
        )}
      </div>
      <form onSubmit={sendMessage} style={{ display: "flex", gap: 8 }}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={`Message @${peerHandle}...`}
          style={{ flex: 1, background: "#080808", border: "1px solid #2a2a2a", color: "#fff", padding: "8px 10px", fontSize: 12 }}
        />
        <button
          type="submit"
          style={{ background: "#fff", color: "#080808", border: "none", padding: "8px 14px", fontSize: 11, fontWeight: 700, letterSpacing: "0.1em", cursor: "pointer" }}
        >
          SEND
        </button>
      </form>
      {error && <p style={{ color: "#f87171", fontSize: 11, marginTop: 6 }}>{error}</p>}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. SETTINGS, ACCOUNT DELETION & CONTACT US (wewontchange@yahoo.com)         */
/* -------------------------------------------------------------------------- */
export function AccountSettingsPanel({
  supabase,
  currentUserId,
  onAccountDeleted,
}: {
  supabase: MinimalSupabaseClient;
  currentUserId: string | null;
  onAccountDeleted?: () => void;
}) {
  const [allowDms, setAllowDms] = useState<"everyone" | "following" | "nobody">("everyone");
  const [privatePins, setPrivatePins] = useState(false);
  const [emailNotifs, setEmailNotifs] = useState(true);
  const [status, setStatus] = useState("");
  const [confirmDelete, setConfirmDelete] = useState("");
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!currentUserId) return;
    supabase
      .from("user_settings")
      .select("allow_dms_from, private_pin_board, email_notifications")
      .eq("user_id", currentUserId)
      .maybeSingle()
      .then(({ data }: any) => {
        if (data) {
          setAllowDms(data.allow_dms_from ?? "everyone");
          setPrivatePins(Boolean(data.private_pin_board));
          setEmailNotifs(Boolean(data.email_notifications));
        }
      });
  }, [supabase, currentUserId]);

  if (!currentUserId) return null;

  async function saveSettings(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from("user_settings").upsert({
      user_id: currentUserId,
      allow_dms_from: allowDms,
      private_pin_board: privatePins,
      email_notifications: emailNotifs,
      updated_at: new Date().toISOString(),
    });
    setStatus(error ? error.message : "Settings saved.");
  }

  async function requestDeletion() {
    if (confirmDelete.trim().toUpperCase() !== "DELETE") {
      setStatus('Type "DELETE" to confirm account deletion.');
      return;
    }
    setDeleting(true);
    const { error } = await supabase
      .from("account_deletion_requests")
      .insert({ user_id: currentUserId, reason: "User requested account deletion from settings" });
    if (error) {
      setStatus(error.message);
      setDeleting(false);
      return;
    }
    await supabase.auth?.signOut();
    setStatus("Deletion requested and signed out.");
    setDeleting(false);
    onAccountDeleted?.();
  }

  return (
    <div style={{ border: "1px solid #222", background: "#0d0d0d", padding: 18, maxWidth: 460, color: "#fff" }}>
      <h2 style={{ fontSize: 13, letterSpacing: "0.16em", textTransform: "uppercase", margin: "0 0 14px" }}>
        ACCOUNT SETTINGS
      </h2>
      <form onSubmit={saveSettings} style={{ display: "grid", gap: 12 }}>
        <label style={{ fontSize: 12, display: "grid", gap: 4 }}>
          <span style={{ color: "#aaa" }}>Who can message you</span>
          <select
            value={allowDms}
            onChange={(e) => setAllowDms(e.target.value as any)}
            style={{ background: "#080808", border: "1px solid #2a2a2a", color: "#fff", padding: "7px 10px", fontSize: 12 }}
          >
            <option value="everyone">Everyone</option>
            <option value="following">People I follow</option>
            <option value="nobody">Nobody</option>
          </select>
        </label>
        <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 8 }}>
          <input type="checkbox" checked={privatePins} onChange={(e) => setPrivatePins(e.target.checked)} />
          <span>Make my Pin Board private</span>
        </label>
        <label style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 8 }}>
          <input type="checkbox" checked={emailNotifs} onChange={(e) => setEmailNotifs(e.target.checked)} />
          <span>Email notifications</span>
        </label>
        <button
          type="submit"
          style={{ background: "#fff", color: "#080808", border: "none", padding: "8px 14px", fontSize: 11, fontWeight: 700, letterSpacing: "0.12em", cursor: "pointer", width: "fit-content" }}
        >
          SAVE SETTINGS
        </button>
      </form>
      <div style={{ borderTop: "1px solid #222", marginTop: 18, paddingTop: 14 }}>
        <div style={{ fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", color: "#aaa", marginBottom: 6 }}>
          CONTACT &amp; SUPPORT
        </div>
        <p style={{ fontSize: 12, color: "#cfcfcf", margin: "0 0 8px" }}>
          Questions, appeals, or support:{" "}
          <a href="mailto:wewontchange@yahoo.com?subject=WONTCHANGE%20Support" style={{ color: "#fff", textDecoration: "underline" }}>
            wewontchange@yahoo.com
          </a>
        </p>
      </div>
      <div style={{ borderTop: "1px solid #222", marginTop: 16, paddingTop: 14 }}>
        <div style={{ fontSize: 11, letterSpacing: "0.14em", textTransform: "uppercase", color: "#f87171", marginBottom: 6 }}>
          DELETE ACCOUNT
        </div>
        <p style={{ fontSize: 12, color: "#999", margin: "0 0 8px" }}>
          Type <strong>DELETE</strong> below to request permanent account deletion.
        </p>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            value={confirmDelete}
            onChange={(e) => setConfirmDelete(e.target.value)}
            placeholder="Type DELETE"
            style={{ flex: 1, background: "#080808", border: "1px solid #3a1a1a", color: "#fff", padding: "7px 10px", fontSize: 12 }}
          />
          <button
            type="button"
            disabled={deleting}
            onClick={requestDeletion}
            style={{ background: "#dc2626", color: "#fff", border: "none", padding: "7px 12px", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
          >
            {deleting ? "PROCESSING..." : "DELETE ACCOUNT"}
          </button>
        </div>
      </div>
      {status && <p style={{ fontSize: 12, color: "#ddd", marginTop: 12 }}>{status}</p>}
    </div>
  );
}
