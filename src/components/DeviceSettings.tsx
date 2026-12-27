import { useEffect, useRef, useState, type ReactNode } from "react";
import { BackgroundSettings } from "@/components/BackgroundSettings";
import { BackgroundError, dress } from "@/lib/background";
import { keyName, onComputer, onIphone, resetVoice, setLivePrefs, useLivePrefs, voiceChanged, type LivePrefs } from "@/lib/live-prefs";
import { canAppVoice } from "@/lib/native";
import { watchTalking } from "@/lib/talking";

const select = "h-11 w-full min-w-0 rounded-lg border-0 bg-foreground/10 px-3 text-base text-foreground [&>option]:bg-background [&>option]:text-foreground";
const button = "min-h-11 w-fit rounded-lg bg-foreground/15 px-4 text-sm font-bold disabled:opacity-40";
const Block = ({ title, children }: { title: string; children: ReactNode }) => <section className="grid grid-cols-1 gap-3 border-t border-foreground/10 py-5 first:border-0 first:pt-0"><h3 className="text-sm font-bold">{title}</h3>{children}</section>;

function Slider({ label, value, max = 100, onChange }: { label: string; value: number; max?: number; onChange: (v: number) => void }) {
  return <label className="grid grid-cols-[1fr_auto] gap-x-3 text-sm"><span className="truncate">{label}</span><span className="tabular-nums text-foreground/75">{value}%</span><input type="range" min={0} max={max} value={value} onChange={(e) => onChange(Number(e.target.value))} className="col-span-2 h-8 w-full accent-foreground" /></label>;
}
function Switch({ label, note, on, onChange }: { label: string; note?: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className="flex min-h-11 w-full items-center gap-4 text-left text-sm">
      <span className="min-w-0 flex-1"><span className="block font-medium">{label}</span>{note && <span className="block text-xs text-foreground/75">{note}</span>}</span>
      <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${on ? "bg-foreground" : "bg-foreground/20"}`}><span className={`absolute top-1 size-5 rounded-full transition-[left] ${on ? "left-6 bg-background" : "left-1 bg-foreground"}`} /></span>
    </button>
  );
}

/** What's plugged in. Browsers hide the names until you've allowed the microphone or camera once. */
function useDevices() {
  const [all, setAll] = useState<MediaDeviceInfo[]>([]);
  const [again, setAgain] = useState(0);
  useEffect(() => {
    const media = navigator.mediaDevices;
    if (!media?.enumerateDevices) return;
    let on = true;
    const look = () => void media.enumerateDevices().then((d) => { if (on) setAll(d); }, () => undefined);
    look();
    media.addEventListener?.("devicechange", look);
    return () => { on = false; media.removeEventListener?.("devicechange", look); };
  }, [again]);
  return { of: (kind: MediaDeviceKind) => all.filter((d) => d.kind === kind && d.label && d.deviceId && d.deviceId !== "default" && d.deviceId !== "communications"), refresh: () => setAgain((n) => n + 1) };
}
function Pick({ label, devices, value, onChange }: { label: string; devices: MediaDeviceInfo[]; value: string; onChange: (id: string) => void }) {
  // Something you picked before that isn't plugged in now falls back to the usual one.
  const here = devices.some((d) => d.deviceId === value);
  return <label className="grid grid-cols-1 gap-1.5 text-sm"><span>{label}</span><select value={here ? value : ""} onChange={(e) => onChange(e.target.value)} className={select}><option value="">Default</option>{devices.map((d) => <option key={d.deviceId} value={d.deviceId}>{d.label}</option>)}</select></label>;
}

function Meter({ stream }: { stream: MediaStream }) {
  const bars = useRef<HTMLDivElement>(null);
  useEffect(() => watchTalking(stream, (level) => { [...(bars.current?.children ?? [])].forEach((b, i, all) => { (b as HTMLElement).style.opacity = level * all.length > i ? "1" : "0.18"; }); }), [stream]);
  return <div ref={bars} role="img" aria-label="Microphone level" className="flex h-6 gap-1">{Array.from({ length: 24 }, (_, i) => <span key={i} className={`flex-1 rounded-sm opacity-[0.18] ${i > 20 ? "bg-[#ff5a4f]" : i > 15 ? "bg-[#ffd23f]" : "bg-[#4be08a]"}`} />)}</div>;
}
/** Opens the microphone or camera just for a test, unless you're already on. */
function useTest(open: () => Promise<MediaStream>, live: MediaStream | null, reset: string, again = false) {
  const [test, setTest] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => () => test?.getTracks().forEach((t) => t.stop()), [test]);
  const [busy, setBusy] = useState(false), turn = useRef(0);
  const start = () => {
    const mine = ++turn.current;
    setError(null); setBusy(true);
    open().then((s) => { if (mine === turn.current) { setTest(s); setBusy(false); } else s.getTracks().forEach((t) => t.stop()); }, (e: unknown) => { if (mine !== turn.current) return; setBusy(false); setError(e instanceof BackgroundError ? e.message : "Couldn't open it. Check that this site is allowed to use it in your browser."); });
  };
  const stop = () => { turn.current += 1; setBusy(false); setTest(null); };
  useEffect(() => () => { turn.current += 1; }, []);
  // A different device or option needs a fresh test. Phones can only have one open at a time, so the old one goes first.
  const last = useRef(reset);
  useEffect(() => {
    if (last.current === reset) return;
    last.current = reset;
    const on = !!test || busy;
    test?.getTracks().forEach((t) => t.stop());
    stop();
    if (!live && (on || again)) start();
  }, [reset]); // eslint-disable-line react-hooks/exhaustive-deps
  return { busy, stream: live ?? test, testing: !!test, error, start, stop };
}

export const micOptions = (p: LivePrefs): MediaTrackConstraints => ({ echoCancellation: p.echo || onIphone(), noiseSuppression: p.noise, autoGainControl: p.autoGain, ...(p.mic ? { deviceId: { ideal: p.mic } } : {}) });

export function VoiceSettings({ live = null, people = [] }: { live?: MediaStream | null; people?: { user_id: string; username: string }[] }) {
  const p = useLivePrefs(), devices = useDevices(), computer = onComputer(), iphone = onIphone(), app = canAppVoice() && p.appSound, sliders = computer || app;
  const test = useTest(() => navigator.mediaDevices.getUserMedia({ audio: micOptions(p) }).then((s) => { devices.refresh(); return s; }), live?.getAudioTracks().length ? live : null, `${p.mic} ${p.echo} ${p.noise} ${p.autoGain}`);
  const [listening, setListening] = useState(false);
  useEffect(() => {
    if (!listening) return;
    const take = (e: KeyboardEvent) => { e.preventDefault(); e.stopPropagation(); if (e.key !== "Escape") setLivePrefs({ talkKey: e.code }); setListening(false); };
    window.addEventListener("keydown", take, true);
    return () => window.removeEventListener("keydown", take, true);
  }, [listening]);
  const speakers = typeof HTMLMediaElement !== "undefined" && "setSinkId" in HTMLMediaElement.prototype;
  return <div>
    {canAppVoice() && <Block title="App sound (test)"><Switch label="Let the app run the sound" note="Adds volume sliders for lives. Leave the live and join again after you change this. The soundboard and DJ booth don't work with it yet." on={p.appSound} onChange={(appSound) => setLivePrefs({ appSound })} /></Block>}
    <Block title="Microphone">
      {!app && <Pick label="Which microphone" devices={devices.of("audioinput")} value={p.mic} onChange={(mic) => setLivePrefs({ mic })} />}
      {sliders && <Slider label="Mic volume (how loud you are to everyone)" value={p.micVolume} max={200} onChange={(micVolume) => setLivePrefs({ micVolume })} />}
      {!app && test.stream ? <Meter stream={test.stream} /> : null}
      {!live && !app && <button type="button" className={button} onClick={test.testing ? test.stop : test.start}>{test.testing ? "Stop test" : "Test your mic"}</button>}
      {test.error && <p role="alert" className="text-sm">{test.error}</p>}
    </Block>
    <Block title="Speakers and headphones">
      {speakers ? <Pick label="Where you hear people" devices={devices.of("audiooutput")} value={p.speaker} onChange={(speaker) => setLivePrefs({ speaker })} /> : <p className="text-sm text-foreground/75">This browser uses whatever your device is set to.</p>}
      {iphone && !app && <p className="text-sm text-foreground/75">Use your phone's volume buttons to turn everyone up or down.</p>}
      {(!iphone || app) && <Slider label="Headphone volume (how loud everyone is to you)" value={p.speakerVolume} onChange={(speakerVolume) => setLivePrefs({ speakerVolume })} />}
      {(!iphone || app) && people.map((x) => <Slider key={x.user_id} label={`@${x.username}`} value={p.people[x.user_id] ?? 100} onChange={(v) => setLivePrefs({ people: { ...p.people, [x.user_id]: v } })} />)}
    </Block>
    {computer && <Block title="How you talk">
      <Switch label="Push to talk" note="Your mic only works while you hold a key" on={p.pushToTalk} onChange={(pushToTalk) => setLivePrefs({ pushToTalk })} />
      {p.pushToTalk && <><button type="button" className={button} onClick={() => setListening(true)}>{listening ? "Press any key…" : `Key: ${keyName(p.talkKey)}`}</button><p className="text-xs text-foreground/75">It works while Wontchange is the window in front.</p></>}
    </Block>}
    {!app && <Block title="Clean up your sound">
      <Switch label="Noise suppression" note="Cuts out fans, typing and traffic" on={p.noise} onChange={(noise) => setLivePrefs({ noise })} />
      {!iphone && <Switch label="Echo cancellation" note="Turn this off only if you use headphones" on={p.echo} onChange={(echo) => setLivePrefs({ echo })} />}
      <Switch label="Automatic volume" note="Evens out when you get louder or quieter" on={p.autoGain} onChange={(autoGain) => setLivePrefs({ autoGain })} />
    </Block>}
    {voiceChanged(p) && <Block title="Can't hear somebody?"><button type="button" className={button} onClick={resetVoice}>Reset voice settings</button></Block>}
  </div>;
}

export function CameraSettings({ live = null }: { live?: MediaStream | null }) {
  const p = useLivePrefs(), devices = useDevices(), video = useRef<HTMLVideoElement>(null);
  const test = useTest(() => navigator.mediaDevices.getUserMedia({ video: p.camera ? { deviceId: { ideal: p.camera } } : true }).then(async (s) => { devices.refresh(); const plain = s.getVideoTracks()[0]!; return new MediaStream([await dress(plain)]); }), live, `${p.camera} ${p.background !== "off"}`, p.background !== "off");
  useEffect(() => { if (video.current) video.current.srcObject = test.stream; }, [test.stream]);
  return <><Block title="Camera">
    <div className="relative aspect-video w-full max-w-md overflow-hidden rounded-xl bg-black">
      <video ref={video} autoPlay playsInline muted className={`size-full object-contain ${p.mirror ? "-scale-x-100" : ""}`} />
      {!test.stream && <button type="button" onClick={test.start} className="absolute inset-0 text-sm font-bold text-white">{test.busy ? "Getting your camera ready…" : "Check your camera"}</button>}
    </div>
    {test.testing && !live && <button type="button" className={button} onClick={test.stop}>Turn it off</button>}
    {test.error && <p role="alert" className="text-sm">{test.error}</p>}
    <Pick label="Which camera" devices={devices.of("videoinput")} value={p.camera} onChange={(camera) => setLivePrefs({ camera })} />
    <Switch label="Mirror my camera" note="Only changes what you see" on={p.mirror} onChange={(mirror) => setLivePrefs({ mirror })} />
  </Block>
  <Block title="Background"><BackgroundSettings /></Block></>;
}
