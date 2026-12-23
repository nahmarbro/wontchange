import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { addMySound, approveSound, getMySounds, getWaitingSounds, removeSound } from "@/lib/custom-sounds.functions";
import { MAX_SECONDS, toBase64, toWav, WAV_RATE } from "@/lib/wav";

const problem = (e: unknown) => { toast.error(e instanceof Error ? e.message : "Something went wrong. Try again."); };
const button = "min-h-11 w-fit rounded-lg bg-foreground/15 px-4 text-sm font-bold disabled:opacity-40";
// Links last an hour, so they are refreshed before that.
export const useMySounds = () => useQuery({ queryKey: ["my-sounds"], queryFn: () => getMySounds(), staleTime: 60_000, refetchInterval: 40 * 60_000, retry: false });

/** Reads any sound file the browser can play. */
async function open(file: File): Promise<AudioBuffer> {
  if (file.size > 30_000_000) throw new Error("Pick a file under 30 MB.");
  const c = new OfflineAudioContext(1, 1, WAV_RATE);
  return c.decodeAudioData(await file.arrayBuffer()).catch(() => { throw new Error("That file can't be played. Try an MP3 or a voice memo."); });
}
/** Cuts out up to five seconds, in one channel, with a tiny fade at each end so it doesn't click. */
async function cut(sound: AudioBuffer, start: number): Promise<Uint8Array> {
  const length = Math.min(MAX_SECONDS, sound.duration - start), c = new OfflineAudioContext(1, Math.max(1, Math.floor(length * WAV_RATE)), WAV_RATE);
  const s = c.createBufferSource(), g = c.createGain(), fade = Math.min(0.01, length / 4);
  s.buffer = sound; s.connect(g).connect(c.destination);
  g.gain.setValueAtTime(0, 0); g.gain.linearRampToValueAtTime(1, fade); g.gain.setValueAtTime(1, length - fade); g.gain.linearRampToValueAtTime(0, length);
  s.start(0, start, length);
  return toWav((await c.startRendering()).getChannelData(0));
}
const asUrl = (wav: Uint8Array) => URL.createObjectURL(new Blob([wav as BlobPart], { type: "audio/wav" }));

function Add({ full }: { full: boolean }) {
  const qc = useQueryClient();
  const [sound, setSound] = useState<AudioBuffer | null>(null);
  const [name, setName] = useState("");
  const [start, setStart] = useState(0);
  const [clip, setClip] = useState<{ wav: Uint8Array; url: string } | null>(null);
  const last = sound ? Math.max(0, sound.duration - MAX_SECONDS) : 0;
  useEffect(() => {
    if (!sound) { setClip(null); return; }
    let on = true, url = "";
    const t = setTimeout(() => void cut(sound, start).then((wav) => { if (on) { url = asUrl(wav); setClip({ wav, url }); } }, problem), 150);
    return () => { on = false; clearTimeout(t); if (url) URL.revokeObjectURL(url); };
  }, [sound, start]);
  const read = useMutation({ mutationFn: open, onSuccess: (s, file) => { setSound(s); setStart(0); setName(file.name.replace(/\.[^.]*$/, "").slice(0, 20)); }, onError: problem });
  const add = useMutation({
    mutationFn: () => addMySound({ data: { name: name.trim(), wav: toBase64(clip!.wav) } }),
    onSuccess: (r) => { toast.success(r.waiting ? "Sent. A moderator will listen before you can use it." : "Added to your soundboard."); setSound(null); setName(""); void qc.invalidateQueries({ queryKey: ["my-sounds"] }); },
    onError: problem,
  });
  if (full) return <p className="text-sm text-foreground/75">You have 8 sounds. Delete one to add another.</p>;
  if (!sound) return <label className={`${button} inline-flex cursor-pointer items-center focus-within:outline-2`}>{read.isPending ? "Opening…" : "Add a sound"}<input type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg" className="sr-only" aria-label="Add a sound" disabled={read.isPending} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) read.mutate(f); }} /></label>;
  return (
    <form className="grid grid-cols-1 gap-3 rounded-xl bg-foreground/10 p-4 text-sm" onSubmit={(e) => { e.preventDefault(); if (clip && name.trim()) add.mutate(); }}>
      <input aria-label="Name this sound" maxLength={20} placeholder="Name this sound" value={name} onChange={(e) => setName(e.target.value)} className="h-11 w-full rounded-lg bg-foreground/10 px-3 text-base" />
      {last > 0.1 && <label className="grid grid-cols-[1fr_auto]"><span>Start at</span><span className="tabular-nums">{start.toFixed(1)}s</span><input type="range" min={0} max={last} step={0.1} value={start} onChange={(e) => setStart(Number(e.target.value))} className="col-span-2 h-8 w-full accent-foreground" /></label>}
      {clip && <audio controls src={clip.url} aria-label="Listen to your clip" className="h-11 w-full" />}
      <p className="text-xs text-foreground/75">Clips are {MAX_SECONDS} seconds at most. Only use sounds you're allowed to share.</p>
      <div className="flex items-center gap-4"><button type="submit" disabled={!clip || !name.trim() || add.isPending} className={button}>{add.isPending ? "Checking…" : "Add it"}</button><button type="button" disabled={add.isPending} onClick={() => setSound(null)} className="min-h-11 underline">Never mind</button></div>
    </form>
  );
}

/** Settings: add and delete your own soundboard sounds. */
export function CustomSoundSettings() {
  const mine = useMySounds(), qc = useQueryClient();
  const [sure, setSure] = useState<string | null>(null);
  const remove = useMutation({ mutationFn: (id: string) => removeSound({ data: { id } }), onSuccess: () => { setSure(null); void qc.invalidateQueries({ queryKey: ["my-sounds"] }); }, onError: problem });
  return (
    <section className="grid grid-cols-1 gap-3 py-5 first:pt-0">
      <h3 className="text-sm font-bold">Your soundboard sounds</h3>
      {mine.isPending ? <p className="text-sm text-foreground/75">Loading…</p> : mine.isError ? <p role="alert" className="text-sm">Couldn't load your sounds. Try again in a bit.</p>
        : !mine.data.verified ? <p className="text-sm text-foreground/75">Your own sounds are for verified members. Everyone on the panel can use the built-in ones.</p> : <>
          {!mine.data.sounds.length && <p className="text-sm text-foreground/75">None yet. Add up to 8 for your lives.</p>}
          <ul className="grid grid-cols-1 gap-3">{mine.data.sounds.map((s) => <li key={s.id} className="grid grid-cols-1 gap-2 text-sm">
            <div className="flex min-h-11 items-center gap-3"><span className="min-w-0 flex-1 truncate"><strong>{s.name}</strong>{s.waiting && <span className="text-foreground/75"> waiting for a moderator</span>}</span>
              {sure === s.id ? <><button type="button" disabled={remove.isPending} onClick={() => remove.mutate(s.id)} className="min-h-11 underline">Delete it</button><button type="button" onClick={() => setSure(null)} className="min-h-11 underline">Keep</button></> : <button type="button" aria-label={`Delete ${s.name}`} onClick={() => setSure(s.id)} className="min-h-11 underline">Delete</button>}</div>
            {s.url && <audio controls preload="none" src={s.url} aria-label={`Listen to ${s.name}`} className="h-10 w-full" />}
          </li>)}</ul>
          <Add full={mine.data.sounds.length >= 8} />
        </>}
    </section>
  );
}

/** Safety center: sounds the automatic check couldn't hear. */
export function SoundReview() {
  const qc = useQueryClient(), waiting = useQuery({ queryKey: ["waiting-sounds"], queryFn: () => getWaitingSounds(), retry: false });
  const work = useMutation({ mutationFn: ({ id, yes }: { id: string; yes: boolean }) => (yes ? approveSound({ data: { id } }) : removeSound({ data: { id } })), onSuccess: () => { void qc.invalidateQueries({ queryKey: ["waiting-sounds"] }); void qc.invalidateQueries({ queryKey: ["my-sounds"] }); }, onError: problem });
  if (!waiting.data) return null;
  return (
    <section aria-label="Soundboard sounds" className="mt-8 grid gap-4 border border-border bg-card p-4 text-sm">
      <h2 className="font-display text-lg font-bold">Soundboard sounds</h2>
      {!waiting.data.length && <p className="text-muted-foreground">Nothing waiting.</p>}
      <ul className="grid gap-4">{waiting.data.map((s) => <li key={s.id} className="grid grid-cols-1 gap-2"><p><strong>{s.name}</strong> from @{s.username}</p>{s.url && <audio controls src={s.url} aria-label={`Listen to ${s.name}`} className="h-11 w-full max-w-md" />}<div className="flex gap-3"><button type="button" disabled={work.isPending} onClick={() => work.mutate({ id: s.id, yes: true })} className={button}>Approve</button><button type="button" disabled={work.isPending} onClick={() => work.mutate({ id: s.id, yes: false })} className={button}>Delete</button></div></li>)}</ul>
    </section>
  );
}
