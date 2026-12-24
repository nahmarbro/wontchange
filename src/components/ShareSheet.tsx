import { useEffect, useState } from "react";
import { toast } from "sonner";
import { circleQuery, inviteLink } from "@/lib/circle";
import { useUser } from "@/lib/session";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

type Target = { label: string; url: string };

export function ShareSheet({
  open,
  onOpenChange,
  username,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  username?: string | null;
}) {
  const [targets, setTargets] = useState<Target[]>([]);
  const [canShare, setCanShare] = useState(false);
  const { user } = useUser();
  const code = useQuery({ ...circleQuery(user?.id ?? ""), enabled: !!user && open }).data?.code;

  // Read the address in the browser so the server render never touches window.
  useEffect(() => {
    if (!open) return;
    const { origin, href } = window.location;
    const list: Target[] = [code ? { label: "Your invite link", url: inviteLink(origin, code) } : { label: "WONTCHANGE", url: origin }];
    if (username) list.push({ label: "My profile", url: `${origin}/u/${username}` });
    if (href !== origin && href !== `${origin}/` && !list.some((t) => t.url === href)) {
      list.push({ label: "This page", url: href });
    }
    setTargets(list);
    setCanShare(typeof navigator.share === "function");
  }, [open, username, code]);

  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy. Press and hold the link to copy it.");
    }
  }

  async function share(url: string) {
    try {
      await navigator.share({ title: "WONTCHANGE", url });
    } catch {
      /* the share sheet was closed */
    }
  }

  const main = targets[0]?.url ?? "";
  const text = encodeURIComponent(`WONTCHANGE ${main}`);
  const quick = [
    { label: "WhatsApp", href: `https://wa.me/?text=${text}` },
    { label: "Text", href: `sms:?&body=${text}` },
    { label: "X", href: `https://twitter.com/intent/tweet?text=${text}` },
    { label: "Email", href: `mailto:?subject=WONTCHANGE&body=${encodeURIComponent(main)}` },
  ];

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-[22rem] max-w-full overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Share</SheetTitle>
          <SheetDescription>Send a link so people can find you on WONTCHANGE.</SheetDescription>
        </SheetHeader>
        <div className="mt-6 grid gap-5">
          {targets.map((t) => (
            <div key={t.url} className="grid gap-2">
              <p className="text-xs tracking-[0.14em] text-muted-foreground">{t.label}</p>
              <p className="break-all rounded-md border border-border bg-card px-3 py-2 text-xs">
                {t.url}
              </p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => void copy(t.url)}>
                  Copy link
                </Button>
                {canShare && (
                  <Button type="button" variant="outline" size="sm" onClick={() => void share(t.url)}>
                    Share
                  </Button>
                )}
              </div>
            </div>
          ))}
          {main && (
            <div className="grid gap-2">
              <p className="text-xs tracking-[0.14em] text-muted-foreground">Send with</p>
              <div className="grid grid-cols-2 gap-2">
                {quick.map((q) => (
                  <a
                    key={q.label}
                    href={q.href}
                    target={q.href.startsWith("http") ? "_blank" : undefined}
                    rel="noopener noreferrer"
                    className="rounded-md border border-border px-3 py-2 text-center text-xs transition-colors hover:bg-muted"
                  >
                    {q.label}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
