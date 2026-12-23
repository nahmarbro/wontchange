import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { problem, upload, useActs, useTogether } from "@/components/useTogether";
import { NEWER } from "@/lib/together";
import { doTogether, saveTogether } from "@/lib/together.functions";

type Stroke = { color: string; size: number; points: [number, number][] };
const SIZE = 900, COLORS = ["#111111", "#e5173f", "#f59e0b", "#16a34a", "#2563eb", "#ffffff"], NAMES = ["Black", "Red", "Orange", "Green", "Blue", "White (eraser)"];

const picture = (src: string) => new Promise<HTMLImageElement>((done, fail) => { const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => done(i); i.onerror = () => fail(new Error("Couldn't load the board. Try again.")); i.src = src; });

function paint(ctx: CanvasRenderingContext2D, under: HTMLImageElement | null, strokes: Stroke[]) {
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, SIZE, SIZE);
  if (under) ctx.drawImage(under, 0, 0, SIZE, SIZE);
  ctx.lineCap = ctx.lineJoin = "round";
  for (const s of strokes) {
    ctx.strokeStyle = s.color; ctx.lineWidth = s.size; ctx.beginPath();
    s.points.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    if (s.points.length === 1) ctx.lineTo(s.points[0]![0] + 0.1, s.points[0]![1]);
    ctx.stroke();
  }
}

/** One wall the whole group draws on. What gets safety-checked is exactly the picture everyone sees. */
export function DoodleBoard({ chatId, userId, canClear, pill }: { chatId: string; userId: string; canClear: boolean; pill: string }) {
  const board = useTogether("doodle", userId, chatId);
  const { refresh, act } = useActs();
  const canvas = useRef<HTMLCanvasElement>(null);
  // The picture on the canvas and which version of the board it is. Saving waits for the two to match, so nobody's drawing gets lost.
  const [under, setUnder] = useState<{ version: number; image: HTMLImageElement | null } | null>(null);
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const [color, setColor] = useState(COLORS[0]!);
  const [big, setBig] = useState(false);
  const [sure, setSure] = useState(false);
  const now = useRef<Stroke | null>(null);
  const d = board.data;
  const photo = d?.photo ?? null, version = d?.version;
  useEffect(() => {
    if (version === undefined) return;
    let on = true;
    if (!photo) setUnder({ version, image: null });
    else picture(photo).then((image) => { if (on) setUnder({ version, image }); }, problem);
    return () => { on = false; };
  }, [photo, version]);
  const ready = under !== null && under.version === version;
  useEffect(() => { const ctx = canvas.current?.getContext("2d"); if (ctx) paint(ctx, under?.image ?? null, strokes); }, [under, strokes]);
  const at = (e: React.PointerEvent<HTMLCanvasElement>): [number, number] => { const r = e.currentTarget.getBoundingClientRect(); return [((e.clientX - r.left) / r.width) * SIZE, ((e.clientY - r.top) / r.height) * SIZE]; };
  const save = useMutation({
    mutationFn: async () => {
      if (!under || !ready) throw new Error("The board is still loading. Try again.");
      let base = under.version, back = under.image;
      for (let turn = 0; ; turn += 1) {
        const page = document.createElement("canvas"); page.width = page.height = SIZE;
        paint(page.getContext("2d")!, back, strokes);
        const blob = await new Promise<Blob>((done, fail) => page.toBlob((b) => (b ? done(b) : fail(new Error("Couldn't save that. Try again."))), "image/jpeg", 0.85));
        const photo = await upload(userId, blob);
        try { return await saveTogether({ data: { kind: "doodle", chat: chatId, base, photo } }); } catch (e) {
          // Somebody saved first: put your lines on top of theirs and try again.
          if (!(e instanceof Error && e.message === NEWER) || turn > 1) throw e;
          const newer = (await board.refetch()).data;
          base = newer?.version ?? 0; back = newer?.photo ? await picture(newer.photo) : null;
        }
      }
    },
    onSuccess: () => { setStrokes([]); refresh(); },
    onError: problem,
  });
  const clear = useMutation({ mutationFn: () => doTogether({ data: { act: "clear", id: chatId, base: d?.version ?? 0 } }), onSuccess: () => { setSure(false); setStrokes([]); refresh(); }, onError: problem });
  const busy = save.isPending || clear.isPending;
  if (board.isPending) return <p className="text-xs">Loading…</p>;
  if (!d) return <p role="alert" className="text-xs">Couldn't load the board.</p>;
  return (
    <section aria-label="Doodle board" className="grid gap-3 text-xs">
      <canvas ref={canvas} width={SIZE} height={SIZE} aria-label="Drawing board" className="aspect-square w-full max-w-md touch-none rounded-lg border border-border bg-white"
        onPointerDown={(e) => { if (busy) return; e.currentTarget.setPointerCapture(e.pointerId); now.current = { color, size: big ? 36 : 10, points: [at(e)] }; setStrokes((all) => [...all, now.current!]); }}
        onPointerMove={(e) => { const s = now.current; if (!s) return; s.points.push(at(e)); setStrokes((all) => [...all]); }}
        onPointerUp={() => { now.current = null; }} onPointerCancel={() => { now.current = null; }} />
      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Colors">
        {COLORS.map((c, i) => <button key={c} type="button" aria-label={NAMES[i]} aria-pressed={c === color} onClick={() => setColor(c)} className={`size-9 rounded-full border-2 ${c === color ? "border-primary ring-2 ring-primary" : "border-border"}`} style={{ background: c }} />)}
        <button type="button" aria-pressed={big} className={pill} onClick={() => setBig(!big)}>{big ? "Thick" : "Thin"}</button>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={busy || !ready || !strokes.length} className={`${pill} disabled:opacity-40`} onClick={() => save.mutate()}>{save.isPending ? "Checking…" : "Save to board"}</button>
        <button type="button" disabled={busy || !strokes.length} className={`${pill} disabled:opacity-40`} onClick={() => setStrokes((all) => all.slice(0, -1))}>Undo</button>
        {canClear && d.photo && (sure ? <button type="button" disabled={busy} className={pill} onClick={() => clear.mutate()}>Wipe it for everyone</button> : <button type="button" disabled={busy} className={pill} onClick={() => setSure(true)}>Clear board</button>)}
        {d.photo && d.by && d.by.id !== userId && <button type="button" disabled={act.isPending} className={pill} onClick={() => act.mutate({ act: "report", kind: "doodle", id: chatId, reason: "Not okay" })}>Report</button>}
      </div>
      <p className="text-muted-foreground">{d.by ? `@${d.by.username} drew last. ` : "Nobody has drawn yet. "}Everyone in the group sees what you save.</p>
    </section>
  );
}
