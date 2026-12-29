import { Bell, MessageCircle, Search, Settings, UserRound } from "lucide-react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useBag } from "@/lib/bag";
import { useUser } from "@/lib/session";
import { useLookOf } from "@/lib/owner";
import { isAdminQuery, isStaffQuery, profileByIdQuery } from "@/lib/profiles";
import { supabase } from "@/integrations/supabase/client";
import { useActivityBadges } from "@/components/wontchange-v61-activity";
import { Button } from "@/components/ui/button";
import { ProfileAvatar } from "@/components/ProfileBits";
import { ShareSheet } from "@/components/ShareSheet";

const navClass =
  "relative shrink-0 py-3 text-[11px] font-medium tracking-wide text-muted-foreground transition-colors hover:text-foreground";
const active = { className: "text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-foreground" };

export function SiteHeader() {
  const { count } = useBag();
  const { user } = useUser();
  const badges = useActivityBadges(supabase, user?.id ?? null);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const path = useRouterState({ select: (state) => state.location.pathname });
  const isFeed = path === "/";
  const profile = useQuery({ ...profileByIdQuery(user?.id ?? ""), enabled: !!user });
  const staff = useQuery({ ...isStaffQuery(user?.id ?? ""), enabled: !!user });
  const admin = useQuery({ ...isAdminQuery(user?.id ?? ""), enabled: !!user });
  const owner = useLookOf(user?.id)?.top === true;
  const row = useRef<HTMLElement | null>(null);
  // On a phone the menu is one line you swipe, so keep the page you're on in sight.
  useEffect(() => {
    const nav = row.current, here = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (nav && here) nav.scrollLeft = here.offsetLeft - (nav.clientWidth - here.offsetWidth) / 2;
  }, [path, user?.id, staff.data, admin.data, owner]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const themeAccess = useQuery({ queryKey: ["wc63-theme-access", user?.id], enabled: !!user, queryFn: async () => { const r = await supabase.rpc("wc61_theme_access" as any); if (r.error) throw r.error; return r.data === true; } });
  const canUseColors = themeAccess.data === true;

  const signOut = async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };

  return (
    <header className="relative z-40 shrink-0 border-b border-border bg-background pointer-events-auto">
      <div className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-4 py-3 sm:px-12">
        <Link to="/" className="min-w-0 whitespace-nowrap font-display text-[clamp(9px,3vw,12px)] font-extrabold tracking-normal sm:text-2xl">
          WONTCHANGE
        </Link>
        <div className="flex shrink-0 items-center gap-1 sm:gap-2">
          <Link to="/explore" className="hidden h-9 w-44 items-center gap-2 rounded-full border border-border bg-card px-4 text-xs text-muted-foreground transition-colors hover:text-foreground sm:flex">
            <Search size={14} aria-hidden="true" /> Search
          </Link>
          <Link to="/bag" className="hidden rounded-md border border-border bg-card px-3 py-2 text-xs transition-colors hover:bg-muted sm:block">
            BAG {count}
          </Link>

          {user && (
            <>
              <Link to="/messages" aria-label={`Messages (${badges.messages} unread)`} title="Messages" className="relative inline-flex size-8 items-center justify-center rounded-md border border-border bg-card">
                <MessageCircle size={17} aria-hidden="true" />
                {badges.messages > 0 && <span className="absolute -right-1 -top-1 rounded-full bg-primary px-1 text-[10px] text-primary-foreground">{badges.messages > 99 ? "99+" : badges.messages}</span>}
              </Link>
              <Link
                to="/notifications"
                aria-label={
                  badges.notifications > 0
                    ? `Notifications (${badges.notifications} unread)`
                    : "Notifications"
                }
                title="Notifications"
                className="relative inline-flex size-8 items-center justify-center rounded-md border border-border bg-card transition-colors hover:bg-muted"
              >
                <Bell size={17} aria-hidden="true" />
                {badges.notifications > 0 && (
                  <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-bold leading-4 text-primary-foreground">
                    {badges.notifications > 99 ? "99+" : badges.notifications}
                  </span>
                )}
              </Link>
              <Link
                to="/settings"
                aria-label="Settings"
                title="Settings"
                className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-card transition-colors hover:bg-muted"
              >
                <Settings size={17} aria-hidden="true" />
              </Link>
            </>
          )}

          {isFeed && user && profile.data?.username && (
            <Link
              to="/u/$username"
              params={{ username: profile.data.username }}
              title="Public profile"
              className="inline-flex min-h-8 min-w-8 shrink-0 items-center justify-center gap-1 rounded-md border border-border bg-card text-[9px] sm:px-1.5 leading-none whitespace-nowrap transition-colors hover:bg-muted"
            >
              <UserRound size={15} aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Public profile</span>
            </Link>
          )}

          {user && profile.data && (
            <Link to="/settings" aria-label="Your profile" className="hidden sm:block">
              <ProfileAvatar
                src={profile.data.avatar_url}
                name={profile.data.display_name || profile.data.username}
                className="size-8"
              />
            </Link>
          )}

          <div ref={menuRef} className="relative">
            <Button
              variant="ghost"
              type="button"
              aria-label="Menu"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              onClick={() => setMenuOpen((v) => !v)}
              className="inline-flex size-8 flex-col items-center justify-center gap-1 rounded-full border border-border bg-card transition-colors hover:bg-muted"
            >
              <span className="block h-0.5 w-4 bg-foreground" />
              <span className="block h-0.5 w-4 bg-foreground" />
              <span className="block h-0.5 w-4 bg-foreground" />
            </Button>
            {menuOpen && (
              <div
                role="menu"
                className="absolute right-0 top-11 z-50 min-w-44 rounded-lg border border-border bg-card p-1.5 shadow-md"
              >
                <Link to="/bag" role="menuitem" onClick={() => setMenuOpen(false)} className="block rounded-md px-3 py-2 text-xs text-foreground transition-colors hover:bg-muted sm:hidden">BAG {count}</Link>
                {canUseColors && (
                  <Link
                    to="/appearance"
                    role="menuitem"
                    onClick={() => setMenuOpen(false)}
                    className="block rounded-md px-3 py-2 text-xs tracking-[0.14em] text-foreground transition-colors hover:bg-muted"
                  >
                    Colors
                  </Link>
                )}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setShareOpen(true);
                  }}
                  className="block w-full rounded-md px-3 py-2 text-left text-xs tracking-[0.14em] text-foreground transition-colors hover:bg-muted"
                >
                  Share
                </button>
                <Link
                  to="/safety"
                  role="menuitem"
                  onClick={() => setMenuOpen(false)}
                  className="block rounded-md px-3 py-2 text-xs tracking-[0.14em] text-foreground transition-colors hover:bg-muted"
                >
                  Safety features
                </Link>
                {user && (
                  <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); void signOut(); }} className="block w-full rounded-md px-3 py-2 text-left text-xs tracking-[0.14em] text-foreground transition-colors hover:bg-muted">
                    Sign out
                  </button>
                )}
              </div>
            )}
            <ShareSheet
              open={shareOpen}
              onOpenChange={setShareOpen}
              username={profile.data?.username ?? null}
            />
          </div>
        </div>
      </div>
      <nav ref={row} aria-label="Main" className="wc-menu-row relative flex items-center gap-x-5 overflow-x-auto border-t border-border px-4 sm:flex-wrap sm:justify-center">
        <Link to="/" className={navClass} activeProps={active} activeOptions={{ exact: true }}>
          FEED
        </Link>
        {user && <Link to="/live" className={navClass} activeProps={active}>LIVE</Link>}
        {user && <Link to="/circle" className={navClass} activeProps={active}>CIRCLE</Link>}
        <Link to="/explore" className={navClass} activeProps={active}>EXPLORE</Link>
        <Link to="/fit" className={navClass} activeProps={active}>FIT</Link>
        <Link to="/challenges" className={navClass} activeProps={active}>CHALLENGES</Link>
        <Link to="/minds" className={navClass} activeProps={active}>MINDS</Link>
        <Link to="/together" className={navClass} activeProps={active}>TOGETHER</Link>
        {user && <Link to="/servers" className={navClass} activeProps={active}>SERVERS</Link>}
        <Link to="/boards" className={navClass} activeProps={active}>BOARDS</Link>
        <Link to="/shop" className={navClass} activeProps={active}>
          SHOP
        </Link>
        <Link to="/people" className={navClass} activeProps={active}>
          PEOPLE
        </Link>
        <Link to="/music" className={navClass} activeProps={active}>
          MUSIC
        </Link>
        {admin.data && <Link to="/admin" className={navClass} activeProps={active}>MODERATE</Link>}
        {owner && <Link to="/tags" className={navClass} activeProps={active}>TAGS</Link>}
        {staff.data && <Link to="/backstage" className={navClass} activeProps={active}>BACKSTAGE</Link>}
        {!user && (
          <Link to="/auth" className={navClass} activeProps={active}>
            SIGN IN
          </Link>
        )}
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-border py-8 text-center text-[11px] tracking-normal text-muted-foreground">
      WONTCHANGE — A PLACE FOR FRIENDS, 18+
      <a href="/privacy" className="ml-3 underline">Privacy</a>
      <a href="/safety#private-photos" className="ml-3 underline">Take down a private photo</a>
    </footer>
  );
}
