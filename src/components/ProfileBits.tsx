import { useEffect, useState } from "react";
import { detectAvatarCutout } from "@/lib/avatar-transparency";
import { BasicBadge } from "./BasicBadge";
import { CustomVerificationBadge } from "./wontchange-v63-badges";
import { frameClass, lookColor, ownerOfPicture, useLookPick, type LookPick } from "@/lib/looks";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";

/** Profiles save a picture as "their-id/file". Lists that come straight from the database still have that, so it becomes a real link here. */
const pictureLink = (src: string | null) => (src && /^[0-9a-f]{8}-[0-9a-f-]{27}\//.test(src) ? supabase.storage.from("avatars").getPublicUrl(src).data.publicUrl : src);

export function VerifiedBadge({ className, userId, initialUrl }: { className?: string; userId?: string; initialUrl?: string }) {
  const fallback = <BasicBadge className={className} />;
  return userId ? <span className={cn("inline-flex size-4 shrink-0", className)}><CustomVerificationBadge userId={userId} fallback={fallback} initialUrl={initialUrl} /></span> : fallback;
}

export function ProfileAvatar({
  src: picture,
  name,
  className,
  blendWithBackdrop = false,
  look,
}: {
  /** Shows this look in place of the saved one, for trying it on. */
  look?: Pick<LookPick, "frame" | "color">;
  src: string | null;
  name: string;
  className?: string;
  blendWithBackdrop?: boolean;
}) {
  const src = pictureLink(picture);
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
  const saved = useLookPick(look ? null : ownerOfPicture(src)), worn = look ?? saved;
  // Keep the legacy prop accepted; transparency determines shape consistently.
  void blendWithBackdrop;
  return (
    <div style={lookColor(worn)} className={cn(
      "flex size-10 shrink-0 items-center justify-center",
      showCutout ? "bg-transparent" : "overflow-hidden rounded-full border border-border bg-card",
      className,
      showCutout ? "rounded-none border-0 bg-transparent" : "rounded-full overflow-hidden",
      !showCutout && frameClass(worn),
    )}>
      {src && failedSrc !== src ? (
        <img onError={() => setFailedSrc(src)} src={src} alt={`${name}'s profile picture`} className={cn("size-full", showCutout ? "object-contain" : "object-cover")} />
      ) : (
        <span className="font-display text-sm font-bold uppercase text-muted-foreground">{name.slice(0, 1)}</span>
      )}
    </div>
  );
}
