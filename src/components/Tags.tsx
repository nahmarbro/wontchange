import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Swatch, Switch } from "@/components/OwnerControls";
import { ProfileAvatar } from "@/components/ProfileBits";
import { readableOn } from "@/components/StaffRoleBadge";
import { ownerColors } from "@/lib/owner";
import { TAGS_KEY, tagPeopleQuery, tagRpc, tagsQuery, useTags, type MemberTag, type TagPerson } from "@/lib/tags";
import { saveMyTagWords } from "@/lib/tags.functions";

type Draft = Omit<MemberTag, "id" | "username">;
const FRESH: Draft = { tag: "", colors: ["#ff5fa2", "#7c5cff", "#3dc9ff"], name: true, profile: false, entrance: false, glow: false, own_colors: false, own_words: false };
const COLORS = ["Name", "Tag", "Extra"] as const;
const pill = "min-h-11 rounded-full border border-border px-5 text-sm font-bold disabled:opacity-40";
const solid = "min-h-11 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-40";
const problem = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };
const swap = (colors: MemberTag["colors"], at: number, next: string) => colors.map((c, i) => (i === at ? next : c)) as MemberTag["colors"];

const Chip = ({ tag, color }: { tag: string; color: string }) => <span className="shrink-0 rounded px-1.5 py-px text-[10px] font-bold leading-4 tracking-wide" style={{ background: color, color: readableOn(color) }}>{tag}</span>;

const LOOKS = [["name", "Moving colors on their name", ""], ["profile", "Entrance on their profile", "Plays when somebody opens it"], ["entrance", "Entrance in lives", "Plays when they go up on the panel"], ["glow", "Moving glow when they talk", "In lives"]] as const;
const RULES = [["own_colors", "Pick their own colors", ""], ["own_words", "Change what their tag says", "Goes through the safety check, and they can't use staff words like OWNER or MOD"]] as const;

function Editor({ person, now, onDone }: { person: TagPerson; now: MemberTag | undefined; onDone: () => void }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Draft>(now ?? FRESH), [taking, setTaking] = useState(false);
  const change = (next: Partial<Draft>) => setDraft((d) => ({ ...d, ...next }));
  const saved = (words: string) => { toast.success(words); void qc.invalidateQueries({ queryKey: TAGS_KEY }); onDone(); };
  const give = useMutation({ mutationFn: () => tagRpc("wc93_give", { p_user: person.id, p: { ...draft, tag: draft.tag.trim() } }), onSuccess: () => saved(now ? "Saved." : `@${person.username} has a tag now.`), onError: problem });
  const take = useMutation({ mutationFn: () => tagRpc("wc93_take", { p_user: person.id }), onSuccess: () => saved("Tag taken away."), onError: problem });
  const busy = give.isPending || take.isPending;
  return (
    <form className="grid gap-6 pb-6 pt-2" onSubmit={(e) => { e.preventDefault(); if (draft.tag.trim()) give.mutate(); }}>
      <p aria-label="Preview" className="flex min-w-0 items-center gap-2 rounded-2xl border border-border p-4 text-2xl font-bold"><span className={`truncate ${draft.name ? "wc-owner-name" : ""}`} style={ownerColors(draft)}>@{person.username}</span>{draft.tag.trim() && <Chip tag={draft.tag.trim()} color={draft.colors[1]} />}</p>
      <label className="grid gap-2 text-sm font-bold">What it says<input value={draft.tag} maxLength={12} placeholder="Up to 12 letters" onChange={(e) => change({ tag: e.target.value })} className="h-11 w-full max-w-60 rounded-xl border border-border bg-background px-3 text-base font-normal" /></label>
      <fieldset><legend className="text-sm font-bold">Colors</legend><div className="mt-2 flex gap-5">{draft.colors.map((c, i) => <label key={i} className="grid cursor-pointer justify-items-center gap-1 text-xs text-muted-foreground"><span className="relative size-12 rounded-full border-2 border-border focus-within:outline-2" style={{ background: c }}><input type="color" aria-label={`${COLORS[i]} color`} value={c} onChange={(e) => change({ colors: swap(draft.colors, i, e.target.value) })} className="absolute inset-0 size-full cursor-pointer opacity-0" /></span>{COLORS[i]}</label>)}</div><p className="mt-2 text-xs text-muted-foreground">Their name, glow and entrance move through all three.</p></fieldset>
      <fieldset><legend className="text-sm font-bold">What they get</legend>{LOOKS.map(([key, label, note]) => <Switch key={key} label={label} note={note} on={draft[key]} busy={busy} onChange={(on) => change({ [key]: on })} />)}</fieldset>
      <fieldset><legend className="text-sm font-bold">What they can change</legend>{RULES.map(([key, label, note]) => <Switch key={key} label={label} note={note} on={draft[key]} busy={busy} onChange={(on) => change({ [key]: on })} />)}</fieldset>
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy || !draft.tag.trim()} className={solid}>{give.isPending ? "Saving…" : now ? "Save" : "Give tag"}</button>
        {now && (taking ? <button type="button" disabled={busy} onClick={() => take.mutate()} className={pill}>Yes, take it away</button> : <button type="button" disabled={busy} onClick={() => setTaking(true)} className={pill}>Take tag away</button>)}
      </div>
    </form>
  );
}

/** The owner's own tab. The database checks it's really them on every change. */
export function TagsPage() {
  const people = useQuery(tagPeopleQuery()), tags = useQuery(tagsQuery());
  const [open, setOpen] = useState<string | null>(null), [search, setSearch] = useState("");
  if (people.isError || tags.isError) return <p className="mt-8 text-muted-foreground">Tags didn't load. Try again in a bit.</p>;
  if (people.isPending || tags.isPending) return <p className="mt-8 text-muted-foreground">Loading…</p>;
  if (!people.data) return <p className="mt-8 text-muted-foreground">Only the owner can open this.</p>;
  const tagOf = (id: string) => tags.data.find((t) => t.id === id), find = search.trim().toLowerCase().replace(/^@/, "");
  const shown = people.data.filter((p) => p.username.toLowerCase().includes(find) || p.display_name.toLowerCase().includes(find)).sort((a, b) => Number(!!tagOf(b.id)) - Number(!!tagOf(a.id)));
  return (
    <>
      <p className="mt-3 max-w-md text-muted-foreground">Give verified members a tag, pick its colors, and choose what they can do with it.</p>
      <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search verified members" aria-label="Search verified members" className="mt-6 h-12 w-full rounded-full border border-border bg-card px-5 text-base" />
      {!shown.length && <p className="mt-6 text-sm text-muted-foreground">{find ? "No verified members match that." : "Nobody else is verified yet."}</p>}
      <ul className="mt-4 divide-y divide-border">
        {shown.map((p) => { const tag = tagOf(p.id), on = open === p.id; return (
          <li key={p.id}>
            <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : p.id)} className="flex min-h-16 w-full items-center gap-3 py-3 text-left">
              <ProfileAvatar src={p.avatar_url} name={p.display_name || p.username} className="size-10" />
              <span className="min-w-0 flex-1 truncate font-bold">@{p.username}</span>
              {tag ? <Chip tag={tag.tag} color={tag.colors[1]} /> : <span className="text-sm text-muted-foreground">Give tag</span>}
              <ChevronRight aria-hidden className={`size-4 shrink-0 text-muted-foreground transition-transform ${on ? "rotate-90" : ""}`} />
            </button>
            {on && <Editor person={p} now={tag} onDone={() => setOpen(null)} />}
          </li>
        ); })}
      </ul>
    </>
  );
}

/** In a member's own settings, only when the owner lets them change something about their tag. */
export function MyTag({ userId }: { userId: string }) {
  const qc = useQueryClient(), mine = useTags().find((t) => t.id === userId);
  const [words, setWords] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ queryKey: TAGS_KEY });
  const colors = useMutation({
    mutationFn: (next: MemberTag["colors"]) => tagRpc("wc93_my_colors", { p_colors: next }),
    onMutate: async (next) => { await qc.cancelQueries({ queryKey: TAGS_KEY }); qc.setQueryData<MemberTag[]>(TAGS_KEY, (all) => all?.map((t) => (t.id === userId ? { ...t, colors: next } : t))); },
    onError: problem, onSettled: refresh,
  });
  const say = useMutation({ mutationFn: (tag: string) => saveMyTagWords({ data: { tag } }), onSuccess: async () => { await refresh(); setWords(null); toast.success("Saved."); }, onError: problem });
  if (!mine || !(mine.own_colors || mine.own_words)) return null;
  const typed = (words ?? mine.tag).trim();
  return (
    <section className="mt-5 grid gap-3">
      <h2 className="flex items-center gap-2 text-sm font-bold">Your tag <Chip tag={mine.tag} color={mine.colors[1]} /></h2>
      {mine.own_words && <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (typed && typed !== mine.tag) say.mutate(typed); }}><input aria-label="What your tag says" maxLength={12} value={words ?? mine.tag} onChange={(e) => setWords(e.target.value)} className="h-11 w-40 rounded-xl border border-border bg-background px-3 text-base" /><button type="submit" disabled={say.isPending || !typed || typed === mine.tag} className={pill}>{say.isPending ? "Checking…" : "Save"}</button></form>}
      {mine.own_colors && <div className="flex gap-5">{mine.colors.map((c, i) => <span key={i} className="grid justify-items-center gap-1 text-xs text-muted-foreground"><Swatch label={`${COLORS[i]} color`} value={c} onPick={(next) => colors.mutate(swap(mine.colors, i, next))} />{COLORS[i]}</span>)}</div>}
    </section>
  );
}
