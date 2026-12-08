// React-only; uses the host app's existing client. No provider keys or service calls.
import React, { useEffect, useState } from 'react';
const EVENT = 'wc63:badge-changed';
export async function validateBadgePng(file: File) {
  if (file.type !== 'image/png') throw new Error('Choose a PNG image.');
  if (!file.size || file.size > 1024 * 1024) throw new Error('Choose a PNG no larger than 1 MB.');
  const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (![137,80,78,71,13,10,26,10].every((value, index) => bytes[index] === value))
    throw new Error('This file is not a valid PNG image.');
}
export function CustomVerificationBadge({ client, userId, fallback, initialUrl }: {
  client: any; userId: string; fallback?: React.ReactNode; initialUrl?: string;
}) {
  const [url, setUrl] = useState(initialUrl ?? '');
  useEffect(() => {
    let active = true;
    setUrl(initialUrl ?? '');
    const load = async () => {
      try {
        const row = await client.from('wc63_verification_badges').select('storage_path').eq('user_id', userId).maybeSingle();
        if (row.error) return;
        if (!row.data) { if (active) setUrl(''); return; }
        const signed = await client.storage.from('media').createSignedUrl(row.data.storage_path, 3600);
        if (active && signed.data?.signedUrl) setUrl(signed.data.signedUrl);
      } catch { /* Keep the most recent successfully loaded logo. */ }
    };
    void load();
    const timer = setInterval(load, 3300000);
    window.addEventListener(EVENT, load);
    return () => { active = false; clearInterval(timer); window.removeEventListener(EVENT, load); };
  }, [client, userId, initialUrl]);
  return url ? <img src={url} alt="Verified" className="inline-block size-full shrink-0 object-contain" onError={() => setUrl('')} /> : <>{fallback}</>;
}
export function BadgeUploadPanel({ client, currentUserId, Button = (props: React.ButtonHTMLAttributes<HTMLButtonElement>) => <button {...props} /> }: {
  client: any; currentUserId: string; Button?: React.ComponentType<React.ButtonHTMLAttributes<HTMLButtonElement>>;
}) {
  const [allowed, setAllowed] = useState(false);
  const [username, setUsername] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setAllowed(false);
    client.rpc('wc63_can_manage_badges').then((r: any) => { if (active) setAllowed(!r.error && r.data === true); });
    return () => { active = false; };
  }, [client, currentUserId]);
  if (!allowed) return null;
  return <form className="grid gap-3 border-t border-border pt-5" onSubmit={async (event) => {
    event.preventDefault(); if (!file || busy) return;
    setBusy(true); setError(''); setMessage('');
    let path = ''; let saved = false;
    try {
      await validateBadgePng(file);
      path = `${currentUserId}/wc63-badges/${crypto.randomUUID()}.png`;
      const upload = await client.storage.from('media').upload(path, file, { contentType: 'image/png', upsert: false });
      if (upload.error) throw new Error(upload.error.message);
      const result = await client.rpc('wc63_set_badge', { p_username: username.trim().replace(/^@/, '').toLowerCase(), p_path: path });
      if (result.error) throw new Error(result.error.message);
      saved = true; window.dispatchEvent(new CustomEvent(EVENT)); setMessage('Verification logo saved.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Logo could not be saved.'); }
    finally {
      if (path && !saved) await client.storage.from('media').remove([path]).catch(() => {});
      setBusy(false);
    }
  }}>
    <h3 className="font-bold">VERIFICATION LOGO</h3>
    <label className="grid gap-1">Member username (leave blank for yourself)
      <input aria-label="Badge member username" value={username} maxLength={24} onChange={e => setUsername(e.target.value)} className="rounded-md border border-input bg-background p-2 text-foreground" />
    </label>
    <label className="grid gap-1">PNG logo · up to 1 MB
      <input aria-label="PNG verification logo" type="file" accept="image/png" onChange={e => { setFile(e.target.files?.[0] ?? null); setError(''); }} />
    </label>
    <Button type="submit" disabled={!file || busy}>{busy ? 'Saving…' : 'Save PNG logo'}</Button>
    {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}
  </form>;
}
