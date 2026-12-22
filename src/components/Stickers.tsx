import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { CHAT_BACKGROUND_ACCEPT, chatBackgroundPath, checkBackgroundFile } from "@/lib/chat-backgrounds";
import { GROUP_PICTURE_BUCKET } from "@/lib/group-pictures";
import { addSticker, getStickers, removeSticker } from "@/lib/stickers.functions";

type Reaction = { message_id: string; sticker_id: string; user_id: string };
const reactionsKey = (chatId: string) => ["sticker-reactions", chatId];

// Picture links last an hour, so they are refreshed before that.
export const useStickers = (chatId: string) =>
  useQuery({ queryKey: ["stickers", chatId], queryFn: () => getStickers({ data: { chatId } }), retry: false, staleTime: 30 * 60_000, refetchInterval: 50 * 60_000 });

function useReactions(chatId: string, enabled: boolean) {
  return useQuery({
    queryKey: reactionsKey(chatId), enabled, retry: false, staleTime: 15_000, refetchInterval: 30_000,
    queryFn: async () => {
      const r = await supabase.from("wc69_sticker_reactions").select("message_id,sticker_id,user_id").eq("chat_id", chatId).order("created_at", { ascending: false }).limit(1000);
      if (r.error) throw new Error("Couldn't load custom reactions.");
      return (r.data ?? []) as Reaction[];
    },
  });
}

function useReact(chatId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { messageId: string; stickerId: string; on: boolean }) => {
      const r = await supabase.rpc("wc69_sticker_react", { p_message: v.messageId, p_sticker: v.stickerId, p_on: v.on });
      if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : "Couldn't add that reaction.");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: reactionsKey(chatId) }),
  });
}

/** The group's own reactions already on a message, next to the emoji ones. */
export function StickerChips({ chatId, messageId, userId }: { chatId: string; messageId: string; userId: string }) {
  const stickers = useStickers(chatId);
  const reactions = useReactions(chatId, !!stickers.data?.length);
  const react = useReact(chatId);
  const here = (reactions.data ?? []).filter((r) => r.message_id === messageId);
  const shown = (stickers.data ?? []).filter((s) => here.some((r) => r.sticker_id === s.id));
  if (!shown.length) return null;
  return (
    <div className="wc65-reactions">
      {shown.map((s) => {
        const by = here.filter((r) => r.sticker_id === s.id), mine = by.some((r) => r.user_id === userId);
        return (
          <button key={s.id} type="button" className="wc65-chip inline-flex items-center gap-1" aria-pressed={mine} aria-label={`${s.name} ${by.length}`} title={s.name} disabled={react.isPending} onClick={() => react.mutate({ messageId, stickerId: s.id, on: !mine })}>
            <img src={s.url} alt="" className="size-5 rounded object-cover" />{by.length}
          </button>
        );
      })}
    </div>
  );
}

/** Extra choices in the reaction picker. */
export function StickerChoices({ chatId, messageId, onPicked }: { chatId: string; messageId: string; onPicked: () => void }) {
  const stickers = useStickers(chatId);
  const react = useReact(chatId);
  if (!stickers.data?.length) return null;
  return (
    <>
      {stickers.data.map((s) => (
        <button key={s.id} type="button" aria-label={`React ${s.name}`} title={s.name} disabled={react.isPending} onClick={() => react.mutate({ messageId, stickerId: s.id, on: true }, { onSuccess: onPicked })}>
          <img src={s.url} alt="" className="size-7 rounded object-cover" />
        </button>
      ))}
      {react.error && <span role="alert" className="text-xs">{react.error.message}</span>}
    </>
  );
}

/** Make and remove the group's own reactions. Anyone in the group can add one. */
export function StickersPanel({ chatId, userId, pill }: { chatId: string; userId: string; pill: string }) {
  const qc = useQueryClient();
  const stickers = useStickers(chatId);
  const [name, setName] = useState("");
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["stickers", chatId] }); void qc.invalidateQueries({ queryKey: reactionsKey(chatId) }); };
  const add = useMutation({
    mutationFn: async (file: File) => {
      const problem = checkBackgroundFile(file);
      if (problem) throw new Error(problem);
      const photoPath = chatBackgroundPath(userId, file.type);
      const uploaded = await supabase.storage.from(GROUP_PICTURE_BUCKET).upload(photoPath, file, { contentType: file.type });
      if (uploaded.error) throw new Error("Couldn't upload this picture.");
      return addSticker({ data: { chatId, name: name.trim(), photoPath } });
    },
    onSuccess: () => { setName(""); refresh(); },
  });
  const remove = useMutation({ mutationFn: (id: string) => removeSticker({ data: { id } }), onSuccess: refresh });
  const list = stickers.data ?? [];
  const busy = add.isPending || remove.isPending;
  const failure = add.error ?? remove.error ?? stickers.error;
  return (
    <section aria-label="Custom reactions" className="grid gap-3 border-t border-border pt-3">
      <h3 className="text-sm font-semibold">Custom reactions</h3>
      {list.length > 0 && (
        <ul className="grid grid-cols-4 gap-3">
          {list.map((s) => (
            <li key={s.id} className="grid min-w-0 justify-items-center gap-1 text-center">
              <img src={s.url} alt="" className="size-14 rounded-lg object-cover" />
              <span className="w-full truncate">{s.name}</span>
              {s.canRemove && <button type="button" aria-label={`Remove ${s.name}`} className="text-muted-foreground underline" disabled={busy} onClick={() => remove.mutate(s.id)}>Remove</button>}
            </li>
          ))}
        </ul>
      )}
      {list.length < 12 ? (
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="Reaction name" maxLength={20} placeholder="Name it" value={name} disabled={busy} onChange={(e) => setName(e.target.value)} className="min-w-0 flex-1 rounded-full border border-border bg-background px-3 py-1.5 text-base" />
          <label className={`${pill} ${busy || !name.trim() ? "opacity-50" : "cursor-pointer"}`}>
            {add.isPending ? "Checking…" : "Add picture"}
            <input type="file" className="sr-only" aria-label="Choose a reaction picture" accept={CHAT_BACKGROUND_ACCEPT} disabled={busy || !name.trim()} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) add.mutate(file); }} />
          </label>
        </div>
      ) : <p>That's all 12. Remove one to add another.</p>}
      <p className="text-muted-foreground">Name it first, then pick a JPG, PNG or small GIF under 2 MB. Everyone in the group can use it.</p>
      {failure && <p role="alert">{failure.message}</p>}
    </section>
  );
}
