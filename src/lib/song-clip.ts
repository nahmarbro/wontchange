import { toWav } from "@/lib/wav";

/** The most anybody hears of a song that's shared publicly: posts, stories, profiles, notes and the music page. */
export const CLIP_SECONDS = 30;
export const clipLength = (seconds: number) => Math.min(seconds, CLIP_SECONDS);

/** Put this in onTimeUpdate. When the song reaches the end of its clip it goes back to the start and says so. */
export function clipEnded(player: HTMLMediaElement) {
  if (player.currentTime < CLIP_SECONDS) return false;
  player.currentTime = 0;
  return true;
}

const RATES = [44100, 48000, 32000];
const KBPS_1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], KBPS_2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];

/** One frame of an MP3, or null if there isn't one here. */
function frameAt(b: Uint8Array, at: number) {
  if (at + 4 > b.length || b[at] !== 0xff || (b[at + 1]! & 0xe6) !== 0xe2) return null; // Layer 3 only.
  const version = (b[at + 1]! >> 3) & 3, kbps = (version === 3 ? KBPS_1 : KBPS_2)[b[at + 2]! >> 4], base = RATES[(b[at + 2]! >> 2) & 3];
  if (version === 1 || !kbps || !base) return null;
  const rate = version === 3 ? base : version === 2 ? base / 2 : base / 4, samples = version === 3 ? 1152 : 576;
  return { size: Math.floor((samples * 125 * kbps) / rate) + ((b[at + 2]! >> 1) & 1), seconds: samples / rate };
}

/** Cuts the clip straight out of an MP3, so it stays small and sounds the same. Null when it isn't an MP3 we can follow. */
export function cutMp3(b: Uint8Array, start: number): Uint8Array | null {
  let at = 0;
  if (b.length > 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) at = 10 + ((b[6]! & 127) << 21 | (b[7]! & 127) << 14 | (b[8]! & 127) << 7 | (b[9]! & 127));
  // Three frames in a row means it's really music and not a lucky pair of bytes.
  const real = (i: number) => { for (let n = 0; n < 3; n++) { const f = frameAt(b, i); if (!f) return false; i += f.size; } return true; };
  const limit = Math.min(b.length, at + 65536);
  while (at < limit && !real(at)) at++;
  if (at >= limit) return null;
  // The first frame can be a note about the whole song's length, which would be wrong for the clip.
  const first = frameAt(b, at)!, note = String.fromCharCode(...b.subarray(at, at + Math.min(first.size, 64)));
  if (/Xing|Info/.test(note)) at += first.size;
  const frames: { at: number; time: number }[] = [];
  let time = 0;
  for (let f = frameAt(b, at); f && at + f.size <= b.length; f = frameAt(b, at)) { frames.push({ at, time }); at += f.size; time += f.seconds; }
  const from = Math.max(0, Math.min(start, time - CLIP_SECONDS));
  const head = frames.find((f) => f.time >= from - 0.001), tail = frames.find((f) => f.time >= from + CLIP_SECONDS - 0.03);
  return head ? b.slice(head.at, tail?.at ?? at) : null;
}

/** Cuts a song down to its clip before it's uploaded, so the whole song never leaves the phone. */
export async function cutSong(file: File, start = 0): Promise<File> {
  const name = file.name.replace(/\.[^.]+$/, "") || "song";
  try {
    const bytes = await file.arrayBuffer(), mp3 = cutMp3(new Uint8Array(bytes), start);
    if (mp3) return new File([mp3 as BlobPart], `${name}.mp3`, { type: "audio/mpeg" });
    const rate = 32_000, song = await new OfflineAudioContext(1, 1, rate).decodeAudioData(bytes);
    if (song.duration <= CLIP_SECONDS + 0.5) return file;
    const c = new OfflineAudioContext(1, CLIP_SECONDS * rate, rate), source = c.createBufferSource();
    source.buffer = song; source.connect(c.destination);
    source.start(0, Math.max(0, Math.min(start, song.duration - CLIP_SECONDS)), CLIP_SECONDS);
    const clip = await c.startRendering();
    return new File([toWav(clip.getChannelData(0), rate) as BlobPart], `${name}.wav`, { type: "audio/wav" });
  } catch {
    return file; // Some phones can't open every kind of file. Players still stop it at the end of the clip.
  }
}

/** Files saved by some apps are named with a long code. That isn't a song title. */
export const songName = (title: string) => (/^[0-9a-f]{8}[0-9a-f-]{8,}$/i.test(title.trim()) ? "Untitled song" : title);
