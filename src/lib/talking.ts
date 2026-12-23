/** How loud somebody is right now, 0 to 1. Only listens for loudness: nothing is recorded or sent anywhere. */
let ctx: AudioContext | null = null;
function context() {
  if (ctx) return ctx;
  ctx = new AudioContext();
  // Phones keep audio asleep until you touch the page.
  const wake = () => { if (ctx && ctx.state !== "running" && ctx.state !== "closed") void ctx.resume().catch(() => undefined); };
  document.addEventListener("pointerdown", wake);
  document.addEventListener("visibilitychange", wake);
  return ctx;
}

export function watchTalking(stream: MediaStream, onLevel: (level: number) => void): () => void {
  if (!stream.getAudioTracks().length || typeof AudioContext === "undefined") return () => undefined;
  let source: MediaStreamAudioSourceNode, ear: AnalyserNode;
  try {
    const audio = context();
    source = audio.createMediaStreamSource(new MediaStream(stream.getAudioTracks()));
    ear = audio.createAnalyser();
    ear.fftSize = 1024;
    source.connect(ear);
  } catch { return () => undefined; }
  const wave = new Uint8Array(ear.fftSize);
  let level = 0, told = -1, frame = 0;
  const tick = () => {
    ear.getByteTimeDomainData(wave);
    let sum = 0;
    for (const v of wave) sum += (v - 128) ** 2;
    const loud = Math.min(1, Math.max(0, Math.sqrt(sum / wave.length) / 128 - 0.012) * 7);
    // Jump up quickly, settle down slowly, so it follows words instead of flickering.
    level += (loud - level) * (loud > level ? 0.5 : 0.1);
    const next = level < 0.02 ? 0 : Math.round(level * 50) / 50;
    if (next !== told) { told = next; onLevel(next); }
    frame = requestAnimationFrame(tick);
  };
  tick();
  return () => { cancelAnimationFrame(frame); source.disconnect(); onLevel(0); };
}
