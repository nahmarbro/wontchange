// React-only: supplied database client, no Lovable calls, keys or auth changes.
import React, { useEffect, useState } from "react";
import { Surface, check, resolvePeople, type ButtonComponent } from "./wontchange-v6-social";
import type { Client, PersonOption } from "./wontchange-all-in-one";
const NativeButton: ButtonComponent = (props) => <button {...props} />;
type Activity = {
  id: string;
  actor_id: string;
  kind: "follow" | "like" | "comment" | "message" | "group_invite" | "live" | "plan" | "guestbook" | "letter" | "capsule" | "chain" | "invite" | "circle_ask" | "circle_yes" | "joined" | "spotlight" | "server_event";
  chat_id: string | null;
  created_at: string;
  read_at: string | null;
};
const labels = {
  follow: "followed you",
  like: "liked your post",
  comment: "commented on your post",
  message: "messaged you",
  group_invite: "invited you to a group chat",
  live: "went live",
  plan: "had a live planned for now",
  guestbook: "signed your guestbook",
  letter: "sent you a letter, and it arrived",
  capsule: "sealed a time capsule that just opened",
  chain: "added to your photo chain",
  invite: "invited you to a live",
  circle_ask: "wants you in their Circle",
  circle_yes: "is in your Circle now",
  joined: "joined with your invite link",
  spotlight: "picked your post for today's spotlight",
  server_event: "had a server event planned for now",
};
const links: Partial<Record<Activity["kind"], [string, string]>> = {
  live: ["/live", "See who's on"],
  invite: ["/live", "Go to the live"],
  circle_ask: ["/circle", "Answer them"],
  circle_yes: ["/circle", "See your Circle"],
  joined: ["/circle", "See who you brought in"],
  spotlight: ["/", "See it on the feed"],
  server_event: ["/servers", "Go to servers"],
  plan: ["/live", "Go to lives"],
  letter: ["/together?tab=mail", "Open your mail"],
  capsule: ["/together?tab=capsules", "Open it"],
  chain: ["/together?tab=chains", "See the chain"],
};
export function NotificationsPanel({
  client,
  currentUserId,
  Button = NativeButton,
  onOpenChat,
}: {
  client: Client;
  currentUserId: string;
  Button?: ButtonComponent;
  onOpenChat?: (id: string, invite: boolean) => void;
}) {
  const [rows, setRows] = useState<Activity[]>([]),
    [people, setPeople] = useState<PersonOption[]>([]),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [more, setMore] = useState(false),
    [offset, setOffset] = useState(0),
    [loaded, setLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await client
          .from("wc61_notifications")
          .select("id,actor_id,kind,chat_id,created_at,read_at")
          .eq("recipient_id", currentUserId)
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(0, offset + 49);
        check(r.error);
        const list: Activity[] = r.data ?? [];
        const users = await resolvePeople(client, [
          ...new Set(list.map((x) => x.actor_id).filter(Boolean)),
        ]);
        if (alive) {
          setRows(list);
          setPeople(users);
          setMore(list.length === offset + 50);
          setError("");
          setLoaded(true);
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Notifications could not be loaded.");
      }
    };
    void load();
    const focus = () => void load();
    // New ones arrive by themselves. This is only for when that connection drops.
    const timer = setInterval(() => { if (!document.hidden) focus(); }, 45000);
    window.addEventListener("focus", focus);
    const ch = client
      .channel?.(`wc61-activity-${currentUserId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "wc61_notifications",
          filter: `recipient_id=eq.${currentUserId}`,
        },
        focus,
      )
      .subscribe();
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("focus", focus);
      if (ch) void client.removeChannel(ch);
    };
  }, [client, currentUserId, offset]);
  async function read(ids: string[]) {
    if (busy || !ids.length) return;
    setBusy(true);
    try {
      const stamp = new Date().toISOString();
      const r = await client
        .from("wc61_notifications")
        .update({ read_at: stamp })
        .eq("recipient_id", currentUserId)
        .in("id", ids);
      check(r.error);
      setRows((prev) => prev.map((x) => (ids.includes(x.id) ? { ...x, read_at: stamp } : x)));
      window.dispatchEvent(new Event("wc61:activity"));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not mark as read.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <Surface>
      <style>{`.wc61-activity-head{flex-wrap:wrap}.wc61-activity-head h1{font-size:24px}.wc61-activity-time{display:block;margin:6px 0}.wc61-activity-message{display:block;margin-top:8px}`}</style>
      <div className="wc6-row wc61-activity-head">
        <h1 className="wc6-grow">NOTIFICATIONS</h1>
        <Button
          className="wc6-action"
          disabled={busy || !rows.some((x) => !x.read_at)}
          onClick={() => void read(rows.filter((x) => !x.read_at).map((x) => x.id))}
        >
          Mark read
        </Button>
      </div>
      {error && (
        <p role="alert" className="wc6-error">
          {error}
        </p>
      )}
      <div className="wc6-list">
        {rows.map((n) => {
          const person = people.find((x) => x.id === n.actor_id);
          return (
            <div key={n.id} className="wc6-row wc6-track">
              {person?.avatarUrl ? (
                <img
                  src={person.avatarUrl}
                  alt={`${person.label}'s profile picture`}
                  className="wc6-avatar"
                />
              ) : (
                <span className="wc6-avatar" aria-hidden>
                  {(person?.label ?? "?").slice(0, 1).toUpperCase()}
                </span>
              )}
              <div className="wc6-grow">
                <p>
                  {person ? (
                    <a href={`/u/${encodeURIComponent(person.label.replace(/^@/, ""))}`}>
                      <strong>@{person.label.replace(/^@/, "")}</strong>
                    </a>
                  ) : (
                    <strong>Former member</strong>
                  )}{" "}
                  {labels[n.kind]}
                </p>
                <time className="wc6-muted wc61-activity-time" dateTime={n.created_at}>
                  {new Date(n.created_at).toLocaleString()}
                </time>
                {links[n.kind] && <a href={links[n.kind]![0]} className="wc61-activity-message" onClick={() => void read([n.id])}>{links[n.kind]![1]}</a>}
                {n.chat_id && onOpenChat && (
                  <Button
                    className="wc6-action wc61-activity-message"
                    onClick={() => {
                      void read([n.id]);
                      if (n.chat_id) onOpenChat(n.chat_id, n.kind === "group_invite");
                    }}
                  >
                    {n.kind === "group_invite" ? "View invite" : "Open message"}
                  </Button>
                )}
              </div>
              {!n.read_at && (
                <Button
                  className="wc6-icon"
                  aria-label={`Mark ${n.kind} notification as read`}
                  disabled={busy}
                  onClick={() => void read([n.id])}
                >
                  <span className="wc6-dot" />
                </Button>
              )}
            </div>
          );
        })}
      </div>
      {!loaded && !error && <p>Loading…</p>}
      {loaded && !rows.length && <p>No notifications yet.</p>}
      {more && (
        <Button className="wc6-action" onClick={() => setOffset((x) => x + 50)}>
          Older notifications
        </Button>
      )}
    </Surface>
  );
}
export function useActivityBadges(client: Client, currentUserId: string | null) {
  const [counts, setCounts] = useState({ messages: 0, notifications: 0 });
  useEffect(() => {
    let alive = true;
    setCounts({ messages: 0, notifications: 0 });
    if (!currentUserId) return;
    const refresh = async () => {
      try {
        const r = await client.rpc("wc61_badges");
        if (alive && !r.error && r.data?.[0])
          setCounts({
            messages: Number(r.data[0].messages),
            notifications: Number(r.data[0].notifications),
          });
      } catch {
        /* Page-level errors remain visible; header never invents unread counts. */
      }
    };
    const focus = () => void refresh();
    void refresh();
    // New ones arrive by themselves. This is only for when that connection drops.
    const timer = setInterval(() => { if (!document.hidden) focus(); }, 30000);
    window.addEventListener("focus", focus);
    window.addEventListener("wc61:activity", focus);
    const ch = client
      .channel?.(`wc61-badges-${currentUserId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "wc61_notifications",
          filter: `recipient_id=eq.${currentUserId}`,
        },
        focus,
      )
      .subscribe();
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("focus", focus);
      window.removeEventListener("wc61:activity", focus);
      if (ch) void client.removeChannel(ch);
    };
  }, [client, currentUserId]);
  return counts;
}
