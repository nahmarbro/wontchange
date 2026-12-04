/** WONTCHANGE v3: React only. No global CSS or app-layout changes.
 * Pass your existing signed-in Supabase client, profile labels and Button.
 * These controls appear ONLY where you explicitly mount them.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
// Uses the official supabase-js v2 API; supplied by YOUR app, not imported here.
export type Client = any;
export type Person = { id: string; label: string };
export type Track = { id: string; title: string; artist: string; storage_path: string };
type Chat = { id: string; kind: string; title: string };
type Message = { id: string; sender_id: string | null; body: string; voice_path: string | null; created_at: string };
export type ButtonComponent = React.ComponentType<React.ButtonHTMLAttributes<HTMLButtonElement>>;
const NativeButton: ButtonComponent = props => <button {...props} />;
const fail = (error: any) => { if (error) throw new Error(error.message ?? 'Please try again'); };
const EMOJI = ['\u{1F600}', '\u{1F602}', '❤️', '\u{1F525}', '\u{1F44F}', '\u{1F62D}', '\u{1F60D}', '\u{1F44D}'];

function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = async (task: () => Promise<void>) => {
    setBusy(true); setError('');
    try { await task(); } catch (e) { setError(e instanceof Error ? e.message : 'Please try again'); }
    finally { setBusy(false); }
  };
  return { busy, error, run };
}
function ErrorLine({ text }: { text: string }) {
  return text ? <p role="alert">{text}</p> : null;
}
export function LibraryAudio({ client, bucket, path }: { client: Client; bucket: string; path: string }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const { data, error: e } = await client.storage.from(bucket).createSignedUrl(path, 3600);
        fail(e); if (active) { setUrl(data.signedUrl); setError(''); }
      } catch { if (active) setError('Audio unavailable'); }
    };
    setUrl(''); void load();
    const timer = setInterval(() => void load(), 3300000);
    return () => { active = false; clearInterval(timer); };
  }, [client, bucket, path]);
  return <><ErrorLine text={error} />{url && <audio controls preload="none" src={url} aria-label="Play audio" />}</>;
}
/** Mount in your existing Add Music slot; onSelect saves to YOUR old music field.
 * With postId it also saves the selection to wc3_post_music, without altering
 * your original post table. Library includes user uploads, not licensed catalogs.
 */
export function MusicSelection({ client, currentUserId, postId, onSelect, Button = NativeButton }: {
  client: Client; currentUserId: string; postId?: string;
  onSelect?: (track: Track | null) => Promise<void> | void; Button?: ButtonComponent;
}) {
  const [tracks, setTracks] = useState<Track[]>([]);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [rights, setRights] = useState(false);
  const [offset, setOffset] = useState(0);
  const [more, setMore] = useState(false);
  const { busy, error, run } = useAction();
  const load = async (start = 0) => {
    const term = query.trim().replace(/[%_\\]/g, '');
    let q = client.from('wc3_tracks').select('id,title,artist,storage_path').order('created_at', { ascending: false }).range(start, start + 49);
    if (term) q = q.ilike('title', `%${term}%`);
    const { data, error: e } = await q; fail(e);
    setTracks(prev => start ? [...prev, ...(data ?? [])] : data ?? []);
    setOffset(start); setMore((data ?? []).length === 50);
  };
  useEffect(() => { void run(() => load()); }, [client]);
  useEffect(() => {
    let active = true;
    if (!postId) return;
    client.from('wc3_post_music').select('track_id').eq('post_id', postId).maybeSingle().then(({ data, error: e }: any) => {
      if (active && !e) setSelected(data?.track_id ?? '');
    });
    return () => { active = false; };
  }, [client, postId]);
  const choose = async (track: Track | null) => {
    if (postId) {
      const result = track
        ? await client.from('wc3_post_music').upsert({ post_id: postId, track_id: track.id })
        : await client.from('wc3_post_music').delete().eq('post_id', postId);
      fail(result.error);
    }
    await onSelect?.(track); setSelected(track?.id ?? '');
  };
  const upload = async () => {
    if (!file || !rights || !title.trim()) throw new Error('Add a title, choose audio, and confirm you have permission');
    if (file.size > 20 * 1024 * 1024 || !file.type.startsWith('audio/')) throw new Error('Choose an audio file up to 20 MB');
    const path = `${currentUserId}/${crypto.randomUUID()}`;
    const { error: e } = await client.storage.from('wc3-music').upload(path, file, { contentType: file.type, upsert: false }); fail(e);
    const { error: saveError } = await client.from('wc3_tracks').insert({ uploader_id: currentUserId, title: title.trim(), artist: artist.trim(), storage_path: path, rights_confirmed: true });
    if (saveError) { await client.storage.from('wc3-music').remove([path]); fail(saveError); }
    setFile(null); setTitle(''); setArtist(''); setRights(false); await load();
  };
  return <section aria-label="Music library">
    <form onSubmit={e => { e.preventDefault(); void run(() => load()); }}>
      <label>Search music <input value={query} onChange={e => setQuery(e.target.value)} maxLength={120} /></label>
      <Button type="submit" disabled={busy}>Search</Button>
    </form>
    <ErrorLine text={error} />
    {!tracks.length && <p>No music found.</p>}
    <ul>{tracks.map(track => <li key={track.id}>
      <span>{track.title}{track.artist ? ` — ${track.artist}` : ''}</span>
      <LibraryAudio client={client} bucket="wc3-music" path={track.storage_path} />
      <Button type="button" aria-pressed={selected === track.id} disabled={busy} onClick={() => void run(() => choose(track))}>
        {selected === track.id ? 'Selected' : 'Use track'}
      </Button>
    </li>)}</ul>
    {more && <Button type="button" disabled={busy} onClick={() => void run(() => load(offset + 50))}>More music</Button>}
    {selected && <Button type="button" disabled={busy} onClick={() => void run(() => choose(null))}>Remove music</Button>}
    <details><summary>Add music</summary>
      <form onSubmit={e => { e.preventDefault(); void run(upload); }}>
        <label>Title <input required value={title} maxLength={120} onChange={e => setTitle(e.target.value)} /></label>
        <label>Artist <input value={artist} maxLength={120} onChange={e => setArtist(e.target.value)} /></label>
        <label>Audio <input type="file" accept="audio/*" onChange={e => setFile(e.target.files?.[0] ?? null)} /></label>
        <label><input type="checkbox" checked={rights} onChange={e => setRights(e.target.checked)} />I have permission to share this audio.</label>
        <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Add to library'}</Button>
      </form>
    </details>
  </section>;
}
/** Mount below an outfit or photo. One editable 1–10 rating per account. */
export function OutfitRating({ client, currentUserId, postId, Button = NativeButton }: {
  client: Client; currentUserId: string; postId: string; Button?: ButtonComponent;
}) {
  const [score, setScore] = useState(5);
  const [average, setAverage] = useState<number | null>(null);
  const [count, setCount] = useState(0);
  const [saved, setSaved] = useState<number | null>(null);
  const { busy, error, run } = useAction();
  const load = async () => {
    // Page through all scores, never silently average only the API's first page.
    let start = 0; let total = 0; let n = 0; let mine: number | null = null;
    for (;;) {
      const { data, error: e } = await client.from('wc3_ratings').select('user_id,score').eq('post_id', postId).order('user_id').range(start, start + 499); fail(e);
      for (const row of data ?? []) { total += row.score; n++; if (row.user_id === currentUserId) mine = row.score; }
      if ((data ?? []).length < 500) break; start += 500;
    }
    setCount(n); setAverage(n ? total / n : null); setSaved(mine); if (mine !== null) setScore(mine);
  };
  useEffect(() => { void run(load); }, [client, postId, currentUserId]);
  return <form aria-label="Outfit rating" onSubmit={e => { e.preventDefault(); void run(async () => {
    const { error: e } = await client.from('wc3_ratings').upsert({ post_id: postId, user_id: currentUserId, score, updated_at: new Date().toISOString() }); fail(e); await load();
  }); }}>
    <p>{average === null ? 'Not rated yet' : `${average.toFixed(1)}/10 · ${count} ratings`}</p>
    <label>Your rating <input type="range" min={1} max={10} step={1} value={score} onChange={e => setScore(Number(e.target.value))} /></label>
    <output>{score}/10</output>
    <Button type="submit" disabled={busy}>{saved === null ? 'Rate' : 'Update rating'}</Button>
    {saved !== null && <Button type="button" disabled={busy} onClick={() => void run(async () => {
      const { error: e } = await client.from('wc3_ratings').delete().eq('post_id', postId).eq('user_id', currentUserId); fail(e); await load();
    })}>Remove rating</Button>}
    <ErrorLine text={error} />
  </form>;
}
/** Small mountable message button; no fixed positioning or page overrides. */
export function MessageSpot({ client, currentUserId, people, initialRecipientId, Button = NativeButton }: {
  client: Client; currentUserId: string; people: Person[]; initialRecipientId?: string; Button?: ButtonComponent;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <Button type="button" title="Messages" aria-label="Open messages" aria-expanded={open} onClick={() => setOpen(v => !v)}>✉</Button>
    {open && <MessagesPanel client={client} currentUserId={currentUserId} people={people}
      {...(initialRecipientId ? { initialRecipientId } : {})} Button={Button} onClose={() => setOpen(false)} />}
  </>;
}
export function MessagesPanel({ client, currentUserId, people, initialRecipientId, onClose, Button = NativeButton }: {
  client: Client; currentUserId: string; people: Person[]; initialRecipientId?: string;
  onClose: () => void; Button?: ButtonComponent;
}) {
  const [chats, setChats] = useState<Chat[]>([]);
  const [chatId, setChatId] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<string[]>(initialRecipientId ? [initialRecipientId] : []);
  const [group, setGroup] = useState(false);
  const [title, setTitle] = useState('');
  const [mutual, setMutual] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [voice, setVoice] = useState<{ blob: Blob; seconds: number; url: string } | null>(null);
  const [older, setOlder] = useState(false);
  const [pollError, setPollError] = useState('');
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const active = useRef(true);
  const opening = useRef(false);
  const historyLoaded = useRef(false);
  const { busy, error, run } = useAction();
  const label = (id: string | null) => id === currentUserId ? 'You' : people.find(p => p.id === id)?.label ?? 'Member';
  const refreshChats = useCallback(async () => {
    const [{ data, error: e }, { data: members, error: m }] = await Promise.all([
      client.from('wc3_chats').select('id,kind,title').order('created_at', { ascending: false }),
      client.from('wc3_members').select('chat_id,user_id'),
    ]); fail(e); fail(m); setChats(data ?? []);
    const names: Record<string, string> = {};
    for (const c of data ?? []) {
      const other = (members ?? []).find((x: any) => x.chat_id === c.id && x.user_id !== currentUserId);
      names[c.id] = c.kind === 'group' ? c.title : people.find(p => p.id === other?.user_id)?.label ?? 'Direct message';
    }
    setLabels(names);
  }, [client, currentUserId, people]);
  useEffect(() => {
    void run(async () => {
      await refreshChats();
      const [a, b] = await Promise.all([
        client.from('user_follows').select('following_id').eq('follower_id', currentUserId),
        client.from('user_follows').select('follower_id').eq('following_id', currentUserId),
      ]); fail(a.error); fail(b.error);
      setMutual((a.data ?? []).map((x: any) => x.following_id).filter((id: string) => (b.data ?? []).some((x: any) => x.follower_id === id)));
    });
  }, [refreshChats]);
  useEffect(() => {
    let alive = true; setMessages([]); setOlder(false); historyLoaded.current = false;
    if (!chatId) return;
    const refresh = async () => {
      if (opening.current) return;
      try {
        const { data, error: e } = await client.from('wc3_messages').select('id,sender_id,body,voice_path,created_at').eq('chat_id', chatId)
          .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(100); fail(e);
        if (alive) { setMessages(prev => {
          const incoming: Message[] = [...(data ?? [])].reverse();
          const first = incoming[0];
          const earlier = incoming.length === 100 && first ? prev.filter(x => x.created_at < first.created_at || (x.created_at === first.created_at && x.id < first.id)) : [];
          return [...earlier, ...incoming];
        }); if (!historyLoaded.current) setOlder((data ?? []).length === 100); setPollError(''); }
        const { error: readError } = await client.rpc('wc3_mark_read', { p_chat: chatId }); fail(readError);
      } catch (e) { if (alive) setPollError(e instanceof Error ? e.message : 'Messages could not be loaded'); }
    };
    void refresh(); const timer = setInterval(() => void refresh(), 5000);
    return () => { alive = false; clearInterval(timer); };
  }, [client, chatId]);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; if (recorder.current && recorder.current.state !== 'inactive') recorder.current.stop(); stream.current?.getTracks().forEach(t => t.stop()); if (stopTimer.current) clearTimeout(stopTimer.current); };
  }, []);
  useEffect(() => () => { if (voice) URL.revokeObjectURL(voice.url); }, [voice]);
  const discardVoice = () => { setVoice(null); };
  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('Voice recording is unavailable in this browser');
    const s = await navigator.mediaDevices.getUserMedia({ audio: true }); stream.current = s;
    if (!active.current) { s.getTracks().forEach(t => t.stop()); return; }
    const mime = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find(x => MediaRecorder.isTypeSupported(x));
    const r = new MediaRecorder(s, mime ? { mimeType: mime } : {}); recorder.current = r;
    const chunks: BlobPart[] = []; const started = Date.now();
    r.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
    r.onstop = () => {
      s.getTracks().forEach(t => t.stop()); if (stopTimer.current) clearTimeout(stopTimer.current);
      const blob = new Blob(chunks, { type: r.mimeType.split(';')[0] ?? 'audio/webm' });
      if (active.current) { setRecording(false); setVoice({ blob, seconds: Math.min(60, Math.max(0.1, (Date.now() - started) / 1000)), url: URL.createObjectURL(blob) }); }
    };
    r.start(); setRecording(true); stopTimer.current = setTimeout(() => { if (r.state !== 'inactive') r.stop(); }, 60000);
  };
  const sendVoice = async () => {
    if (!voice || !chatId) return;
    if (voice.blob.size > 10 * 1024 * 1024) throw new Error('Voice recording is too large');
    const path = `${chatId}/${currentUserId}/${crypto.randomUUID()}`;
    const { error: uploadError } = await client.storage.from('wc3-voice').upload(path, voice.blob, { contentType: voice.blob.type }); fail(uploadError);
    const { error: e } = await client.rpc('wc3_send', { p_chat: chatId, p_voice: path, p_seconds: voice.seconds });
    if (e) { await client.storage.from('wc3-voice').remove([path]); fail(e); } discardVoice();
  };
  const switchChat = (id: string) => { if (recording || voice) return; setChatId(id); setDraft(''); };
  return <section aria-label="Messages">
    <header><h2>Messages</h2><Button type="button" aria-label="Close messages" onClick={onClose}>×</Button></header>
    <ErrorLine text={error || pollError} />
    <nav aria-label="Conversations">{chats.map(c => <Button type="button" key={c.id} aria-pressed={chatId === c.id} disabled={recording || Boolean(voice)} onClick={() => switchChat(c.id)}>{labels[c.id] ?? 'Chat'}</Button>)}</nav>
    <details><summary>New conversation</summary><form onSubmit={e => { e.preventDefault(); void run(async () => {
      const { data, error: e } = await client.rpc('wc3_create_chat', { p_users: selected, p_title: group ? title.trim() : '' }); fail(e);
      await refreshChats(); switchChat(data); setSelected([]); setTitle('');
    }); }}>
      <label><input type="checkbox" checked={group} onChange={e => { setGroup(e.target.checked); setSelected([]); }} />Group chat</label>
      {group && <label>Group name <input required value={title} maxLength={80} onChange={e => setTitle(e.target.value)} /></label>}
      <fieldset><legend>{group ? 'Mutual friends' : 'Account'}</legend>
        {people.filter(p => p.id !== currentUserId && (!group || mutual.includes(p.id))).map(p => <label key={p.id}>
          <input type={group ? 'checkbox' : 'radio'} name="recipient" checked={selected.includes(p.id)} onChange={e => setSelected(prev => group ? (e.target.checked ? [...prev, p.id] : prev.filter(id => id !== p.id)) : [p.id])} />{p.label}
        </label>)}
      </fieldset>
      <Button type="submit" disabled={busy || !selected.length || recording || Boolean(voice)}>Create chat</Button>
    </form></details>
    {chatId ? <>
      <h3>{labels[chatId] ?? 'Conversation'}</h3>
      {older && messages[0] && <Button type="button" disabled={busy} onClick={() => void run(async () => {
        const first = messages[0]; if (!first) return;
        opening.current = true;
        try {
          const { data, error: e } = await client.from('wc3_messages').select('id,sender_id,body,voice_path,created_at').eq('chat_id', chatId)
            .or(`created_at.lt.${first.created_at},and(created_at.eq.${first.created_at},id.lt.${first.id})`)
            .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(100); fail(e);
          setMessages(prev => [...(data ?? []).reverse(), ...prev]); historyLoaded.current = true; setOlder((data ?? []).length === 100);
        } finally { opening.current = false; }
      })}>Earlier messages</Button>}
      <ol aria-label="Chat messages">{messages.map(m => <li key={m.id}>
        <strong>{label(m.sender_id)}</strong> <time dateTime={m.created_at}>{new Date(m.created_at).toLocaleString()}</time>
        {m.voice_path ? <LibraryAudio client={client} bucket="wc3-voice" path={m.voice_path} /> : <p>{m.body}</p>}
      </li>)}</ol>
      {!messages.length && <p>No messages yet.</p>}
      <form onSubmit={e => { e.preventDefault(); void run(async () => {
        const { error: e } = await client.rpc('wc3_send', { p_chat: chatId, p_body: draft.trim() }); fail(e); setDraft('');
      }); }}>
        <label>Message <textarea value={draft} maxLength={1000} onChange={e => setDraft(e.target.value)} /></label>
        <Button type="button" aria-label="Choose emoticon" aria-expanded={emojiOpen} onClick={() => setEmojiOpen(v => !v)}>☺</Button>
        {emojiOpen && <div role="group" aria-label="Emoticons">{EMOJI.map(x => <Button key={x} type="button" aria-label={`Add ${x}`} onClick={() => setDraft(v => (v + x).slice(0, 1000))}>{x}</Button>)}</div>}
        <Button type="submit" disabled={busy || !draft.trim()}>Send</Button>
        <Button type="button" aria-label={recording ? 'Stop recording' : 'Record voice message'} disabled={busy || Boolean(voice)} onClick={() => {
          if (recording) { if (recorder.current?.state !== 'inactive') recorder.current?.stop(); }
          else void run(startRecording);
        }}>{recording ? '■ Stop' : '● Voice'}</Button>
      </form>
      {voice && <div><audio controls src={voice.url} aria-label="Preview voice message" />
        <Button type="button" disabled={busy} onClick={() => void run(sendVoice)}>Send voice</Button>
        <Button type="button" disabled={busy} onClick={discardVoice}>Discard</Button>
      </div>}
      <Button type="button" disabled={busy || recording || Boolean(voice)} onClick={() => void run(async () => {
        const { error: e } = await client.rpc('wc3_leave', { p_chat: chatId }); fail(e); setChatId(''); await refreshChats();
      })}>Leave chat</Button>
    </> : <p>Select a conversation.</p>}
  </section>;
}
/** Mount in your EXISTING post/account menu. Database checks roles; showing or
 * hiding this button is never authorization. `moderate` runs your server-only
 * moderation handler (createServerFn), never an admin key in the browser.
 */
export type ModeratePayload = { action: 'delete_post' | 'delete_account'; targetId: string; reason: string; confirmation: string };
export type ModerateResult = { deleted: boolean; warning?: string; error?: string };
export function ModerationDelete({ client, moderate, targetId, targetKind, onDeleted, Button = NativeButton }: {
  client: Client; moderate: (payload: ModeratePayload) => Promise<ModerateResult>; targetId: string; targetKind: 'post' | 'account';
  onDeleted?: () => void; Button?: ButtonComponent;
}) {
  const [role, setRole] = useState('');
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [done, setDone] = useState(false);
  const [warning, setWarning] = useState('');
  const { busy, error, run } = useAction();
  useEffect(() => { let active = true; client.rpc('wc3_role').then(({ data, error: e }: any) => { if (active && !e) setRole(data ?? ''); }); return () => { active = false; }; }, [client]);
  if (!['owner', 'moderator'].includes(role)) return null;
  if (done) return <p role="status">Deleted.{warning ? ` ${warning}` : ''}</p>;
  return <>
    <Button type="button" title={`Delete ${targetKind}`} aria-label={`Delete ${targetKind}`} onClick={() => setOpen(v => !v)}>⌫</Button>
    {open && <form aria-label={`Confirm ${targetKind} deletion`} onSubmit={e => { e.preventDefault(); void run(async () => {
      const result = await moderate({ action: `delete_${targetKind}`, targetId, reason, confirmation });
      if (!result?.deleted) throw new Error(result?.error ?? 'Deletion did not finish');
      setDone(true); setWarning(result.warning ?? ''); onDeleted?.();
    }); }}>
      <p>Delete this {targetKind} permanently?</p>
      <label>Reason <textarea required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
      <label>Type DELETE <input value={confirmation} onChange={e => setConfirmation(e.target.value)} /></label>
      <Button type="submit" disabled={busy || confirmation !== 'DELETE' || !reason.trim()}>{busy ? 'Deleting…' : 'Delete permanently'}</Button>
      <Button type="button" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
      <ErrorLine text={error} />
    </form>}
  </>;
}
