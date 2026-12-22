import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Plus } from "lucide-react";
import { toast } from "sonner";
import { smallButton } from "@/components/ProfileMinds";
import { deleteEra, getEras, getMyEras, saveEra, setEraPublic, wearEra, type Era } from "@/lib/eras.functions";

const erasKey = (userId: string, own: boolean) => ["eras", userId, own];
const showError = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };
export const savedOn = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", year: "numeric" });

function SaveForm({ userId, onSaved, onCancel }: { userId: string; onSaved: () => void; onCancel: () => void }) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [isPublic, setIsPublic] = useState(true);
  const save = useMutation({
    mutationFn: () => saveEra({ data: { name: name.trim(), isPublic } }),
    onSuccess: () => { toast.success("Era saved."); void qc.invalidateQueries({ queryKey: ["eras", userId] }); onSaved(); },
    onError: showError,
  });
  return (
    <form className="grid max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); if (name.trim()) save.mutate(); }}>
      <input aria-label="Era name" autoFocus maxLength={30} placeholder="Name this era" value={name} onChange={(e) => setName(e.target.value)} className="w-full rounded-md border border-border bg-background p-2.5 text-base" />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} className="size-4 accent-primary" />People can look back at it</label>
      <div className="flex gap-2">
        <button type="submit" disabled={save.isPending || !name.trim()} className={`${smallButton} bg-primary text-primary-foreground`}>{save.isPending ? "CHECKING…" : "SAVE THIS LOOK"}</button>
        <button type="button" disabled={save.isPending} onClick={onCancel} className={smallButton}>CANCEL</button>
      </div>
    </form>
  );
}

/** Saved looks. Tapping one shows the whole profile in that look until you go back. */
export function ErasRow({ userId, own, viewing, onView }: { userId: string; own: boolean; viewing: string | null; onView: (era: Era | null) => void }) {
  const eras = useQuery({ queryKey: erasKey(userId, own), queryFn: () => (own ? getMyEras() : getEras({ data: { userId } })), staleTime: 60_000, retry: false });
  const [saving, setSaving] = useState(false);
  // The rest of the profile should never depend on this loading.
  if (!eras.data || (!own && !eras.data.length)) return null;
  return (
    <section aria-label="Eras" className="mt-8">
      <h2 className="font-display text-sm font-bold">Eras</h2>
      <div className="mt-3 flex gap-3 overflow-x-auto pb-2">
        {own && !saving && (
          <button type="button" onClick={() => setSaving(true)} className="grid aspect-[3/4] w-24 shrink-0 place-content-center justify-items-center gap-2 rounded-xl border border-dashed border-border bg-background/50 text-xs font-medium">
            <Plus aria-hidden className="size-4" />Save this look
          </button>
        )}
        {eras.data.map((era) => (
          <button key={era.id} type="button" aria-pressed={viewing === era.id} onClick={() => onView(viewing === era.id ? null : era)} style={{ backgroundColor: era.bg }} className={`relative aspect-[3/4] w-24 shrink-0 overflow-hidden rounded-xl border text-left ${viewing === era.id ? "border-primary ring-2 ring-primary" : "border-border"}`}>
            {/* Moving backgrounds are big files, so they only load once the era is opened. */}
            {era.background_url && !/\.gif(?:[?#]|$)/i.test(era.background_url) && <img src={era.background_url} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />}
            {era.avatar_url && <img src={era.avatar_url} alt="" loading="lazy" className="absolute left-2 top-2 size-8 rounded-full object-cover" />}
            {!era.is_public && <Lock aria-label="Only you can see this" className="absolute right-2 top-2 size-3.5 text-white drop-shadow" />}
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-2 pt-6 text-white">
              <span className="block truncate text-xs font-bold">{era.name}</span>
              <span className="block text-[10px] opacity-80">{savedOn(era.created_at)}</span>
            </span>
          </button>
        ))}
      </div>
      {saving && <div className="mt-2"><SaveForm userId={userId} onSaved={() => setSaving(false)} onCancel={() => setSaving(false)} /></div>}
    </section>
  );
}

/** Stays at the top while an old look is showing. */
export function EraBanner({ era, userId, own, onClose }: { era: Era; userId: string; own: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [step, setStep] = useState<"look" | "switch" | "save" | "delete">("look");
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["eras", userId] }); };
  const wear = useMutation({
    mutationFn: () => wearEra({ data: { id: era.id } }),
    // Colours, picture and song are cached in several places, so start the page fresh.
    onSuccess: () => { window.location.reload(); },
    onError: showError,
  });
  const visibility = useMutation({ mutationFn: () => setEraPublic({ data: { id: era.id, isPublic: !era.is_public } }), onSuccess: () => { toast.success(era.is_public ? "Only you can see it now." : "People can see it now."); refresh(); onClose(); }, onError: showError });
  const remove = useMutation({ mutationFn: () => deleteEra({ data: { id: era.id } }), onSuccess: () => { toast.success("Era deleted."); refresh(); onClose(); }, onError: showError });
  const busy = wear.isPending || visibility.isPending || remove.isPending;
  return (
    <div role="status" className="sticky top-0 z-20 grid gap-2 border-b border-border bg-background/90 px-5 py-3 backdrop-blur-md">
      <div className="flex items-center justify-between gap-3">
        <p className="min-w-0 text-sm"><strong className="break-words">{era.name}</strong> <span className="text-muted-foreground">{savedOn(era.created_at)}</span></p>
        <button type="button" onClick={onClose} className={`${smallButton} shrink-0`}>BACK TO NOW</button>
      </div>
      {own && step === "look" && (
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => setStep("switch")} className={`${smallButton} bg-primary text-primary-foreground`}>WEAR THIS</button>
          <button type="button" disabled={busy} onClick={() => visibility.mutate()} className={smallButton}>{era.is_public ? "HIDE IT" : "LET PEOPLE SEE IT"}</button>
          <button type="button" disabled={busy} onClick={() => setStep("delete")} className={smallButton}>DELETE</button>
        </div>
      )}
      {own && step === "switch" && (
        <div className="grid gap-2 text-sm">
          <p>This replaces your current picture, background, colors and song. Save them first if you want them back.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => wear.mutate()} className={`${smallButton} bg-primary text-primary-foreground`}>{wear.isPending ? "SWITCHING…" : "SWITCH NOW"}</button>
            <button type="button" disabled={busy} onClick={() => setStep("save")} className={smallButton}>SAVE CURRENT FIRST</button>
          </div>
        </div>
      )}
      {own && step === "save" && <SaveForm userId={userId} onSaved={() => setStep("switch")} onCancel={() => setStep("switch")} />}
      {own && step === "delete" && (
        <div className="flex flex-wrap items-center gap-2 text-sm">Delete this era for good?
          <button type="button" disabled={busy} onClick={() => remove.mutate()} className={smallButton}>YES, DELETE</button>
          <button type="button" disabled={busy} onClick={() => setStep("look")} className={smallButton}>KEEP IT</button>
        </div>
      )}
    </div>
  );
}
