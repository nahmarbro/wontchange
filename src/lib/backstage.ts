export type ClaimKind = "post" | "flag" | "report" | "song" | "server";
export type Board = {
  rank: number; claims: { kind: ClaimKind; id: string; user_id: string; username: string }[]; /** Who each open report is about. */ reports: Record<string, string>;
  servers: { id: string; name: string; about: string; at: string; by: string | null }[];
  log: { id: string; by: string | null; action: string; about: string | null; detail: string; at: string }[];
  week: { id: string; username: string; name: string; avatar_url: string | null; n: number }[];
  crown: { id: string; username: string; n: number } | null; /** Today's spotlight post. */ spotlight: string | null;
};
export type Queue = {
  pending: { id: string; caption: string; created_at: string; author: { id: string; username: string } }[];
  flags: { id: string; user_id: string | null; severity: string; reason: string; excerpt: string; created_at: string; person: { username: string; suspended: boolean } | null }[];
  reports: { id: string; post_id: string | null; profile_id: string | null; reason: string; created_at: string }[];
  /** Profile pictures and backgrounds the checker couldn't look at. */ pictures?: { id: string; user_id: string; slot: "avatar" | "background"; username: string | null; url: string; created_at: string }[];
  songs: { id: string; username: string; title: string; url: string | null }[];
};
export type Item = { kind: ClaimKind; id: string; title: string; words: string; who: string | null; at: string | null; urgent: boolean; /** Staff claim it as a flag, but answer it like a picture. */ picture?: string };

/** Everything waiting on staff in one list: the serious ones first, then whoever has waited longest. */
export function waiting(q: Queue | undefined, board: Pick<Board, "reports" | "servers"> | undefined): Item[] {
  const items: Item[] = [
    ...(q?.pending ?? []).map((p): Item => ({ kind: "post", id: p.id, title: "Held post", words: p.caption, who: p.author.username, at: p.created_at, urgent: false })),
    ...(q?.flags ?? []).map((f): Item => ({ kind: "flag", id: f.id, title: "Safety flag", words: [f.reason, f.excerpt && `"${f.excerpt}"`].filter(Boolean).join(" "), who: f.person?.username ?? null, at: f.created_at, urgent: f.severity === "critical" })),
    ...(q?.pictures ?? []).map((p): Item => ({ kind: "flag", id: p.id, title: p.slot === "avatar" ? "New profile picture" : "New background", words: "", who: p.username, at: p.created_at, urgent: false, picture: p.url })),
    ...(q?.reports ?? []).map((r): Item => ({ kind: "report", id: r.id, title: r.post_id ? "Reported post" : "Report", words: r.reason, who: board?.reports[r.id] ?? null, at: r.created_at, urgent: false })),
    ...(q?.songs ?? []).map((s): Item => ({ kind: "song", id: s.id, title: "Profile song", words: s.title, who: s.username, at: null, urgent: false })),
    ...(board?.servers ?? []).map((s): Item => ({ kind: "server", id: s.id, title: `Server: ${s.name}`, words: s.about, who: s.by, at: s.at, urgent: false })),
  ];
  return items.sort((a, b) => Number(b.urgent) - Number(a.urgent) || (a.at ?? "9").localeCompare(b.at ?? "9"));
}

const SAID: Record<string, string> = {
  approve_post: "approved a post by", remove_post: "removed a post by", resolve_flag: "handled a flag about", resolve_report: "handled a report about", suspend: "paused", unsuspend: "unpaused",
  verify: "verified", unverify: "unverified", verify_no: "turned down verification for", approve_song: "approved a song by", reject_song: "turned down a song by", ban_account: "banned", unban_account: "unbanned",
  delete_post: "deleted a post", blur_post: "blurred a post by", unblur_post: "took the blur off a post by", request_account_delete: "deleted an account", role_admin: "made a co-owner:", role_moderator: "made a mod:", role_none: "took a role away from",
  server_open: "opened a server for", server_no: "said no to a server from", server_close: "closed a server run by", server_kick: "kicked from a server:", server_ban: "banned from a server:", server_unban: "unbanned from a server:", server_mute: "muted in a server:", server_remove: "removed a server message by",
  tag_give: "gave a tag to", tag_take: "took a tag from",
  end_live: "ended a live by", spotlight: "put in the spotlight:",
};
export const said = (action: string) => SAID[action] ?? action.replaceAll("_", " ");
