import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { ANNOUNCEMENT_MAX_CHARS, getModQueue, getRoles, modAction, publishAppAnnouncement, setRole } from "@/lib/posts.functions";
import { isAdminQuery, isStaffQuery, membersQuery } from "@/lib/profiles";
import { ProfileAvatar, VerifiedBadge } from "@/components/ProfileBits";
import { Button } from "@/components/ui/button";
import { SoundReview } from "@/components/CustomSounds";
import { LiveStaff } from "@/components/Live";
import { StaffDashboardPanel } from "@/components/wontchange-v5-staff";
import { supabase } from "@/integrations/supabase/client";
import { Caption, MusicBar, PostMedia } from "@/components/PostCard";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Safety center — WONTCHANGE" },
      { name: "description", content: "Review WONTCHANGE safety reports and flagged content." },
      { property: "og:title", content: "Safety center — WONTCHANGE" },
      {
        property: "og:description",
        content: "Review WONTCHANGE safety reports and flagged content.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: Admin,
});

const btn = "rounded-full border border-border px-3 py-1.5 text-[11px] font-bold tracking-wider";
const btnPrimary =
  "rounded-full bg-primary px-3 py-1.5 text-[11px] font-bold tracking-wider text-primary-foreground";
type Action =
  | "approve_post"
  | "remove_post"
  | "resolve_flag"
  | "resolve_report"
  | "suspend"
  | "unsuspend"
  | "verify"
  | "unverify"
  | "approve_song"
  | "reject_song";
const TABS = ["REVIEW", "FLAGS", "REPORTS", "SONGS", "MEMBERS", "LIVES", "COLORS", "ANNOUNCEMENTS"] as const;

function Admin() {
  const { userId } = Route.useRouteContext();
  const qc = useQueryClient();
  const staff = useQuery(isStaffQuery(userId));
  const load = useServerFn(getModQueue);
  const act = useServerFn(modAction);
  const queue = useQuery({
    queryKey: ["mod-queue"],
    queryFn: () => load(),
    enabled: staff.data === true,
  });
  const members = useQuery({ ...membersQuery(), enabled: staff.data === true });
  const owner = useQuery(isAdminQuery(userId));
  const announcementAccess = useQuery({
    queryKey: ["announcement-owner", userId],
    enabled: owner.data === true,
    queryFn: async () => {
      const client = supabase as unknown as import("@supabase/supabase-js").SupabaseClient;
      const { data, error } = await client.rpc("wc_is_owner", { _uid: userId });
      if (error) throw error;
      return data === true;
    },
  });

  const loadRoles = useServerFn(getRoles);
  const changeRole = useServerFn(setRole);
  const roles = useQuery({
    queryKey: ["roles"],
    queryFn: () => loadRoles(),
    enabled: staff.data === true,
  });
  const roleRun = useMutation({
    mutationFn: (d: { userId: string; role: "admin" | "moderator" | "none" }) =>
      changeRole({ data: d }),
    onSuccess: () => qc.invalidateQueries(),
  });
  const roleOf = (id: string) =>
    roles.data?.find((r) => r.user_id === id && r.role === "admin")
      ? "admin"
      : roles.data?.find((r) => r.user_id === id)
        ? "moderator"
        : "none";
  const [tab, setTab] = useState<(typeof TABS)[number]>("REVIEW");
  const [search, setSearch] = useState("");
  const run = useMutation({
    mutationFn: (d: { action: Action; id: string }) => act({ data: d }),
    onSuccess: () => qc.invalidateQueries(),
  });

  if (staff.isPending) return <main className="p-10 text-sm text-muted-foreground">Loading…</main>;
  if (!staff.data)
    return (
      <main className="mx-auto max-w-6xl px-5 py-20 sm:px-12">
        <h1 className="font-display text-4xl font-extrabold">MODERATORS ONLY.</h1>
        <Link to="/" className="mt-4 inline-block text-xs underline">
          BACK TO THE FEED
        </Link>
      </main>
    );

  const q = queue.data;
  const counts = {
    REVIEW: q?.pending.length ?? 0,
    FLAGS: q?.flags.length ?? 0,
    REPORTS: q?.reports.length ?? 0,
    SONGS: q?.songs.length ?? 0,
    MEMBERS: 0,
    COLORS: 0,
    ANNOUNCEMENTS: 0,
  };
  const list = (members.data ?? []).filter(
    (m) =>
      m.username.includes(search.toLowerCase()) ||
      m.display_name.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <main className="mx-auto max-w-4xl px-5 py-10 sm:px-12">
      <h1 className="font-display text-5xl font-extrabold tracking-tight">SAFETY CENTER.</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        Review held posts, safety flags and reports. Anything involving harm to a child must also be
        reported to the NCMEC CyberTipline (report.cybertip.org).
      </p>
      <div className="mt-6 flex flex-wrap gap-2">
        {TABS.filter((t) => t !== "ANNOUNCEMENTS" || announcementAccess.data === true).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={tab === t ? btnPrimary : btn}>
            {t}
            {counts[t] ? ` · ${counts[t]}` : ""}
          </button>
        ))}
      </div>

      {tab === "ANNOUNCEMENTS" && announcementAccess.data === true && <AnnouncementForm />}

      {tab === "LIVES" && <><LiveStaff userId={userId} /><SoundReview /></>}

      {tab === "COLORS" && (
        <div className="mt-6">
          <StaffDashboardPanel Button={Button} supabase={supabase} currentUserId={userId} />
        </div>
      )}

      {tab === "REVIEW" && (
        <div className="mt-6 grid gap-4 sm:grid-cols-2">
          {q?.pending.length === 0 && (
            <p className="text-sm text-muted-foreground">Nothing waiting. 🎉</p>
          )}
          {q?.pending.map((p) => (
            <article key={p.id} className="border border-border bg-card">
              <PostMedia post={p} />
              <div className="space-y-2 p-4">
                <p className="text-xs font-bold">
                  @{p.author.username} · {p.kind}
                </p>
                {p.caption && <Caption text={p.caption} />}
                <MusicBar url={p.music_url} title={p.music_title} />
                <div className="flex gap-2 pt-2">
                  <button
                    className={btnPrimary}
                    onClick={() => run.mutate({ action: "approve_post", id: p.id })}
                  >
                    APPROVE
                  </button>
                  <button
                    className={btn}
                    onClick={() => run.mutate({ action: "remove_post", id: p.id })}
                  >
                    REMOVE
                  </button>
                  <button
                    className={btn}
                    onClick={() => run.mutate({ action: "suspend", id: p.author.id })}
                  >
                    PAUSE ACCOUNT
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {tab === "FLAGS" && (
        <ul className="mt-6 divide-y divide-border border border-border">
          {q?.flags.length === 0 && (
            <li className="p-4 text-sm text-muted-foreground">No open flags.</li>
          )}
          {q?.flags.map((f) => (
            <li key={f.id} className="space-y-2 p-4">
              <p className="text-xs">
                <span
                  className={f.severity === "critical" ? "font-bold text-destructive" : "font-bold"}
                >
                  {f.severity.toUpperCase()}
                </span>{" "}
                · {f.categories.join(", ") || "other"} · {f.source} · @
                {f.person?.username ?? "unknown"}
                {f.person?.suspended && " · PAUSED"}
              </p>
              <p className="text-sm">{f.reason}</p>
              {f.excerpt && (
                <p className="border-l-2 border-border pl-3 text-xs text-muted-foreground">
                  “{f.excerpt}”
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  className={btn}
                  onClick={() => run.mutate({ action: "resolve_flag", id: f.id })}
                >
                  MARK HANDLED
                </button>
                {f.user_id &&
                  (f.person?.suspended ? (
                    <button
                      className={btn}
                      onClick={() => run.mutate({ action: "unsuspend", id: f.user_id ?? "" })}
                    >
                      UNPAUSE ACCOUNT
                    </button>
                  ) : (
                    <button
                      className={btn}
                      onClick={() => run.mutate({ action: "suspend", id: f.user_id ?? "" })}
                    >
                      PAUSE ACCOUNT
                    </button>
                  ))}
              </div>
            </li>
          ))}
        </ul>
      )}

      {tab === "REPORTS" && (
        <ul className="mt-6 divide-y divide-border border border-border">
          {q?.reports.length === 0 && (
            <li className="p-4 text-sm text-muted-foreground">No open reports.</li>
          )}
          {q?.reports.map((r) => (
            <li key={r.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4">
              <div className="min-w-0">
                <p className="text-sm">{r.reason}</p>
                <p className="text-xs text-muted-foreground">
                  {r.post_id ? "Post" : "Profile"} · {new Date(r.created_at).toLocaleString()}
                </p>
              </div>
              <div className="flex shrink-0 gap-2">
                {r.post_id && (
                  <button
                    className={btn}
                    onClick={() => run.mutate({ action: "remove_post", id: r.post_id ?? "" })}
                  >
                    REMOVE POST
                  </button>
                )}
                {r.profile_id && (
                  <button
                    className={btn}
                    onClick={() => run.mutate({ action: "suspend", id: r.profile_id ?? "" })}
                  >
                    PAUSE
                  </button>
                )}
                <button
                  className={btnPrimary}
                  onClick={() => run.mutate({ action: "resolve_report", id: r.id })}
                >
                  DONE
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {tab === "SONGS" && (
        <ul className="mt-6 divide-y divide-border border border-border">
          {q?.songs.length === 0 && (
            <li className="p-4 text-sm text-muted-foreground">No songs waiting.</li>
          )}
          {q?.songs.map((s) => (
            <li key={s.id} className="space-y-2 p-4">
              <p className="text-xs font-bold">@{s.username}</p>
              <MusicBar url={s.url} title={s.title} />
              <div className="flex gap-2">
                <button
                  className={btnPrimary}
                  onClick={() => run.mutate({ action: "approve_song", id: s.id })}
                >
                  APPROVE
                </button>
                <button
                  className={btn}
                  onClick={() => run.mutate({ action: "reject_song", id: s.id })}
                >
                  REJECT
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {tab === "MEMBERS" && (
        <>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="SEARCH MEMBERS"
            aria-label="Search members"
            className="mt-6 w-full border border-border bg-card px-4 py-3 text-sm focus:outline-hidden"
          />
          <ul className="mt-4 divide-y divide-border border border-border">
            {list.map((m) => (
              <li key={m.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 p-4">
                <Link
                  to="/u/$username"
                  params={{ username: m.username }}
                  className="flex min-w-0 items-center gap-3"
                >
                  <ProfileAvatar src={m.avatar_url} name={m.display_name || m.username} />
                  <div className="min-w-0">
                    <p className="flex items-center gap-1.5 font-bold">
                      <span className="truncate">{m.display_name || m.username}</span>
                      {m.verified && <VerifiedBadge />}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">
                      @{m.username}
                      {m.suspended ? " · PAUSED" : ""}
                      {roleOf(m.id) === "admin"
                        ? " · CO-OWNER"
                        : roleOf(m.id) === "moderator"
                          ? " · MODERATOR"
                          : ""}
                    </p>
                  </div>
                </Link>
                <div className="flex shrink-0 flex-wrap justify-end gap-2">
                  {owner.data && m.id !== userId && (
                    <select
                      aria-label={`Role for @${m.username}`}
                      value={roleOf(m.id)}
                      onChange={(e) =>
                        roleRun.mutate({
                          userId: m.id,
                          role: e.target.value as "admin" | "moderator" | "none",
                        })
                      }
                      className="rounded-full border border-border bg-card px-2 py-1.5 text-[11px] font-bold"
                    >
                      <option value="none">MEMBER</option>
                      <option value="moderator">MODERATOR</option>
                      <option value="admin">CO-OWNER</option>
                    </select>
                  )}
                  <button
                    className={m.verified ? btn : btnPrimary}
                    onClick={() =>
                      run.mutate({ action: m.verified ? "unverify" : "verify", id: m.id })
                    }
                  >
                    {m.verified ? "UNVERIFY" : "VERIFY"}
                  </button>
                  <button
                    className={btn}
                    onClick={() =>
                      run.mutate({ action: m.suspended ? "unsuspend" : "suspend", id: m.id })
                    }
                  >
                    {m.suspended ? "UNPAUSE" : "PAUSE"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </main>
  );
}

function AnnouncementForm() {
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const publishAnnouncement = useServerFn(publishAppAnnouncement);
  const qc = useQueryClient();
  const publish = useMutation({
    mutationFn: (text: string) => publishAnnouncement({ data: { text } }),
    onSuccess: async (result) => {
      setMessage(result.message);
      if (!result.ok) return;
      setText("");
      await Promise.all([
        qc.invalidateQueries({ queryKey: ["app-announcement"] }),
        qc.invalidateQueries({ queryKey: ["feed"] }),
      ]);
    },
    onError: () => setMessage("Could not submit the announcement. Try again."),
  });

  return (
    <form className="mt-6 space-y-3 border border-border bg-card p-4" onSubmit={(event) => {
      event.preventDefault();
      if (!text.trim() || publish.isPending) return;
      setMessage("");
      publish.mutate(text.trim());
    }}>
      <h2 className="font-display text-lg font-bold">New app announcement</h2>
      <label className="block text-sm" htmlFor="app-announcement">What changed?</label>
      <textarea
        id="app-announcement"
        className="w-full border border-border bg-background p-3 text-sm"
        value={text}
        onChange={(event) => setText(event.target.value)}
        rows={14}
        maxLength={ANNOUNCEMENT_MAX_CHARS}
        disabled={publish.isPending}
      />
      <p className="text-xs text-muted-foreground">{text.length.toLocaleString("en-US")} / {ANNOUNCEMENT_MAX_CHARS.toLocaleString("en-US")} characters</p>
      <p className="text-sm text-muted-foreground">Your announcement appears across the app for three hours. A reminder stays in Notifications.</p>
      <Button type="submit" disabled={!text.trim() || publish.isPending}>
        {publish.isPending ? "Submitting…" : "Publish announcement"}
      </Button>
      {message && <p role="status" className="text-sm">{message}</p>}
    </form>
  );
}
