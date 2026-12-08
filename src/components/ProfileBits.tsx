import { useEffect, useState } from "react";
import { detectAvatarCutout } from "@/lib/avatar-transparency";
import { supabase } from "@/integrations/supabase/client";
import { CustomVerificationBadge } from "./wontchange-v63-badges";
import { cn } from "@/lib/utils";

export function VerifiedBadge({ className, userId, initialUrl }: { className?: string; userId?: string; initialUrl?: string }) {
  const fallback = (
    <svg viewBox="0 0 24 24" role="img" aria-label="Verified" className={cn("inline-block size-4 shrink-0 text-verified", className)}>
      <path
        fill="currentColor"
        d="M12 1l2.6 2.1 3.3-.4 1 3.2 3 1.5-.9 3.2 1.7 2.9-2.5 2.2.1 3.4-3.3.6-1.7 2.9-3.2-1.2-3.2 1.2-1.7-2.9-3.3-.6.1-3.4L1.5 13.5l1.7-2.9-.9-3.2 3-1.5 1-3.2 3.3.4z"
      />
      <path fill="none" stroke="var(--background)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" d="M7.5 12.3l3 3 6-6.3" />
    </svg>
  );
  return userId ? <span className={cn("inline-flex size-4 shrink-0", className)}><CustomVerificationBadge client={supabase} userId={userId} fallback={fallback} initialUrl={initialUrl} /></span> : fallback;
}

export function ProfileAvatar({
  src,
  name,
  className,
  blendWithBackdrop = false,
}: {
  src: string | null;
  name: string;
  className?: string;
  blendWithBackdrop?: boolean;
}) {
  const [transparentSrc, setTransparentSrc] = useState<string | null>(null);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (src) void detectAvatarCutout(src).then(transparent => {
      if (active) setTransparentSrc(transparent ? src : null);
    });
    return () => { active = false; };
  }, [src]);
  const showCutout = !!src && transparentSrc === src && failedSrc !== src;
  // Keep the legacy prop accepted; transparency determines shape consistently.
  void blendWithBackdrop;
  return (
    <div className={cn(
      "flex size-10 shrink-0 items-center justify-center",
      showCutout ? "bg-transparent" : "overflow-hidden rounded-full border border-border bg-card",
      className,
      showCutout ? "rounded-none border-0 bg-transparent" : "rounded-full overflow-hidden",
    )}>
      {src && failedSrc !== src ? (
        <img onError={() => setFailedSrc(src)} src={src} alt={`${name}'s profile picture`} className={cn("size-full", showCutout ? "object-contain" : "object-cover")} />
      ) : (
        <span className="font-display text-sm font-bold uppercase text-muted-foreground">{name.slice(0, 1)}</span>
      )}
    </div>
  );
}
