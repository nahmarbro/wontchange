import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { APPEARANCE_EVENT } from "@/components/wontchange-v5-staff";
import { THEMES, type Theme } from "@/lib/themes";
import { saveTheme } from "@/lib/themes.functions";

type Now = Omit<Theme, "name"> & { /** The accent from "Edit status & theme". */ buttons: string | null };
const same = (a: Omit<Theme, "name">, b: Omit<Theme, "name">) => (["bg", "fg", "accent", "card"] as const).every((k) => a[k].toLowerCase() === b[k].toLowerCase());

/** One tap changes your whole profile. `scheme` is their saved My colors scheme, which changes the app's colors for them too. */
export function ThemePicker({ now, scheme }: { now: Now; scheme: string | null }) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const save = useMutation({
    mutationFn: (v: { to: Now; from: Now | null }) => saveTheme({ data: { bg: v.to.bg, fg: v.to.fg, accent: v.to.accent, card: v.to.card, buttons: v.to.buttons } }),
    onSuccess: (_r, { to, from }) => {
      if (scheme) window.dispatchEvent(new CustomEvent(APPEARANCE_EVENT, { detail: { scheme_id: "custom", background: to.bg, foreground: to.fg, card: to.card, accent: to.accent } }));
      for (const key of ["profile", "profile-id", "profile-extras", "profile-style"]) void qc.invalidateQueries({ queryKey: [key] });
      if (from) toast.success("That's your new look.", { action: { label: "Undo", onClick: () => save.mutate({ to: from, from: null }) } });
      else toast.success("Back to how it was.");
    },
    onError: (e) => { toast.error(e instanceof Error ? e.message : "Couldn't change your theme. Try again."); },
  });
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="mt-2 rounded-full border border-border px-3 py-1 text-xs font-medium">Themes</button>;
  return (
    <section aria-label="Themes" className="mt-3 w-full">
      <div className="flex items-center justify-between"><h2 className="text-sm font-bold">Pick a theme</h2><button type="button" onClick={() => setOpen(false)} className="min-h-9 text-xs underline">Done</button></div>
      {scheme && <p className="mt-1 text-xs text-muted-foreground">This changes My colors too, so the rest of the app changes with it for you.</p>}
      <div className="mt-2 grid grid-cols-3 gap-2">
        {THEMES.map((t) => (
          <button key={t.name} type="button" aria-pressed={same(t, now)} disabled={save.isPending} onClick={() => { if (!same(t, now) || now.buttons) save.mutate({ to: { ...t, buttons: null }, from: now }); }}
            className="overflow-hidden rounded-2xl border-2 border-transparent text-left transition-transform active:scale-95 aria-pressed:border-foreground disabled:opacity-60" style={{ background: t.bg, color: t.fg }}>
            <span className="block p-3">
              <span aria-hidden className="flex items-center gap-1.5"><span className="size-6 rounded-full" style={{ background: t.accent }} /><span className="h-1.5 w-8 rounded-full" style={{ background: t.fg }} /></span>
              <span aria-hidden className="mt-2 grid grid-cols-2 gap-1"><span className="h-7 rounded-md" style={{ background: t.card }} /><span className="h-7 rounded-md" style={{ background: t.card }} /></span>
              <span className="mt-2 block truncate text-xs font-bold">{t.name}</span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
