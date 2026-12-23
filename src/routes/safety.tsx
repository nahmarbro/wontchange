// TEST BRANCH ONLY. Never merge this.
import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import person from "@/assets/check-person.jpg";
import { dress, redress } from "@/lib/background";
import { variants } from "@/lib/segmenter";
import { setLivePrefs } from "@/lib/live-prefs";

export const Route = createFileRoute("/safety")({ component: Check });
function Check() {
  const [log, setLog] = useState<string[]>(["starting"]);
  useEffect(() => {
    const say = (s: string) => setLog((l) => [...l, s]), real = console.error;
    console.error = (...a) => { say(`ERR ${a.map((x) => (x instanceof Error ? `${x.name}: ${x.message}` : String(x))).join(" ").slice(0, 400)}`); real(...a); };
    void (async () => {
      const img = new Image(); img.src = person; await img.decode();
      const cam = document.createElement("canvas"); cam.width = cam.height = 480; const c = cam.getContext("2d")!; let n = 0;
      setInterval(() => { c.drawImage(img, Math.sin(n++ / 10) * 6, 0, 480, 480); }, 40); c.drawImage(img, 0, 0, 480, 480);
      await variants(say, cam).catch((e) => say(`variants ${e}`));
      let track = cam.captureStream(24).getVideoTracks()[0]!;
      for (const mode of ["blur", "picture", "green"]) {
        try {
          setLivePrefs({ background: mode, backdrop: "aurora" });
          const t0 = performance.now(), prev = track;
          track = prev.label === "x" ? prev : await (mode === "blur" ? dress(track) : redress(track));
          say(`${mode}: ready in ${Math.round(performance.now() - t0)}ms`);
          const v = document.createElement("video"); v.muted = true; v.playsInline = true; v.srcObject = new MediaStream([track]); await v.play();
          let frames = 0; const count = () => { frames++; v.requestVideoFrameCallback(count); }; v.requestVideoFrameCallback(count);
          await new Promise((r) => setTimeout(r, 4000));
          const out = document.createElement("canvas"); out.width = out.height = 270; out.getContext("2d")!.drawImage(v, 0, 0, 270, 270);
          document.getElementById("shots")!.append(out);
          say(`${mode}: ${frames / 4} frames a second, ${v.videoWidth}x${v.videoHeight}`);
        } catch (e) { say(`${mode}: FAILED ${e instanceof Error ? e.message : e}`); }
      }
      say("done");
    })();
  }, []);
  return <main className="p-2"><div id="shots" className="flex flex-wrap gap-1" /><ul className="text-xs">{log.map((l, i) => <li key={i}>{l}</li>)}</ul></main>;
}
