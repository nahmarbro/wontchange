import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useState } from "react";
import { AnnouncementCard } from "@/components/AnnouncementCard";
import { Button } from "@/components/ui/button";
import { ANNOUNCEMENT_MAX_CHARS, publishAppAnnouncement } from "@/lib/posts.functions";

/** One message to everybody. The server lets only the owner send it. */
export function AnnouncementForm() {
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [preview, setPreview] = useState(false);
  const closePreview = useCallback(() => setPreview(false), []);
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
      <p className="text-sm text-muted-foreground">Put the title on the first line with an empty line under it. A line in ALL CAPS starts a new colored box. Web addresses can be tapped, and in a short announcement one on its own line becomes a button. Write "Apply now: https://..." to name it. It only gets the Christmas look if it mentions Christmas or the holidays.</p>
      <Button type="button" variant="outline" className="mr-2" disabled={!text.trim()} onClick={() => setPreview(true)}>Preview</Button>
      {preview && <AnnouncementCard id="preview" text={text.trim()} onClose={closePreview} />}
      <Button type="submit" disabled={!text.trim() || publish.isPending}>
        {publish.isPending ? "Submitting…" : "Publish announcement"}
      </Button>
      {message && <p role="status" className="text-sm">{message}</p>}
    </form>
  );
}
