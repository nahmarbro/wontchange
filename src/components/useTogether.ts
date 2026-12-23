import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { chatBackgroundPath } from "@/lib/chat-backgrounds";
import { GROUP_PICTURE_BUCKET } from "@/lib/group-pictures";
import type { Reads } from "@/lib/together";
import { doTogether, readTogether, saveTogether, type Save } from "@/lib/together.functions";

export const problem = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };

// Picture links last an hour, so they are refreshed before that.
export const useTogether = <K extends keyof Reads>(what: K, userId: string, id?: string) =>
  useQuery({ queryKey: ["together", what, userId, id ?? ""], queryFn: async () => JSON.parse((await readTogether({ data: { what, id } })).json) as Reads[K], staleTime: 30_000, refetchInterval: 40 * 60_000, retry: false });

/** Makes a phone photo small enough to send. It also leaves out where the photo was taken. */
export async function shrink(file: Blob, most = 1280): Promise<Blob> {
  const image = await createImageBitmap(file).catch(() => { throw new Error("That picture can't be opened. Try a different one."); });
  const scale = Math.min(1, most / Math.max(image.width, image.height)), canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail(new Error("That picture can't be opened. Try a different one."))), "image/jpeg", 0.82));
}
export async function upload(userId: string, picture: Blob) {
  const path = chatBackgroundPath(userId, "image/jpeg");
  const sent = await supabase.storage.from(GROUP_PICTURE_BUCKET).upload(path, picture, { contentType: "image/jpeg" });
  if (sent.error) throw new Error("Couldn't upload this picture.");
  return path;
}

type Act = Parameters<typeof doTogether>[0]["data"];
export function useActs(done?: () => void) {
  const qc = useQueryClient();
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["together"] }); done?.(); };
  const save = useMutation({ mutationFn: (v: Save) => saveTogether({ data: v }), onSuccess: refresh, onError: problem });
  const act = useMutation({ mutationFn: (v: Act) => doTogether({ data: v }), onSuccess: (_r, v) => { if (v.act === "report") toast.success("Thanks. Moderators have been told."); refresh(); }, onError: problem });
  return { save, act, refresh, busy: save.isPending || act.isPending };
}
