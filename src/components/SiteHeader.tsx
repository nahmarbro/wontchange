import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useBag } from "@/lib/bag";
import { useUser } from "@/lib/session";
import { isStaffQuery, profileByIdQuery } from "@/lib/profiles";
import { supabase } from "@/integrations/supabase/client";
import { useActivityBadges } from "@/components/wontchange-v61-activity";
import { Button } from "@/components/ui/button";
import { ProfileAvatar } from "@/components/ProfileBits";

const navClass =
  "text-[11px] tracking-[0.2em] text-muted-foreground transition-colors hover:text-foreground";
const active = { className: "text-foreground" };

export function SiteHeader() {
  const { count } = useBag();
  const { user } = useUser();
  const badges = useActivityBadges(supabase, user?.id ?? null);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const profile = useQuery({ ...profileByIdQuery(user?.id ?? ""), enabled: !!user });
  const admin = useQuery({ ...isStaffQuery(user?.id ?? ""), enabled: !!user });

  const signOut = async () => {
    await qc.cancelQueries();
    qc.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };

  return (
    <header className="border-b border-border">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-5 py-3 sm:px-12">
        <Link to="/" className="min-w-0 font-display text-base font-extrabold sm:text-3xl">
          WONTCHANGE
        </Link>
        <div className="flex shrink-0 items-center gap-2">
          <input
            aria-label="Search"
            placeholder="SEARCH"
            className="hidden h-9 w-44 rounded-full border border-border bg-card px-4 text-xs placeholder:text-muted-foreground focus:outline-hidden sm:block"
          />
          <span className="rounded-full border border-border bg-card px-4 py-2 text-xs">
            BAG {count}
          </span>

          {user && profile.data && (
            <Link to="/settings" aria-label="Your profile">
              <ProfileAvatar
                src={profile.data.avatar_url}
                name={profile.data.display_name || profile.data.username}
                className="size-9"
              />
            </Link>
          )}
        </div>
      </div>
      <nav className="flex flex-wrap justify-center gap-x-8 gap-y-2 border-t border-border px-4 py-3">
        <Link to="/" className={navClass} activeProps={active} activeOptions={{ exact: true }}>
          FEED
        </Link>
        <Link to="/shop" className={navClass} activeProps={active}>
          SHOP
        </Link>
        <Link to="/people" className={navClass} activeProps={active}>
          PEOPLE
        </Link>
        <Link to="/music" className={navClass} activeProps={active}>
          MUSIC
        </Link>
        {user && (
          <>
            <Link to="/messages" className={navClass} activeProps={active}>
              MESSAGES{" "}
              {badges.messages > 0 && (
                <span aria-label={`${badges.messages} unread messages`}>({badges.messages})</span>
              )}
            </Link>
            <Link to="/notifications" className={navClass} activeProps={active}>
              NOTIFICATIONS{" "}
              {badges.notifications > 0 && (
                <span aria-label={`${badges.notifications} unread notifications`}>
                  ({badges.notifications})
                </span>
              )}
            </Link>
            {(admin.data || profile.data?.verified) && (
              <Link to="/appearance" className={navClass} activeProps={active}>
                COLORS
              </Link>
            )}
          </>
        )}
        <Link to="/safety" className={navClass} activeProps={active}>
          SAFETY
        </Link>
        {admin.data && (
          <Link to="/admin" className={navClass} activeProps={active}>
            MODERATE
          </Link>
        )}
        {user ? (
          <Button variant="ghost" onClick={signOut} className={navClass}>
            SIGN OUT
          </Button>
        ) : (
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
    <footer className="mt-20 border-t border-border py-8 text-center text-[11px] tracking-[0.2em] text-muted-foreground">
      WONTCHANGE — A SAFE, KIND PLACE FOR FRIENDS
    </footer>
  );
}
