import { useState } from "react";
import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type StaffRole = "owner" | "co-owner" | "moderator";
export const STAFF_ROLE_INFO: Record<StaffRole, { label: string; color: string }> = {
  owner: { label: "Owner", color: "#7C3AED" },
  "co-owner": { label: "Co-owner", color: "#2563EB" },
  moderator: { label: "Moderator", color: "#16A34A" },
};
export const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

type StaffEntry = { role: StaffRole; color: string | null };

/** Text colour that stays readable on whatever tag colour was chosen. */
export function readableOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#111111" : "#ffffff";
}

/** Who is staff is public (it is shown on profiles). The database returns only ids, a role label and the tag colour. */
export const staffRolesQuery = () =>
  queryOptions({
    queryKey: ["staff-roles"],
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async () => {
      const r = await supabase.rpc("wc65_staff_roles");
      if (r.error) throw new Error("Could not load staff tags.");
      const rows = (r.data ?? []) as { user_id: string; role: string; color: string | null }[];
      return Object.fromEntries(
        rows.filter((x) => x.role in STAFF_ROLE_INFO).map((x) => [x.user_id, { role: x.role as StaffRole, color: x.color && HEX_COLOR.test(x.color) ? x.color : null } satisfies StaffEntry]),
      ) as Record<string, StaffEntry>;
    },
  });

function useStaffEntry(userId: string) {
  const roles = useQuery(staffRolesQuery());
  return roles.data?.[userId] ?? null;
}

/** A simple tag saying what they are, in the colour they picked (or the role's default colour). */
export function StaffTag({ userId, className = "" }: { userId: string; className?: string }) {
  const entry = useStaffEntry(userId);
  if (!entry) return null;
  const color = entry.color ?? STAFF_ROLE_INFO[entry.role].color;
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-[11px] font-bold tracking-[0.15em] ${className}`}
      style={{ backgroundColor: color, color: readableOn(color) }}
    >
      {STAFF_ROLE_INFO[entry.role].label.toUpperCase()}
    </span>
  );
}

/** Shown only to a staff member on their own profile: pick any colour for their tag, or go back to the default. */
export function StaffTagColorPicker({ userId }: { userId: string }) {
  const entry = useStaffEntry(userId);
  const qc = useQueryClient();
  const [draft, setDraft] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async (color: string | null) => {
      const r = await supabase.rpc("wc65_set_staff_tag_color", { p_color: color });
      if (r.error) throw new Error(r.error.message);
    },
    onSuccess: () => {
      setDraft(null);
      void qc.invalidateQueries({ queryKey: ["staff-roles"] });
    },
  });
  if (!entry) return null;
  const current = draft ?? entry.color ?? STAFF_ROLE_INFO[entry.role].color;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
      <label className="flex items-center gap-2">
        Tag colour
        <input type="color" aria-label="Tag colour" value={current} disabled={save.isPending} onChange={(e) => setDraft(e.target.value)} className="h-7 w-10 cursor-pointer rounded border border-border bg-transparent" />
      </label>
      <button type="button" className="rounded-full border border-border px-3 py-1 font-medium disabled:opacity-50" disabled={save.isPending || draft === null || !HEX_COLOR.test(draft)} onClick={() => draft && save.mutate(draft)}>
        {save.isPending ? "Saving…" : "Save colour"}
      </button>
      {entry.color && (
        <button type="button" className="rounded-full border border-border px-3 py-1 font-medium disabled:opacity-50" disabled={save.isPending} onClick={() => save.mutate(null)}>
          Use default
        </button>
      )}
      {save.error && <span role="alert">{save.error.message}</span>}
    </div>
  );
}
