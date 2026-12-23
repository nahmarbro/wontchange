/** A timer that keeps going when the app is in the background, where browsers slow ordinary ones to a crawl. */
export function steadyTimer() {
  let worker: Worker | null = null, fallback: ReturnType<typeof setTimeout> | undefined, run = () => {}, turn = 0;
  try {
    const url = URL.createObjectURL(new Blob(["let t;onmessage=(e)=>{clearTimeout(t);if(e.data)t=setTimeout(()=>postMessage(e.data.n),e.data.ms)}"], { type: "text/javascript" }));
    worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = (e) => { if (e.data === turn) run(); };
  } catch { worker = null; }
  return {
    set(work: () => void, ms: number) { run = work; turn += 1; if (worker) worker.postMessage({ n: turn, ms }); else { clearTimeout(fallback); fallback = setTimeout(work, ms); } },
    clear() { turn += 1; clearTimeout(fallback); worker?.postMessage(0); },
    end() { turn += 1; clearTimeout(fallback); worker?.terminate(); worker = null; },
  };
}
