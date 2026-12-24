// Replacement for the supplied moderation-kit.server.ts callable module.
// Import this .functions.ts file from PostCard; admin stays dynamically server-only.
import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const input = z.object({
  action: z.enum(['delete_post', 'delete_account', 'ban_account', 'unban_account']),
  targetId: z.string().min(1).max(200),
  reason: z.string().trim().min(1).max(500),
  confirmation: z.string(),
});
export type ModerationResult = { deleted: boolean; ok?: boolean; banned?: boolean; unbanned?: boolean; warning?: string; error?: string };
/** Keeps the supplied account-audio cleanup unchanged. */
async function removeKitAudio(adminClient: any, userId: string) {
  const removeFolder = async (bucket: string, prefix: string) => {
    let offset = 0;
    const paths: string[] = [];
    for (;;) {
      const { data, error } = await adminClient.storage.from(bucket).list(prefix, { limit: 100, offset, sortBy: { column: 'name', order: 'asc' } });
      if (error) throw error;
      for (const object of data ?? []) if (object.id) paths.push(`${prefix}/${object.name}`);
      if ((data ?? []).length < 100) break;
      offset += 100;
    }
    for (let i = 0; i < paths.length; i += 100) {
      const { error } = await adminClient.storage.from(bucket).remove(paths.slice(i, i + 100));
      if (error) throw error;
    }
  };
  await removeFolder('wc3-music', userId);
  await removeFolder('track-covers', userId);
  let offset = 0;
  for (;;) {
    const { data, error } = await adminClient.from('wc3_members').select('chat_id').eq('user_id', userId).order('chat_id').range(offset, offset + 99);
    if (error) throw error;
    for (const row of data ?? []) await removeFolder('wc3-voice', `${row.chat_id}/${userId}`);
    if ((data ?? []).length < 100) break;
    offset += 100;
  }
  let start = 0;
  for (;;) {
    const { data, error } = await adminClient.from('wc3_messages').select('voice_path').eq('sender_id', userId).not('voice_path', 'is', null).order('id').range(start, start + 99);
    if (error) throw error;
    const paths = (data ?? []).map((x: any) => x.voice_path).filter(Boolean);
    if (paths.length) { const { error: e } = await adminClient.storage.from('wc3-voice').remove(paths); if (e) throw e; }
    if ((data ?? []).length < 100) break;
    start += 100;
  }
}
export const wc3Moderate = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => input.parse(d))
  .handler(async ({ data, context }): Promise<ModerationResult> => {
    const { action, targetId, reason, confirmation } = data;
    const required = action === 'ban_account' ? 'BAN' : action === 'unban_account' ? 'UNBAN' : 'DELETE';
    if (confirmation !== required) return { deleted: false, error: `Add a reason and type ${required}` };
    const caller = context.supabase as any;
    const { error: inactive } = await caller.rpc('wc3_assert_active_user');
    if (inactive) return { deleted: false, error: 'Account access unavailable. Check the ban and upgrade setup.' };
    const { data: role, error: roleError } = await caller.rpc('wc3_my_role');
    if (roleError || !['owner', 'admin', 'moderator'].includes(role)) return { deleted: false, error: 'Staff role required' };
    if (action === 'delete_post') {
      // Preserve the original post visibility/mapping, deletion, and audit RPC.
      const { error } = await caller.rpc('wc3_delete_post', { p_id: targetId, p_reason: reason });
      return error ? { deleted: false, error: error.message } : { deleted: true };
    }
    if (!UUID.test(targetId)) return { deleted: false, error: 'Invalid account ID' };
    if (action === 'ban_account' || action === 'unban_account') {
      const { data: allowed, error: denied } = await caller.rpc('wc3_can_moderate_account', { p_target: targetId });
      if (denied || allowed !== true) return { deleted: false, error: 'Cannot moderate this account' };
      // Only load privileged credentials AFTER signed-in database authorization.
      const db = (await import('@/integrations/supabase/client.server')).supabaseAdmin;
      const { data: stillAllowed, error: recheck } = await caller.rpc('wc3_can_moderate_account', { p_target: targetId });
      if (recheck || stillAllowed !== true) return { deleted: false, error: 'Staff access changed' };
      const { error } = await db.auth.admin.updateUserById(targetId, { ban_duration: action === 'ban_account' ? '876000h' : 'none' });
      if (error) return { deleted: false, error: 'Ban change could not be saved. Please try again.' };
      await (db as any).rpc('wc92_add', { p_actor: context.userId, p_action: action, p_about: targetId, p_detail: reason }).then(undefined, () => undefined);
      return { deleted: false, ok: true, ...(action === 'ban_account' ? { banned: true } : { unbanned: true }) };
    }
    // Original queued account deletion and cleanup, preserved.
    const { data: job, error } = await caller.rpc('wc3_request_account_delete', { p_target: targetId, p_reason: reason });
    if (error) return { deleted: false, error: error.message };
    const db = (await import('@/integrations/supabase/client.server')).supabaseAdmin;
    const mark = async (state: string) => {
      const { error: e } = await (db as any).from('wc3_deletion_jobs').update({ state }).eq('id', job);
      if (e) throw new Error('Deletion status could not be saved');
    };
    try {
      const { data: roleNow, error: recheck } = await caller.rpc('wc3_role');
      if (recheck || !['owner', 'admin', 'moderator'].includes(roleNow)) throw new Error('Staff access changed');
      await removeKitAudio(db, targetId);
      const { error: deletionError } = await db.auth.admin.deleteUser(targetId);
      if (deletionError) throw deletionError;
      try { await mark('complete'); }
      catch { return { deleted: true, warning: 'Account deleted; deletion job status needs attention' }; }
      return { deleted: true };
    } catch {
      try { await mark('failed'); } catch { /* owner can inspect the job */ }
      return { deleted: false, error: 'Deletion did not finish. Check the job and existing account file cleanup before retrying.' };
    }
  });
