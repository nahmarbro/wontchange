/** WONTCHANGE v3: React only. No global CSS or app-layout changes.
 * Pass your existing signed-in Supabase client, profile labels and Button.
 * These controls appear ONLY where you explicitly mount them.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { cachedRole } from "../lib/role-cache";
// Uses the official supabase-js v2 API; supplied by YOUR app, not imported here.
export type Client = any;
export type Person = { id: string; label: string };
export type Track = { id: string; title: string; artist: string; storage_path: string };
type Chat = { id: string; kind: string; title: string };
type Message = {
  id: string;
  sender_id: string | null;
  body: string;
  voice_path: string | null;
  created_at: string;
};
export type ButtonComponent = React.ComponentType<React.ButtonHTMLAttributes<HTMLButtonElement>>;
const NativeButton: ButtonComponent = (props) => <button {...props} />;
const fail = (error: any) => {
  if (error) throw new Error(error.message ?? "Please try again");
};
const EMOJI = [
  "\u{1F600}",
  "\u{1F602}",
  "❤️",
  "\u{1F525}",
  "\u{1F44F}",
  "\u{1F62D}",
  "\u{1F60D}",
  "\u{1F44D}",
];

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await task();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Please try again");
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, run };
}
function ErrorLine({ text }: { text: string }) {
  return text ? <p role="alert">{text}</p> : null;
}
export type ModeratePayload = {
  action: "delete_post" | "delete_account";
  targetId: string;
  reason: string;
  confirmation: string;
};
export type ModerateResult = { deleted: boolean; warning?: string; error?: string };
export function ModerationDelete({
  client,
  moderate,
  targetId,
  targetKind,
  onDeleted,
  Button = NativeButton,
}: {
  client: Client;
  moderate: (payload: ModeratePayload) => Promise<ModerateResult>;
  targetId: string;
  targetKind: "post" | "account";
  onDeleted?: () => void;
  Button?: ButtonComponent;
}) {
  const [role, setRole] = useState("");
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [done, setDone] = useState(false);
  const [warning, setWarning] = useState("");
  const { busy, error, run } = useAction();
  useEffect(() => {
    let active = true;
    void cachedRole(client as any, "wc3_role").then((data) => {
      if (active && data !== null) setRole(data);
    });
    return () => {
      active = false;
    };
  }, [client]);
  if (!["owner", "moderator"].includes(role)) return null;
  if (done) return <p role="status">Deleted.{warning ? ` ${warning}` : ""}</p>;
  return (
    <>
      <Button
        type="button"
        title={`Delete ${targetKind}`}
        aria-label={`Delete ${targetKind}`}
        onClick={() => setOpen((v) => !v)}
      >
        ⌫
      </Button>
      {open && (
        <form
          aria-label={`Confirm ${targetKind} deletion`}
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              const result = await moderate({
                action: `delete_${targetKind}`,
                targetId,
                reason,
                confirmation,
              });
              if (!result?.deleted) throw new Error(result?.error ?? "Deletion did not finish");
              setDone(true);
              setWarning(result.warning ?? "");
              onDeleted?.();
            });
          }}
        >
          <p>Delete this {targetKind} permanently?</p>
          <label>
            Reason{" "}
            <textarea
              required
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          <label>
            Type DELETE{" "}
            <input value={confirmation} onChange={(e) => setConfirmation(e.target.value)} />
          </label>
          <Button type="submit" disabled={busy || confirmation !== "DELETE" || !reason.trim()}>
            {busy ? "Deleting…" : "Delete permanently"}
          </Button>
          <Button type="button" disabled={busy} onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <ErrorLine text={error} />
        </form>
      )}
    </>
  );
}

export {
  LibraryAudio,
  MusicSelection,
  OutfitRating,
  MessageSpot,
  MessagesPanel,
} from "./wontchange-v6-social";
