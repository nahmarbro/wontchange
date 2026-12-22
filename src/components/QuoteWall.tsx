import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const quotesKey = (chatId: string) => ["quotes", chatId];
type Quote = { message_id: string; saved_by: string | null; body: string; sender_id: string | null; said_at: string; who: string };

/** Member-only policies decide what comes back: the wall, then the real messages behind it. */
export function useQuotes(chatId: string, enabled = true) {
  return useQuery({
    queryKey: quotesKey(chatId),
    enabled: enabled && !!chatId,
    retry: false,
    staleTime: 30_000,
    queryFn: async (): Promise<Quote[]> => {
      const wall = await supabase.from("wc68_quotes").select("message_id,saved_by").eq("chat_id", chatId).order("created_at", { ascending: false }).limit(200);
      if (wall.error) throw new Error("Couldn't load the quote wall.");
      const saved = (wall.data ?? []) as { message_id: string; saved_by: string | null }[];
      if (!saved.length) return [];
      const found = await supabase.from("wc3_messages").select("id,body,sender_id,created_at").in("id", saved.map((s) => s.message_id));
      if (found.error) throw new Error("Couldn't load the quote wall.");
      const messages = (found.data ?? []) as { id: string; body: string; sender_id: string | null; created_at: string }[];
      const senders = [...new Set(messages.map((m) => m.sender_id).filter((x): x is string => !!x))];
      const people = senders.length ? await supabase.from("profiles").select("id,username").in("id", senders) : { data: [], error: null };
      const names = new Map(((people.data ?? []) as { id: string; username: string }[]).map((x) => [x.id, x.username]));
      return saved.flatMap((s) => {
        const m = messages.find((x) => x.id === s.message_id);
        return m ? [{ ...s, body: m.body, sender_id: m.sender_id, said_at: m.created_at, who: names.get(m.sender_id ?? "") ?? "member" }] : [];
      });
    },
  });
}

export function useQuote(chatId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { messageId: string; on: boolean }) => {
      const r = await supabase.rpc("wc68_quote", { p_message: v.messageId, p_on: v.on });
      if (r.error) throw new Error(r.error.code === "P0001" ? r.error.message : "Couldn't change the quote wall.");
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: quotesKey(chatId) }),
  });
}

/** The small button under a message in a group. */
export function QuoteButton({ chatId, messageId }: { chatId: string; messageId: string }) {
  const quotes = useQuotes(chatId);
  const quote = useQuote(chatId);
  if (!quotes.data) return null;
  const on = quotes.data.some((q) => q.message_id === messageId);
  return (
    <button type="button" className="wc65-act" aria-pressed={on} aria-label={on ? "On the quote wall" : "Add to quote wall"} title={quote.error?.message ?? (on ? "On the quote wall" : "Add to quote wall")} disabled={on || quote.isPending} onClick={() => quote.mutate({ messageId, on: true })}>
      {on ? "❞" : "❝"}
    </button>
  );
}

export function QuotesPanel({ chatId, userId, canManage }: { chatId: string; userId: string; canManage: boolean }) {
  const quotes = useQuotes(chatId);
  const quote = useQuote(chatId);
  return (
    <div id="conversation-quotes" className="grid gap-3">
      {quotes.isPending && <p className="text-xs">Loading the wall…</p>}
      {quotes.error && <p role="alert" className="text-xs">{quotes.error.message}</p>}
      {quotes.data?.length === 0 && <p className="text-xs text-muted-foreground">Nothing on the wall yet. Tap ❝ under a message to put it here.</p>}
      {!!quotes.data?.length && (
        <ul className="grid max-h-80 gap-3 overflow-y-auto">
          {quotes.data.map((q) => (
            <li key={q.message_id} className="rounded-xl border border-border bg-background/70 p-4">
              <blockquote className="line-clamp-6 break-words font-display text-lg font-extrabold leading-snug">“{q.body}”</blockquote>
              <div className="mt-2 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                <span className="min-w-0 truncate">@{q.who}, {new Date(q.said_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</span>
                {(canManage || q.saved_by === userId || q.sender_id === userId) && <button type="button" className="shrink-0 underline" disabled={quote.isPending} onClick={() => quote.mutate({ messageId: q.message_id, on: false })}>Take down</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {quote.error && <p role="alert" className="text-xs">{quote.error.message}</p>}
    </div>
  );
}
