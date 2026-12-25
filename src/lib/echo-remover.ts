/** Voices that can each be learned on their own. With more people than this, some share a spot. */
const SPOTS = 8;

export type EchoRemover = { input: AudioNode; output: AudioNode; hear(voices: Record<string, MediaStream>): void; set(on: boolean): void; close(): void };

/** Sits between a headset's shared sound and the live, and takes everybody's voices back out. The work itself is in public/echo-remover.js. */
export async function openEchoRemover(ctx: AudioContext): Promise<EchoRemover> {
  await ctx.audioWorklet.addModule("/echo-remover.js?v=1");
  const node = new AudioWorkletNode(ctx, "wc-echo-remover", { numberOfInputs: 2, numberOfOutputs: 1, outputChannelCount: [2], processorOptions: { voices: SPOTS } });
  const shared = ctx.createGain(), voices = ctx.createChannelMerger(SPOTS);
  shared.connect(node, 0, 0); voices.connect(node, 0, 1);
  const on = new Map<string, { track: MediaStreamTrack; spot: number; source: MediaStreamAudioSourceNode }>();
  const drop = (id: string) => { on.get(id)?.source.disconnect(); on.delete(id); };
  return {
    input: shared, output: node,
    hear(streams) {
      for (const [id, has] of [...on]) if (streams[id]?.getAudioTracks()[0] !== has.track) drop(id);
      for (const [id, stream] of Object.entries(streams)) {
        const track = stream.getAudioTracks()[0];
        if (!track || on.has(id)) continue;
        const taken = [...on.values()].map((v) => v.spot), count = (spot: number) => taken.filter((t) => t === spot).length;
        const spot = Array.from({ length: SPOTS }, (_, i) => i).reduce((best, i) => (count(i) < count(best) ? i : best), 0);
        const source = ctx.createMediaStreamSource(new MediaStream([track]));
        source.connect(voices, 0, spot);
        on.set(id, { track, spot, source });
      }
    },
    set: (clean) => node.port.postMessage({ on: clean }),
    close() { [...on.keys()].forEach(drop); shared.disconnect(); voices.disconnect(); node.disconnect(); },
  };
}
