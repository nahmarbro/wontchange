import { queryOptions, useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type StaffRole = "owner" | "co-owner" | "moderator";
export const STAFF_ROLE_INFO: Record<StaffRole, { label: string; color: string }> = {
  owner: { label: "Owner", color: "#7C3AED" },
  "co-owner": { label: "Co-owner", color: "#2563EB" },
  moderator: { label: "Moderator", color: "#16A34A" },
};

/** Who is staff is public (it is shown on profiles). The database returns only ids and a role label. */
export const staffRolesQuery = () =>
  queryOptions({
    queryKey: ["staff-roles"],
    staleTime: 10 * 60_000,
    retry: false,
    queryFn: async () => {
      const r = await supabase.rpc("wc65_staff_roles");
      if (r.error) throw new Error("Could not load staff badges.");
      return Object.fromEntries(((r.data ?? []) as { user_id: string; role: string }[]).filter((x) => x.role in STAFF_ROLE_INFO).map((x) => [x.user_id, x.role as StaffRole]));
    },
  });

export function useStaffRole(userId: string): StaffRole | null {
  const roles = useQuery(staffRolesQuery());
  return roles.data?.[userId] ?? null;
}

/** A tiny shield, like the verification badge: a star for the owner, a diamond for a co-owner, a check for a moderator. */
export function StaffRoleIcon({ role, className = "size-4" }: { role: StaffRole; className?: string }) {
  const { label, color } = STAFF_ROLE_INFO[role];
  return (
    <svg viewBox="0 0 24 24" className={className} role="img" aria-label={label} focusable="false">
      <path d="M12 2 4 5v6c0 5 3.4 9.3 8 11 4.6-1.7 8-6 8-11V5Z" fill={color} stroke="rgba(0,0,0,.3)" strokeWidth="1" strokeLinejoin="round" />
      {role === "owner" && <path d="m12 6.6 1.7 3.5 3.8.5-2.8 2.6.7 3.8-3.4-1.9-3.4 1.9.7-3.8-2.8-2.6 3.8-.5Z" fill="#fff" />}
      {role === "co-owner" && <path d="M12 7 16.5 12 12 17 7.5 12Z" fill="#fff" />}
      {role === "moderator" && <path d="m8 12.2 2.8 2.8 5.2-5.6" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />}
    </svg>
  );
}

/** Icon only, for beside a name on a post or at the top of a profile. */
export function StaffRoleBadge({ userId, className = "size-3.5" }: { userId: string; className?: string }) {
  const role = useStaffRole(userId);
  if (!role) return null;
  return (
    <span title={STAFF_ROLE_INFO[role].label} className="inline-flex">
      <StaffRoleIcon role={role} className={className} />
    </span>
  );
}

/** Icon plus the role in words, for a profile's bio area. */
export function StaffRoleLabel({ userId }: { userId: string }) {
  const role = useStaffRole(userId);
  if (!role) return null;
  const { label, color } = STAFF_ROLE_INFO[role];
  return (
    <p className="mt-2 flex items-center gap-1.5 text-[11px] font-bold tracking-[0.2em]" style={{ color }}>
      <StaffRoleIcon role={role} className="size-4" />
      <span>{label.toUpperCase()}</span>
    </p>
  );
}
