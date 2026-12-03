<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Profile settings resolve saved backgrounds through profileExtrasQuery and manage temporary picture URLs with effect cleanup; why: refreshes retain saved previews without leaking browser resources.
- Imported from the user's WONTCHANGE zip; shop products and the "From WONTCHANGE" feed items stay static in src/lib/catalog.ts; why: no store backend yet.
- Dark black/white theme via .dark on <html>, Syne display + Space Grotesk body; why: brand look.
- Roles live in public.user_roles (admin, moderator); is_staff()/has_role() gate moderation; first signup becomes admin; why: no self-granted privileges.
- Posts, stories and profile edits are written only by server functions in src/lib/posts.functions.ts via the admin client after moderate(); clients have no insert/update grants on posts/profiles; why: moderation can't be bypassed.
- Moderation = local rules (src/lib/moderation.ts, unit-tested) then AI review (moderation.server.ts, google/gemini-3.8-flash because it reads text, images, video and audio). It fails closed: media that can't be checked waits as 'pending' for a moderator.
- Media files sit in the private `media` bucket; only owners read raw files, everyone else gets signed URLs from server functions for published posts only; why: unreviewed media must never be reachable.
- Any child_safety critical verdict or 3 serious flags in 24h pauses (suspends) the account; suspended authors' posts are hidden.
- Home Screen install is manifest-only (public/manifest.webmanifest + icons), no service worker; why: user asked for installability, not offline.
- Swearing is allowed in usernames, display names, song titles and song audio; song titles/audio may also mention nudity or bodies (local "sexual" rule skipped on [SONG TITLE] lines); songs may also use the n-word (stripped from [SONG TITLE] lines before the local slur rule, AI still blocks clearly racist songs); anything involving minors, other slurs, hate, threats, bullying and sexual images stay blocked; why: user asked for lighter rules there.
