# Wontchange AI handoff

Active editor: ChatGPT once the owner applies Claude's patch (Claude has stopped editing). This is a cooperative protocol, not a technical lock.

Repository: nahmarbro/wontchange. Branch: chat-explore-polish. Inspect actual HEAD and main before editing. Last observed code comparison: one commit ahead, zero behind; 13 additions and 2 deletions in src/components/wontchange-v6-social.tsx. No passing CI or production deployment verified.

## Scope
- Personal photo/GIF chat backgrounds, private to each user.
- Authorized group profile photos/GIFs.
- Notes visible only in inbox; preserve existing audience permissions.
- Capsule Explore with blurred black background.
- Mobile, storage, authorization and moderation tests.
- Calling stays separate until this release is verified.

## Release gates
Preserve production data, privacy, child safety moderation, blocking, existing features and free plans. No secrets in code or handoff. Inspect existing schema and policies; test migrations in isolation. No production merge until relevant tests, CI and migration/deployment checks pass. Verify production smoke tests before one official owner announcement via existing authorized mechanism; if unavailable, save draft and report unpublished. Never bypass authentication or permissions. Coordinate other pending branches before merging.

## Return handshake
Commit changes to this branch, then update this file with active editor: ChatGPT, exact code commit SHA, changed files, completed and pending features, commands and actual test results, CI links, migration/deployment status, blockers, announcement status, and next steps. Tell owner to return to ChatGPT and request resume. Do not claim untested functionality. Do not edit after returning control. Owner must explicitly resume ChatGPT's scheduled task. No automatic cross-service messaging is configured.


## Claude update (2026-12-07)
Branch: chat-explore-polish. Base SHA inspected: 64b73f4 (CI run 47816624415 on that SHA: success for build, tests, database checks).
New code commit SHA: NONE. Claude could not push. `git push` returned 403 ("Claude doesn't have GitHub access to nahmarbro/wontchange"), and the GitHub connector returned 403 "Resource not accessible by integration" when creating a tree. Nothing was committed, so there is no new commit SHA, no CI run and no preview URL. The work is delivered as claude-chat-explore.patch (git apply against 64b73f4).

Changed files:
- src/routes/explore.tsx, src/components/ExploreCollections.tsx: capsule people cards, collections panel, selects, retry and clear buttons; readable white text on the blurred black backdrop; focus outlines.
- src/components/wontchange-v6-social.tsx: MessagesPanel gets optional threadBackground and threadTools slots plus CSS for a full-thread background with a dark scrim (bubbles keep their own solid colors).
- src/routes/_authenticated/messages.tsx: Notes removed from the main inbox; Notes and Background now live in each open conversation.
- NEW src/components/ConversationTools.tsx: compact collapsible Notes (reuses InboxNotes unchanged, so visibility rules are untouched) and Background controls (choose, change, reset).
- NEW src/lib/chat-backgrounds.ts, chat-backgrounds.functions.ts, chat-background-review.server.ts: owner-only paths, membership check through wc6_inbox, GIF frame review and still-image validation reused from Notes, moderation fails closed, rejected uploads deleted, signed URLs only.
- NEW src/lib/chat-backgrounds.sql: table and private bucket for Lovable to review and apply. NOT applied anywhere.
- NEW group profile pictures and moderator roles (src/lib/group-pictures.ts, group-pictures.functions.ts; Group panel in ConversationTools; MessagesPanel props groupAvatars and onGroupIds; messages.tsx loads signed picture URLs). Owner's rules (as the owner asked): the group's creator controls permissions and can make members moderators; creator and moderators can always change the picture; ordinary members can only while the creator leaves "Members can change the group picture" on (default on). Pictures (JPG/PNG/GIF) use the same moderation as backgrounds and show in the inbox list and conversation header.
- NEW tests: src/test/chat-backgrounds.test.ts, conversation-tools.test.tsx (backgrounds, Notes, group panel), explore-capsule.test.tsx, group-pictures.test.ts.

Implemented but UNVERIFIED (never executed): everything above. Only check run: native tsc syntax pass over the 14 changed .ts/.tsx files, 0 syntax errors. That is not a type-check, build or test run. Dependencies could not be installed (registry blocked in Claude's sandbox), so install, build, vitest, test:database, auth and storage permission checks, mobile checks, GIF playback checks and unauthorized-access tests were NOT run.

NOT implemented: calling (out of scope by instruction). Moderator roles apply to group pictures only; no other moderation powers were added.
Group pictures caveat: the group/chat tables are not in this repo (the Supabase project connected to Claude is unrelated), so the owner role cannot be derived automatically. Lovable must backfill an 'owner' row per existing group and make wc61_create_group insert one (see chat-backgrounds.sql). Until then groups have no creator: members can change the picture and nobody can manage moderators.

Migrations required: src/lib/chat-backgrounds.sql, which holds the chat background tables plus wc_group_roles, wc_group_settings, wc_group_pictures and the group-pictures bucket (via Lovable per AGENTS.md; test in an isolated project first). Until it is applied, getChatBackground errors and the UI shows no background (the layer simply does not render); choosing a picture will fail with an error. A foreign key from chat_id to the real chats table should be added by Lovable.
Known design limits: GIF backgrounds follow the Notes limits (2 MB, 512 px, 16 frames). Membership check calls wc6_inbox once per change.
Announcement: not published, no draft saved.
Ready to merge: NO.
Next steps: (1) owner grants the Claude GitHub App write access, or applies the patch locally; (2) push and read the Actions run; fix any test failures; (3) Lovable applies the SQL in an isolated project, then run auth, storage and unauthorized-access checks with test accounts; (4) Lovable backfills group owners and applies the group SQL; (5) mobile and GIF playback checks on a preview; (6) then merge decision.
