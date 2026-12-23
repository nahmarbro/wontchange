// TEST BRANCH ONLY. Never merge this.
import { useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import person from "@/assets/check-person.jpg";
import { dress, redress } from "@/lib/background";
import { setLivePrefs } from "@/lib/live-prefs";

export const Route = createFileRoute("/safety")({ component: Check });
const NAMES: Record<string, string> = { blur: "Blur", picture: "Background", green: "Green screen" };
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
function Check() {
  const [log, setLog] = useState<string[]>([]), [step, setStep] = useState("idle"), video = useRef<HTMLVideoElement>(null), shots = useRef<HTMLDivElement>(null);
  const say = (s: string) => setLog((l) => [...l, s]);
  const run = async (photo: boolean) => {
    setLog([]); shots.current!.replaceChildren(); setStep("running");
    const real = console.error;
    console.error = (...a) => { say(`! ${a.map((x) => (x instanceof Error ? `${x.name}: ${x.message}` : String(x))).join(" ").slice(0, 260)}`); real(...a); };
    let track: MediaStreamTrack | null = null, timer: ReturnType<typeof setInterval> | undefined;
    try {
      if (photo) {
        const img = new Image(); img.src = person; await img.decode();
        const cam = document.createElement("canvas"); cam.width = cam.height = 480; const c = cam.getContext("2d")!; let n = 0;
        timer = setInterval(() => c.drawImage(img, Math.sin(n++ / 10) * 6, 0, 480, 480), 40); c.drawImage(img, 0, 0, 480, 480);
        track = cam.captureStream(24).getVideoTracks()[0]!;
      } else track = (await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 640 } } })).getVideoTracks()[0]!;
      let first = true;
      for (const mode of ["blur", "picture", "green"]) {
        setLivePrefs({ background: mode, backdrop: "aurora" });
        const t0 = performance.now(), old: MediaStreamTrack = track;
        try {
          track = first ? await dress(old) : await redress(old);
          if (!first) old.stop();
          first = false;
          const v = video.current!; v.srcObject = new MediaStream([track]); await Promise.race([v.play(), wait(3000)]);
          const ready = Math.round(performance.now() - t0), was = v.currentTime; let frames = 0, on = true;
          const count = () => { frames++; if (on) v.requestVideoFrameCallback?.(count); }; v.requestVideoFrameCallback?.(count);
          await wait(4000); on = false;
          const out = document.createElement("canvas"); out.width = 110; out.height = 146; const x = out.getContext("2d")!, k = Math.max(110 / v.videoWidth, 146 / v.videoHeight);
          x.drawImage(v, (110 - v.videoWidth * k) / 2, (146 - v.videoHeight * k) / 2, v.videoWidth * k, v.videoHeight * k); shots.current!.append(out);
          say(`${NAMES[mode]}: ready ${ready}ms, ${frames / 4} fps, ${v.videoWidth}x${v.videoHeight}, moved ${(v.currentTime - was).toFixed(1)}s`);
        } catch (e) {
          say(`${NAMES[mode]}: FAILED ${e instanceof Error ? e.message : String(e)}`);
          if (first && !photo) track = (await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user" } })).getVideoTracks()[0]!;
          else if (first) break;
        }
      }
    } catch (e) { say(`FAILED ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`); }
    clearInterval(timer); track?.stop(); console.error = real; setLivePrefs({ background: "off" }); setStep("done");
  };
  return (
    <main className="mx-auto max-w-md p-4">
      <h1 className="text-2xl font-extrabold">Camera test</h1>
      <p className="mt-1 text-sm">Takes about 15 seconds. Nothing is saved or sent.</p>
      <button type="button" disabled={step === "running"} onClick={() => void run(false)} className="mt-3 min-h-12 w-full rounded-full bg-foreground font-bold text-background disabled:opacity-50">{step === "running" ? "Testing…" : "Start camera test"}</button>
      <button type="button" disabled={step === "running"} onClick={() => void run(true)} className="mt-2 min-h-11 w-full text-xs underline">Test with a photo</button>
      <video ref={video} playsInline muted autoPlay className={`mt-2 h-52 w-full bg-black object-contain ${step === "running" ? "" : "hidden"}`} />
      {step === "done" && <p className="mt-3 text-lg font-bold">Done. Screenshot this.</p>}
      <div ref={shots} className="mt-2 flex gap-1" />
      <ul className="mt-2 break-words text-[11px]">{log.map((l, i) => <li key={i}>{l}</li>)}</ul>
      {step === "done" && <p className="mt-1 break-words text-[9px] opacity-70">{navigator.userAgent}</p>}
    </main>
  );
}
