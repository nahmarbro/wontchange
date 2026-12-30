# Wontchange AI handoff

Active editor: ChatGPT (Claude has stopped editing; control returned by the owner). This is a cooperative protocol, not a technical lock.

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
Branch: chat-explore-polish. Base: 64b73f4. Code commit SHA: 6c6f40fe9694e1492834671db629037b82fee66a (pushed after the owner installed the Claude GitHub App).
CI: https://github.com/nahmarbro/wontchange/actions/runs/47851271523 on 6c6f40f: success. Install, build, vitest (22 files, 71 tests passed, includes the 4 new test files) and isolated database checks all passed.
Latest CI: https://github.com/nahmarbro/wontchange/actions/runs/47855707800 on 66e318a: success, vitest 23 files / 81 tests. New src/test/chat-access.test.ts (10 tests) runs the real server-function code against an in-memory stand-in database and proves: creator/moderator/member picture rights and the member-permission switch, strangers and direct chats refused (and their uploads deleted), nobody can use or delete another person's file, only the creator manages moderators/permissions (never the creator or a non-member), the member list is creator-only, picture links only for your own groups, backgrounds private per person, replacing deletes the old file, suspended accounts blocked, unreviewable media rejected.
Still NOT covered by any test: real Supabase Auth/Storage/RLS behaviour, mobile layout in a real browser, real GIF playback, and the existing group-invitation flow end to end. These need a preview deploy with throwaway accounts.
Not verified: Claude's sandbox could not install dependencies, so nothing ran locally. No browser, mobile, GIF playback, Supabase auth/storage permission or unauthorized-access test has run. No preview URL. CI uses mocked clients, not a real database.

Changed files (16):
- src/routes/explore.tsx, src/components/ExploreCollections.tsx: capsule people cards, collections panel, selects and buttons; readable white text on the blurred black backdrop.
- src/components/wontchange-v6-social.tsx: MessagesPanel slots threadBackground, threadTools(chatId, kind), props groupAvatars and onGroupIds, thread background CSS with a dark scrim.
- src/routes/_authenticated/messages.tsx: Notes removed from the main inbox; wires backgrounds, tools and group pictures.
- NEW src/components/ConversationTools.tsx: collapsible Notes (InboxNotes unchanged, so audience rules are untouched), Background controls, Group panel.
- NEW src/lib/chat-backgrounds.ts, chat-backgrounds.functions.ts, chat-background-review.server.ts: private per-user backgrounds; membership via wc6_inbox; GIF frame review; fail-closed moderation; rejected uploads deleted; signed URLs.
- NEW src/lib/group-pictures.ts, group-pictures.functions.ts: group pictures with roles. Creator controls permissions and can make members moderators; creator and moderators can always change the picture; ordinary members only while "Members can change the group picture" is on (default on).
- NEW src/lib/chat-backgrounds.sql: tables, buckets and policies. APPLIED to production (project ozkmtafvxpzgdwrmhyrc) on 2026-12-07 with the owner's approval, as migration wc_chat_backgrounds_and_group_pictures.
- NEW tests: chat-backgrounds.test.ts, conversation-tools.test.tsx, explore-capsule.test.tsx, group-pictures.test.ts.

Migrations required (blocking for backgrounds and group pictures): apply src/lib/chat-backgrounds.sql to the owner's Supabase project (ozkmtafvxpzgdwrmhyrc, "wontchange"; the Cloudflare Worker's SUPABASE_URL points there). The owner deploys on Cloudflare and does not use Lovable, so the AGENTS.md Lovable rule does not apply (still do not hand-edit drizzle/ or supabase/migrations/). APPLIED on 2026-12-07 with the owner's explicit approval via Supabase migration wc_chat_backgrounds_and_group_pictures (additive only: 4 new tables, 2 new private buckets, 2 upload policies; no existing table, row or policy changed). Before applying, Claude only read the schema. Production check after applying: all 4 tables have RLS on, 0 grants to anon/authenticated, 0 rows; both buckets private with a 2 MB limit; only the two INSERT upload policies exist. The Supabase security advisor lists the 4 new tables as INFO 'RLS enabled, no policy', which is intentional (service-role-only access through server functions, same as the existing wc3_deletion_jobs). Pre-existing advisor warnings (SECURITY DEFINER functions callable by anon/authenticated, leaked-password protection off) were not touched by Claude. Live-schema findings: wc3_chats.creator_id is the group creator, so the Group panel derives the owner from it and no backfill or owner rows are needed (moderators are in wc_group_roles; "members can change the picture" is in wc_group_settings, default on); wc6_inbox() returns kind and member_ids as the code assumes; none of the new tables existed yet; the existing note-photos bucket and note_photo_upload policy match the pattern used. The tables now exist, but the new code is not deployed to production until this branch is merged and deployed, so no end-to-end test against production has run. GIF limits follow Notes (2 MB, 512 px, 16 frames).
SQL test (scratch Postgres 16 with stand-in profiles, wc3_chats and storage tables, NOT the real project): applies cleanly; 36 checks passed: authenticated and anon cannot read or write any new table; uploads allowed only into the uploader's own folder with .jpg/.png/.gif names (other folders, .svg, traversal and anonymous uploads refused); no client read access to stored objects; path and owner-folder constraints, unknown-chat foreign key, one-row-per-user-and-chat key, moderator-only role check and member-permission default all behave; deleting a chat cascades to all four tables. Not tested: real Supabase Auth and Storage, server functions against a real database, existing RLS policies on wc3_chats.
Remaining: apply the SQL to a test copy, then production; run auth, storage and unauthorized-access checks with isolated test accounts; mobile and GIF playback checks on a preview; confirm existing messaging and group invitations still work end to end. Calling is not started (separate update).
Announcement: not published, no draft saved.
Ready to merge: NO. CI is green but the new features have not run against a real database, and the SQL is unapplied.
Next steps for ChatGPT: review against current HEAD, coordinate applying the SQL to the right Supabase project, run the isolated smoke tests, then decide on merge.

Note: the owner deploys on Cloudflare and does not use Lovable. Claude has not merged anything. Do not merge until the SQL is applied and tested and the real-world checks below pass.

## Merged to main (2026-12-07)
Owner approved the merge. main was brought to 5818f47 (earlier PR #44 had merged 3401ce3); CI, Cloudflare Workers Build and deploy passed (24 files / 87 tests). Since 3401ce3: Notes restored on the main inbox and removed from conversations (owner request); Pinterest-style masonry home feed; free Cloudflare Workers AI image-review fallback (llama-4-scout, fails closed) for chat backgrounds and group pictures only. Owner reported the live Worker had no AI binding, so the fallback could not run: the binding is now also declared in wrangler.json (name AI). If it still fails, add a Workers AI binding named AI in the Cloudflare dashboard (Worker > Settings > Bindings). No announcement published. Calling not implemented. Not verified by Claude: GIF playback, mobile layout, group invites end to end, Workers AI free-quota behaviour.

## Claude update: feature build-out (2026-12-07, later)
Active editor: Claude, then back to ChatGPT. main is at 3c09175 (fast-forwarded; CI build-and-test 36 files / 172 tests passed; Cloudflare deploy passed). Owner approved merging and applying migrations. Free plans only; no paid services; calling still NOT implemented; no announcement published; no production smoke test has run, so nothing here is "verified live".

Shipped (each: SQL tested on scratch Postgres 16 first, then applied to production project ozkmtafvxpzgdwrmhyrc via Supabase migration, SQL recorded under src/lib/*.sql, UI + vitest tests, CI, fast-forward to main):
- Reactions and replies on chat messages (message-reactions.sql; 6 emoji, max 4 per person per message; reply to a message within 2 minutes).
- Group polls (group-polls.sql, group-polls.functions.ts): 2-6 options, 5 open per chat, close by poll creator, group creator or moderator. Text is safety-checked server-side, fail closed.
- Fit of the week (fit-ranking.sql, fit-wins.sql, fit.ts, fit.functions.ts, routes/fit.tsx): needs 3+ ratings from others; permanent dated wins with a per-win coloured crown (FitCrown.tsx). Lookups are shared between visitors (memoFor) to save database connections.
- Staff tags OWNER / CO-OWNER / MODERATOR on profiles only, colour chosen by the staff member (staff-roles.sql, staff-tag-colors.sql, StaffRoleBadge.tsx). Mapping used: mar owner, change co-owner (admin), yutta/mir/ihatepatchy moderators. Owner confirmed change is the co-owner.
- Speed: 60s feed cache, lazy video loading, shared 5-minute role cache (role-cache.ts), card footers mount only near the viewport (NearViewport.tsx).
- Chat settings: one "Chat settings" button with Background / Group / Polls / Events sections (ConversationTools.tsx).
- Pinned messages, up to 3 per chat (pinned-messages.sql): creator/moderators in groups, either person in direct chats; banner above the thread.
- Group events with going/maybe/can't RSVPs and a next-event banner (group-events.sql, group-events.functions.ts); 5 upcoming per chat; creator/group creator/moderator can cancel.
- Challenges (src/lib/challenges.ts, routes/challenges.tsx): a daily and a weekly hashtag prompt worked out from the UTC date; no database. Entries are posts with the hashtag.
- Boards (boards-and-profile-style.sql, boards.functions.ts, SaveToBoard.tsx, routes/boards.tsx): private named boards, 20 per person, 200 posts each; SAVE button on posts; board names safety-checked.
- Profile mood, now playing, accent colour and posts layout (same SQL file, profile-style.functions.ts, ProfileStyle.tsx); public read, own-row writes through a checked function; text safety-checked.
- Sign-in page layout and header sign-out alignment fixes.
Routes /challenges and /boards were added to src/routeTree.gen.ts by hand (generated file is committed).

Not verified: all of the above ran only against mocks in CI and a scratch database; nothing was exercised in a browser, on a phone, or with real accounts. The Supabase free plan had connection-slot exhaustion (53300) during busy moments; code now makes fewer requests, but if it recurs the options are waiting or a paid plan (owner chose to stay free). Safety and moderation checks were not weakened anywhere.
Next steps for ChatGPT: review against HEAD, run isolated-account smoke tests (chat reactions/polls/pins/events, boards save, profile style, challenges page), then decide on any announcement. Owner must explicitly resume ChatGPT.

## Claude update: push notifications and Settings menu (2026-12-07)
Settings is now a menu list (Your account / How you use WONTCHANGE / Explore, with search) in src/routes/_authenticated/settings.tsx; each row opens its own screen; the old profile, colors, posts, music and account content is unchanged inside them. New Notifications screen: src/components/NotificationSettings.tsx.
Push design (all free): browser service worker public/sw.js; devices and prefs in wc65_push_subscriptions / wc65_push_prefs (src/lib/push-notifications.sql, applied); VAPID keys and the trigger secret live in Supabase Vault, read only by the service role via wc65_push_config() (src/lib/push-config.sql, applied; the keys were generated inside the edge function, never shown in chat or code); edge function push-notify (edge-functions/push-notify/index.ts, deployed with verify_jwt=false, authenticates the database with the vault secret; GET ?key=1 returns the public key); pg_net installed; AFTER INSERT triggers on wc3_messages and posts (src/lib/push-triggers.sql, applied) send pushes. Every trigger step is wrapped so a failure can never block messaging or posting (scratch-tested, including a broken sender). Messages: recipients are other chat members who turned messages on and did not block/get blocked; the push never contains message text. Posts: followers who turned posts on, published normal posts only (not announcements/stories).
Tested: scratch Postgres (permissions, limits, recipient filtering, blocked users, prefs, trigger safety); vitest for helpers and the Settings notifications screen with a mocked browser; in production only that the function returns its public key and rejects a wrong secret (via pg_net). NOT tested: a real push reaching a real phone or browser, iPhone Home Screen install flow, notification tap navigation (sw.js), delivery volume on the free plan. Owner should turn notifications on from Settings > Notifications on a test device and send a test message/post from another account.

## Claude update: library songs in posts, stories and notes (2026-12-07)
New LibrarySongPicker (src/components/LibrarySongPicker.tsx) lets people pick a song from the shared music library (wc3_tracks). Composer (posts and stories): createPost accepts trackId and links it through wc3_post_music after the post exists (a linking failure never loses the post; the message says the song couldn't be attached). Notes: wc_inbox_notes.track_id (migration wc65_notes_library_track applied, src/lib/notes-library-track.sql); a library song replaces the profile song; getInboxNoteSong signs the file from the wc3-music bucket for at most 90 seconds, only for the owner or mutual followers, and returns nothing if the track is gone, the note expired or the owner is paused. Existing posts already had "ADD LIBRARY MUSIC". Tested with mocks in CI (191 tests); not tried on a real device or against real audio playback.

## SoundCloud and Spotify song links (posts and stories)
- A post or story can carry one SoundCloud or Spotify link ("Link a SoundCloud or Spotify song" under the library picker). The official SoundCloud/Spotify player shows right in the post (no tap; the one most recently scrolled into view plays, auto_play=true and show_teaser=false for SoundCloud; others show a tap-to-play placeholder so only one plays at a time. Mobile browsers and Spotify's player don't allow autoplay, so those may need one tap). Links that can't embed (artist pages, unresolved short links) get a LISTEN ON button instead. Short links (on.soundcloud.com, spotify.link) are resolved to the full address when the post is saved, and older short links are resolved and updated the first time they're read; if that fails they only get the open-on-site button. Nothing is downloaded or copied.
- `src/lib/music-links.ts` is the allowlist (soundcloud.com, on.soundcloud.com, open.spotify.com, spotify.link; https only, no ports or logins; tracking query strings dropped). The same check runs in the composer, in `createPost` and again when the button renders.
- Table `wc65_post_music_links` (service role only, applied as migration wc65_post_music_links; SQL in `src/lib/music-links.sql`). Read in `posts.server.ts` for published posts. A link cannot be combined with an uploaded song or a library song.
- Not done: notes, and comments. Not tried on a phone yet.

## Batch 1 (song links everywhere, search)
- Stories now show library songs and SoundCloud/Spotify links (before this, the story viewer ignored them and the server only looked up songs for kind "post"; both fixed).
- Notes can carry a SoundCloud/Spotify link (`wc_inbox_notes.music_link`; shown as a small "Listen on" button, no embed because notes are narrow). Profiles can show one (`wc66_profile_music_links`, service-role table; set in Settings → Edit profile; shown with the embedded player). SQL in `src/lib/note-profile-music-links.sql`.
- Explore search: text that doesn't start with # now searches captions of published posts (`getFeed({q})`, ilike with wildcards stripped); #tag and @people work as before.
- Push taps already open the right page (`public/sw.js` notificationclick); nothing needed there.

## Profile pictures and backgrounds (rate-limit fix)
- Supabase logs showed thousands of per-picture signing requests with 429 (too many requests) and 400 (expired link) answers, so some avatars/backgrounds failed to load. The `avatars` bucket is public, so avatars and backgrounds now use plain public links (`getPublicUrl`) in `posts.server.ts` `sign()`, `profiles.ts`, `notes.functions.ts` and `resolvePeople`. Private buckets (media, chat backgrounds, group pictures, note photos, music) still use signed links.

## Close friends (stories)
- SQL: `src/lib/close-friends.sql` (applied as wc66_close_friends; scratch-tested: strangers, anon, blocked/paused users, moderator approval, removed friends). A friends-only story is stored with `posts.status = 'friends'` and `audience = 'friends'`; a BEFORE trigger turns any attempt to publish it into 'friends', so the public RLS policy, feeds and push triggers never see it. A new RLS policy lets a close friend (via the security-definer `wc66_is_close_friend`) read friends-status stories. Only stories can be friends-only; no carousels.
- `getFriendStories` reads the allowed story ids AS THE VIEWER (RLS decides), then loads them for display. Friends see them in the stories bar with a green ring and a CLOSE FRIENDS label. The list is managed in Settings → Your posts & stories (`CloseFriendsManager`); adding someone does not notify them.
- Not done: viewing someone's close-friends story from their profile page (only the home stories bar shows them).

## Story highlights
- SQL: `src/lib/story-highlights.sql` (applied as wc66_story_highlights; scratch-tested: only your own public stories, name rules, 10 highlights / 30 stories caps, others can't touch yours, empty highlight disappears). Tables are service-role only; changes go through security-definer functions `wc66_highlight_add/remove/delete`.
- Expired stories keep their rows (there is no cleanup job), so a highlight keeps working after the 24 hours; `getHighlights` only returns published + public stories from active accounts. Close-friends stories can't be highlighted.
- UI: `src/components/Highlights.tsx` (row of circles on a profile; ADD TO HIGHLIGHT shows inside your own story; owner can remove a story or delete a highlight); `StoriesBar.tsx` now exports `StoryDialog`, reused by highlights. A new highlight name is safety-checked (fail closed).
- You can only add a story while it is still live (within its 24 hours).

## Fit battles
- SQL: `src/lib/fit-battles.sql` (applied as wc66_fit_battles; scratch-tested: one vote per person, only today's battle, owners of the two fits can't vote, bad choices refused, tables not readable directly). One battle per UTC day (day is the primary key).
- `getFitBattle` creates today's battle on first look (two recent public photo posts by different, active authors; `pickPair` in `fit-battle.ts`), hides vote counts until you have voted (or you are one of the two), and also returns yesterday's result. `voteFitBattle` calls the `wc66_battle_vote` RPC as the viewer. UI: `FitBattle` on the /fit page for signed-in people.

## Claude update: song pill, won't change pins, Change my mind, Then vs. now (2026-12-22)
Branch `feature/minds-and-song-pill`, merged to main with the owner's approval. `src/lib/minds.sql` (additive: 3 tables, 10 functions) was applied to production on 2026-12-22 as migration `wc67_minds`, before the merge.
- Song pill (`SongPill.tsx`) replaces the profile's big audio bar and the auto-opening SoundCloud/Spotify player. A linked song now opens on tap instead of autoplaying on profiles. Feed posts and stories are unchanged.
- Pins (`ProfileMinds.tsx`): one live pin per person, text only; changing it keeps the old one with how long it lasted. This is separate from "Pinned posts".
- Change my mind (`Minds.tsx`, `/minds`): 3 open takes each, 2 replies per person per take; the author credits a reply or stands by it. The profile badge counts different people, not takes. Blocked and paused accounts are filtered in SQL; staff can remove anything.
- Then vs. now: one public captioned post older than 30 days, at most one question a day; reads the live caption, so removed posts disappear.
- All text goes through `moderate()` (fails closed). The SQL functions are service-role only, so browsers can't skip it.
- `src/routeTree.gen.ts` was not hand-edited; the build regenerates it with /minds.
Tested: SQL on a scratch Postgres 16 with stand-in tables, and the components in a browser with made-up data. Not tested: real accounts, real phones, production data.

Incident (2026-12-22, about 1:33 to 1:37 PM ET): the feed, stories and Explore failed with "Couldn't load posts". `wc67_then_now` had a primary key of (user_id, post_id) with links to both profiles and posts, so PostgREST saw a second posts<->profiles relationship and answered `profiles!inner(...)` reads with HTTP 300. Fixed in production by migration `wc67_then_now_own_id` (own id as primary key, unique pair). No data was lost. Rule for new tables that link to both posts and profiles: never use only those two columns as the primary key. After any schema change, open the live feed.

## Claude update: profile cards, eras, quote wall (2026-12-22)
Branch `feature/cards-eras-quotes`, merged to main with the owner's approval. `src/lib/eras-and-quotes.sql` (additive: 2 tables, 7 functions) was applied to production on 2026-12-22 as migration `wc68_eras_and_quotes`. The live feed was checked right after, and the functions were run on every active profile inside a transaction that was undone.
- Profile card (`ProfileCard.tsx`, `src/lib/qr.ts`): a 1080x1350 picture drawn on the device, with a QR code to the profile. Own profile only; nothing is uploaded and no outside service is used.
- Eras (`Eras.tsx`, `eras.functions.ts`): up to 12 saved looks (picture, background, colours, song, song link, mood, layout, and the staff colour scheme). Visitors can look at public ones. Wearing one never touches username, name, bio or posts. Only approved songs are saved, and `reject_song` also clears that song from eras.
- Quote wall (`QuoteWall.tsx`): group chats only, 200 per group, text messages only. It points at the real message, so deleting the message removes the quote. The person quoted, whoever saved it, and the creator/moderators can take it down.
Already live from `fix/logo-and-readable-text`: the logo fits on phones, and `readable-colors.ts` swaps profile text that can't be read.

## Claude update: daily question, custom reactions, duos, and a block fix (2026-12-22)
Branch `feature/prompt-stickers-duos`, merged to main with the owner's approval. Applied to production on 2026-12-22: `src/lib/block-check-fix.sql` as migration `wc67_block_check_fix`, then `src/lib/prompt-stickers-duos.sql` (additive: 4 tables, 12 functions) as `wc69_prompt_stickers_duos`. The live feed was checked right after.
- Block bug (already live in Change my mind and Eras): `wc3_are_blocked()` only answers when `auth.uid()` is one of the two people, so it always says "not blocked" to the service role. Functions the server calls must use `wc67_blocked()`. Nobody was affected: there were no takes or eras when this was found.
- Daily question (`DailyQuestion.tsx`, `daily-question.ts`): 30 questions by UTC date, on the feed for signed-in people. The database returns other people's answers only after you answer. One a day, no editing.
- Custom reactions (`Stickers.tsx`, `stickers.functions.ts`): up to 12 pictures per group, reusing the private `group-pictures` bucket and its frame-by-frame safety check. Any member can add; the maker, creator and moderators can remove.
- Duos (`Duos.tsx`, `DuoPage.tsx`, `/duo/$id`): mutual followers only, one duo each, nothing public until the second person accepts, either can leave. Hidden if either is paused or blocks the other. Requests show on your profile and in Notifications.

## Claude update: lives (2026-12-23)
Merged from `feature/live`. `src/lib/live.sql` (additive: 7 tables) is applied to production as migrations `wc70_lives` and `wc70_live_room_update`. Needs two Worker secrets: `REALTIME_APP_ID` and `REALTIME_APP_SECRET` (Cloudflare dashboard, Realtime > Serverless SFU). Until both exist, the feed row is hidden or the page says live isn't set up.
- Media: Cloudflare Realtime SFU. `live-media.ts` is the browser connection (one RTCPeerConnection for sending and receiving, every step queued). `live.functions.ts` asks the database, then calls Cloudflare. Session ids and the key never reach the browser.
- Browsers poll `wc70_beat()` on Supabase every 3 seconds instead of the Worker, because the free Worker plan has a daily request limit for the whole app.
- Friends lives: mutual followers only. Up to 4 on camera, 50 in the room, 10 lives at once. Blocks are checked everywhere with `wc67_blocked()`.
- `lives_on` starts false: only staff can host (friends lives), and their mutual followers can join, so it can be tried on the real app first. An admin opens it to everyone in Safety center > LIVES.
- Public lives: off until an admin turns them on (Safety center > LIVES). Anyone signed in can watch. Hosting, chatting and going on camera need `wc70_adults`, a list staff approve by hand. The app has no ages, so never open these to everyone without real age checks.
- Picture checks (public video only): one combined picture a minute, taken in turn by the host's and a viewer's browser. A bad one ends the live; four minutes without a passed check ends it too. 120 a day, about 2 hours of public video. Sound is never checked automatically.
- Screen share: computers only (phone browsers can't send a screen). The picture replaces the camera track. Its sound is a separate third track, kind `screen`, sent silent from the start on computers so sharing never reconnects anyone. Viewers can mute it for themselves, the sharer for everyone, and the host with `share_muted` or `share_off`. Only Chrome and Edge can capture sound. Host settings are `allow_ask`, `allow_chat`, `allow_share` on `wc70_lives`.
- Background: check-ins run on a Worker timer, sound plays in its own `<audio>`, spots are held for 2 minutes, and the mic is reopened on return. iOS still cuts the mic for Home Screen web apps; Safari keeps it.
- Camera on/off: `wc70_people.cam_off`, sent with each `wc70_beat`. The camera is swapped for a blank canvas track with `replaceTrack`, so nobody reconnects and Cloudflare never sees an idle track. `talking.ts` measures loudness on the viewer's own phone to move the profile picture.
- Reports: saved to `reports`, pushed to staff. Three reporters, or words about children or nudity, stop the live at once.
- Free allowance: `wc70_usage` is an estimate, on the high side, and lives stop at 800 GB a month. Compare it with Cloudflare's own number now and then.
- Tested with fake cameras against a stand-in for Cloudflare. NOT tested: the real Cloudflare service, real phones, or networks that block direct media (no TURN server yet).

## Claude update: things to do in a live (2026-12-23)
`src/lib/live-extras.sql` is applied to production as migration `wc71_live_extras`. When setting up from scratch, run it right after `live.sql`.
- Votes: `wc71_votes` and `wc71_ballots`. One open vote per live. Fit checks last 60 seconds and only the person being rated can start one. Scores run from 6 to 10 on purpose. Ready-made questions are in `live-games.ts` and skip the safety check; a host's own poll goes through it.
- `wc71_extras()` rides along inside `wc70_beat()`, so there are no extra requests.
- Pins can only point at a message that is already in the chat (already checked). Slow chat is enforced in `wc70_say()`.
- "Went live": trigger `wc71_on_live` adds `kind = 'live'` rows to `wc61_notifications` for followers who can watch, plus a phone alert. At most once an hour per host. Errors are swallowed so a live always starts.
- `TurnOnAlerts` on the feed asks once per device. Closing it hides it for good on that device.

## Claude update: Together, planned lives and helpers (2026-12-23)
`src/lib/together.sql` (10 tables, `wc72_`). Run it after `live.sql` and `live-extras.sql`; `live.sql` uses `wc72_is_helper()`.
- `/together`: blind posts, photo chains, slow mail, time capsules. Guestbook is on profiles, the doodle board is in a group's chat settings, planned lives are on `/live` with the next one on the feed.
- `together.functions.ts` has one reader, one saver and one "do" function. The saver safety-checks text and pictures before the database sees them. Browsers can't call any `wc72_` function except `wc72_helper()`.
- Hidden things never leave the database early: sealed capsules (even for their owner), travelling letters, and blind authors and results before voting.
- Pictures live in the private `group-pictures` bucket. `wc72_path_used()` stops a failed attempt from deleting a picture that's in use.
- The doodle board is one flat picture per group, so what is checked is exactly what is shown. `version` stops two people saving over each other.
- `wc72_tick()` runs every minute through `pg_cron` (job `wc72-tick`) for reminders, letters arriving and capsules opening.

- Invites: `wc72_invites`. Anyone in a live can invite any member. In a friends live, someone who isn't the host's friend waits (`status = 'wait'`) until the host says yes, and only then can `wc70_can_watch()` let them in. Blocks and removals always win.

## Claude update: Together redesign (2026-12-23)
Looks only: no database, server or safety-check changes. `Together.tsx` gives each part one color (`PARTS`, passed down as `--tg`), and the forms stay folded in `Hero` until opened. Blind posts are a swipe deck that holds the card after a vote to show who it was. Chains play like a flipbook. Letters open from an envelope. Sealed capsules fill up as their day gets closer. All motion is in `styles.css` under `wc-tg-` and turns off for reduced motion.
The friends lives checkbox now says 16 or older. It is a checkbox, not an age check. Public lives still say 18 or older. On 2026-12-23 the owner confirmed that all current members are 18 or older, so the 77 active ones were approved in `wc70_adults`. New members have to be approved one at a time in Safety center.

## Claude update: look around during a live, invites onto the panel, Change my mind colors (2026-12-23)
- `LiveDock` (in `__root.tsx`) draws the live, not the `/live/$id` page. That page only calls `joinLive(id)`. On any other page the same `LiveRoom` stays mounted with `mini`, so nobody reconnects. Never put the live back inside a route, and don't move or conditionally wrap the stage `<div>` in `LiveRoomView`: the audio and video elements have to survive the size change.
- During a live, `LiveDock` follows plain same-site links without a reload. `window.location` changes and refreshing still leave the live.
- Invites are now a pass onto the panel: `wc72_invites.stage`, `wc72_may_step_up()`, and `wc72_step_up()` (called by the browser). The camera never turns on until the invited person taps. Limits kept: four on the panel, blocks, 18+ approval in public lives, and the host's OK for strangers in friends lives. When the host turns joining off, only the host's own invites count. `wc70_people.benched` is set when somebody else takes you off; then only the host can bring you back.
- Applied to production on 2026-12-23 as migrations `wc73_invites_onto_the_panel_and_sounds_switch`, `wc74_connections` and `wc75_custom_sounds` (these cover the update below too).
- `Minds.tsx` uses five solid colors (`COLORS`) with black text.
- Not tested: real phones, and lives between real accounts.

## Claude update: voice and video settings, soundboard, connections (2026-12-23)
- `live-prefs.ts` keeps voice and video choices on the device (localStorage). `DeviceSettings.tsx` is used in the live's Settings and in Settings > Voice & video. Microphone volume, volumes per person and push to talk are for computers. Push to talk only works while the tab is in front.
- `live-mixer.ts`: the plain microphone is sent unless a sound is playing or the mic volume isn't 100%. Don't mix all the time: phones put mixers to sleep in the background and the mic would go quiet.
- `live-sounds.ts` makes every sound in the browser. No files. It works on phones too. A person the host muted is silent, sounds included. `wc70_lives.allow_sounds` is the host's switch, set with `wc71_sounds()`.
- Custom sounds (`custom-sounds.sql`, `wc75_`): verified members only, 8 each, 5 seconds. The browser cuts the clip to one plain WAV format and the server accepts nothing else. There is no upload rule on the `soundboard` bucket on purpose. Sounds are not checked, by the owner's choice on 2026-12-23. To stop somebody's sounds, take away their badge.
- Movie mode (`screen-share.ts`): asks the browser for one tab or window with only its own sound, never the whole computer's. The sharer's mic gets echo and noise removal while it lasts, whatever their settings say. Nobody is muted.
- "Mute voices" on a shared screen only mutes the voice tracks on that person's own device. The screen's sound is its own track. It resets when the sharing stops.
- Camera backgrounds (`background.ts`): `dress()` swaps the camera track for a drawn one, so nothing else needs to know. Use `realTrack()` to ask about the camera itself. Frames wait until the person is found, so the room never shows by accident. The person finder is `@mediapipe/tasks-vision` (hosted by the app) with a model file from Google, loaded only when somebody turns it on. Green screen needs neither.
- The panel fits 19 (`PANEL`, and the same number in `wc70_answer()` and `wc72_step_up()`). `pictureFor()` shrinks everyone's video as it fills, and `wc70_beat()` counts data with matching numbers. Change them together.
- Talking glow: `wc71_glow` keeps one color per person, sent to everyone in `wc71_extras().glow` and used as `--glow` on the tile.
- Connections (`connections.sql`, `wc74_`) are links people type in, not verified accounts. Spotify limits new apps to five users and Instagram has no sign-in for personal accounts, so a real sign-in isn't possible for everyone. Default audience is friends. Signed-out visitors see none.
- Not tested: real microphones, headphones and cameras, or lives between real accounts.

## Claude update: leaked passwords (2026-12-23)
Supabase's leaked password setting needs the Pro plan, and the owner stays on free. `leaked-password.ts` does the same check in the app when somebody joins or resets a password, and only warns people who sign in. It fails open. The Supabase advisor will keep showing its warning, and someone calling Supabase directly can still skip the check.

## Claude update: basic or own verification logo (2026-12-23)
`badge-choice.sql` adds `hidden` to `wc63_verification_badges`. Settings shows Basic / My own to anyone with a logo or staff symbol. "basic" beats both the picture and the staff symbol everywhere.

## Claude update: feed polish, polka dots, front door (2026-12-23)
- `PostCard` with `masonry` is the feed's look: rounded cards, swipe between photos, double tap to like. Other pages keep the plain card.
- `front-door.ts`: people who aren't signed in go from `/` to `/auth`. A small script in the page head does it before anything is drawn. Other links (profiles, tags, Explore) still open without an account.
- `PolkaDots.tsx` is the sign in page's background. Dots only pop outside `data-dots-stop`.

## Claude update: movie night and live chat words (2026-12-23)
- `Curtains.tsx` plays once per visit when the host turns movie night on (`wc70_lives.movie_night`, `wc71_movie_night()`). It's separate from movie mode, which is about screen share sound.
- The owner wants swearing and the casual "-a" n-word allowed in live chat only. `liveChatText()` and the `LIVE_CHAT` note in `moderation.server.ts` do it. The hard R, other slurs, hate and threats stay blocked, and nothing changed outside live chat.

## Claude update: lives panel, pinning and picking one person (2026-12-23)
- `LivePanel` lists every live you can join: a row on the feed, a grid on `/live`. LIVE is in the menu for signed-in people.
- Only the owner (`wc3_roles.role = 'owner'`) can pin, and only their own live. `wc70_pin_live()` checks both.
- Tapping somebody in a live makes them the big one, only for the person who tapped.

## Claude update: tidier feed posts (2026-12-23)
`FeedActions.tsx` is the icon row under feed posts: like, comments, rate, save, and More (pin, report, block, delete, staff tools, library music). Each part loads only when it's opened. `postCounts` gets every comment and rating count on screen with two requests. The plain card on other pages is unchanged.

## Claude update: closing the app leaves the live (2026-12-23)
- `wc70_leave()` is sent as the page closes. Going quiet for 15 seconds does the same, for phones that never send it.
- A live no longer needs its host. It stays on while somebody is on the panel, or for 10 minutes after the host left. Whoever is still here runs the housekeeping in `wc70_beat()`.
- `was_up` lets people go back up without asking. The host's mutes and removals still count. The camera never turns on by itself for them.

## Claude update: owner settings (2026-12-23)
- `owner.sql` and `owner.ts`: one row of settings that only `wc3_roles.role = 'owner'` can change. `wc81_look()` is what every app reads to draw the owner's name, tag, glow, entrance, sign in dots and pinned post.
- The owner can open any live and run it like its host. `extras.boss` tells everybody in it, always, even with the entrance off: keep it that way. A host who blocked the owner still keeps them out, and hosts can always end their own live.
- `PinToFeed.tsx` is separate from `OwnerSettings.tsx` so the feed doesn't load the live code.

## Still to do: the iPhone and Android app
The owner wants phones to share their screen with sound, and keep the mic on in the background. A web app can't do either. When the Apple Developer account is ready:
- iPhone: wrap the site (Capacitor), move the live connection to native WebRTC, add the `audio` background mode, and add a ReplayKit Broadcast Upload Extension for the screen and its sound. Send that sound as the existing `screen` track so mute, host controls and full screen work unchanged.
- Android: a foreground service with MediaProjection and AudioPlaybackCapture, sending the same tracks.

## Fewer database requests, and old branches checked (Dec 23, 2026)
- The free database allows 60 connections and ran out a few times on Dec 23. The feed asked for each post's likes, extra photos and verification logo separately. `src/lib/batch.ts` + `src/lib/post-lookups.ts` now join them into one request each, `useUser()` shares one sign-in check for a minute, and the announcement fallback timer is 60 seconds (live updates still arrive at once). New per-post or per-member lookups should go through `batcher()`.
- All old branches were compared with main. Brought in: `fix/feed-end-of-list` (PR 25) and the photo shrinking from `fix/carousel-photo-review` (PNGs and WebPs left alone because they can be see-through; its change to the safety check was left out).
- Left out on purpose: `feature/delete-chat-for-everyone` (PR 17) lets ANY member erase a whole group chat, so the owner has to choose who may; `voice-call-preview` is an unfinished phone-call test. `announcement-long-form` (PR 43) is already in main through another branch.

## Claude update: slicker profiles (2026-12-23)
- `ProfileParts.tsx` holds the profile's picture (tap for stories, or up close), action row, sliding tabs and posts. Owner tools are under Edit profile; block, ban, report and delete are under More. The guestbook has its own tab.
- Profile posts use `PostCard` with `masonry onProfile`: whole photos like the feed, without repeating the name. No autoplay on profiles. Any `masonry` card now likes on double tap, not just the feed.
- The full or tiles choice is the visitor's and isn't saved. The owner's Grid/List setting still picks columns or one column.

## Claude update: Fit and Challenges pages (2026-12-23)
- Fit: `FitBoard.tsx` has the gold hero, the podium and the hall of fame. `FitBattle.tsx` is red against blue. Tapping a photo opens the whole post (`PostPeek.tsx`).
- Challenges: tickets with a live countdown. "I'm in" opens the normal composer with the hashtag typed in (`startWith`). Prompts still come from the UTC date; nothing new is stored.
- Job and interest tags on profiles follow the profile's own colors now, and the badge has a thin shadow so white ones show on light profiles.

## Claude update: co-owner settings (2026-12-23)
- `co-owner.sql` (runs after owner.sql and the live files): `wc82_co_owners` has one row per co-owner with their own look, entrance name (`called`), pinned post and sign in dots. @change is the first. Only SQL can add or remove one.
- `wc70_is_owner()` now means "owner or co-owner", so every live rule covers both. `wc82_is_top()` is the one owner: only they can mute a co-owner or take one off, and a co-owner can't do that to them. Everybody in a live is always told who came in (`extras.bosses`): keep it that way.
- The app reads `wc82_looks()` (a list, owner first). `wc81_set()` changes only the caller's own row. `wc81_look()` and `extras.boss` stay for old open tabs.
- Pinned posts at the top of the feed can now be one each. Co-owner dots mix with the owner's on the sign in page.
- `wc_is_owner()` (the admin page) is still the owner alone.

## Claude update: music, chat, notes, shop, and public boards (2026-12-23)
- `MusicRoom.tsx` is the /music page: one audio element, a record that spins, and sleeves whose color comes from the song's id. Settings and posts still use the plain `MusicSelection`.
- Shop: the same products and sizes. The bag only counts; there's no checkout.
- Chat (`wontchange-v6-social.tsx`, CSS under "v84"): tap a message for its buttons, double tap for a heart. Notes open big, and answering one sends a normal message through `wc3_create_chat` and `wc3_send`.
- `public-boards.sql`: boards are public unless the owner hides one (`is_public`). The browser asks `wc83_*` for ids as the viewer, so blocks and hidden pins count; `getPostsByIds` then loads the posts. `private_pin_board` in Settings still hides somebody's pins.

## Claude update: one live in one place, and the People page (2026-12-23)
- `one-live.sql` (runs after co-owner.sql): each open copy of a live has its own id. The last one opened calls `wc84_here()`; the older one sees a different `extras.copy` and lets go WITHOUT saying goodbye, because `wc70_leave()` is per person and would take the new copy off the panel. "Use it here instead" is `reopenLive()`.
- People: `PeopleWall.tsx` has the pile (swipe or tap, a new order each UTC day) and the portrait grid. Paused accounts are left out.
- `usePileSong.ts`: the top person's approved profile song plays while the pile is on screen, through one shared player. It stops when you scroll down, leave the app or are in a live. Phones refuse sound before the first touch, so it then starts with the next tap. The sound button's choice is saved on that device.

## Claude update: bag and checkout (2026-12-23)
- `bag.tsx` keeps the bag on the device (`wc-bag`). `/bag` is `routes/bag.tsx` + `BagView.tsx`. Sizes, colors and prices in `catalog.ts` match wontchange.com/store; change both together.
- Checkout is Stripe's hosted page (`checkout.server.ts`, `checkout.functions.ts`). It stays closed, and the bag links to each product on wontchange.com, until the Worker has `STRIPE_SECRET_KEY` and `SHOP_SHIPPING_CENTS` ("0" is free).
- Which payment methods show is set in Stripe's dashboard. Chime has no button of its own: it's a Visa card, by itself or in Apple Pay.
- The store is on Squarespace and doesn't see app orders or stock. The owner packs them from the payment's metadata in Stripe.
- NOT tested: a real or test payment, Apple Pay, Cash App Pay.

## Claude update: album covers (2026-12-23)
- `track-covers.sql`: one cover per library song in `wc85_track_covers`, pictures in the public `track-covers` bucket. Neither can be written from a browser: `setTrackCover` runs the safety check and saves the same picture it checked. Keep it that way.
- Whoever added the song can change its cover, and so can the owner and co-owners. Covers show on the sleeve and in the middle of every record on /music.

## Claude update: kicked out of lives, and lag (2026-12-23)
- Why people were kicked: an old copy of the app left open (a Safari tab behind the Home Screen app) kept checking in every 20 seconds, saw them on the panel without a camera of its own, and gave up the spot for them. `live-steady.sql` (run after one-live.sql): the copy in charge sends `p_copy` on every `wc70_beat()` and `wc70_leave()`, and the database turns every other copy away. The check-in itself is now `wc86_beat()`, private; edit that one, not live.sql's `wc70_beat()`.
- Leaving the app for a moment no longer says goodbye. 15 quiet seconds hides you, and the spot is kept for 10 minutes.
- `live-media.ts`: every request gives up after 12 seconds, a failed first connection is tried again, and three failures in a row start a new connection.
- Chat, mutes and votes nudge everybody over a Supabase broadcast channel (`live-<id>`), so they show right away. It carries no content. The 3 second check-in is still what decides everything.
- Supabase says SIGNED_IN every time the app comes back to the front. `__root.tsx` used to reload every query on it; now only when the person changes.
- `stable-links.ts`: a refresh keeps the signed link already on screen while it has 10 minutes left, so pictures aren't downloaded again.

## Claude update: download page for computers (2026-12-23)
- `public/download.html` is a plain page outside React, all white, with its pictures in `public/download-page/`. The owner puts the computer app's links in `public/download-links.js`; while they're empty it says coming soon.
- `front-door.ts` sends signed-out computers from `/` to it, and phones, iPads and installed copies to `/auth`. Anything with "Electron" in its user agent also goes to `/auth`, so a computer app never opens on its own download page.
- app.wontchange.com is only a forward to the Worker's front page and drops the path, so `app.wontchange.com/download` can't be linked directly.

## Claude update: direct message calls (2026-12-24, merged from feature/direct-calls)
- `src/lib/calls.sql` (2 tables, `wc87_`; run after live.sql) is applied to production as migration `wc87_direct_calls`. Uses the same Cloudflare keys and the same monthly allowance as lives.
- Two people only, from a direct message, and both have to follow each other. Blocks, paused accounts and the monthly limit end a call. Rings for 45 seconds. Missed and cancelled calls leave a note in the chat; declined ones don't. Four unanswered calls in 10 minutes is the most.
- `CallDock` (in `__root.tsx`) rings and draws the call on every page. `useCall.ts` runs it, `CallRoom.tsx` draws it. Keep the `<audio>` and the big `<Picture>` mounted when it shrinks. The database decides everything; `calls.functions.ts` asks it before every Cloudflare request, and no media moves before the call is answered.
- Every call starts with a voice track and a blank picture, so turning a camera on never reconnects anyone.
- `realtime.server.ts` holds the Cloudflare helpers that used to be inside `live.functions.ts`. `soft-links.ts` holds the link handling that used to be inside `LiveDock.tsx`.
- `edge-functions/push-notify` takes `ttl` and `urgent` now, so a late ring isn't delivered an hour later. Deployed to production as version 3, with verify_jwt = false.
- A web app can't ring a locked phone like a real phone call: it's one notification. The store app is needed for more.
- Tested: the SQL on Postgres 16, and two people calling each other in a real browser with a stand-in for Cloudflare. NOT tested: the real Cloudflare service, real phones, real push notifications, or networks that block direct media (still no TURN server).

## Claude update: Christmas, announcements, and owner kicks (2026-12-24)
- Christmas is all in `docs/christmas.md`. The open pull request "Take out Christmas 2026" deletes it.
- Announcements: `announcement.ts` reads a title and parts out of plain text, `AnnouncementCard.tsx` draws the card and the poster. The form has a Preview.
- `owner-kick.sql` (run after live-steady.sql, replaces `wc70_take_off()`): the owner can kick or ban anybody in a group they're in, creator included, and then runs that group. Bans are in `wc88_group_bans` and hold on both joining and inviting. The owner and co-owners can take a live's host out; the live goes on, `host_id` stays the same, and triggers stop the removed host from ending or running it.
- Groups the owner isn't in stay private on purpose.
- `bring-up.sql` (`wc89_here()`): anybody in a live sees who is watching and can bring them up, from Invite people or from the bar that shows for 10 seconds when somebody joins (`LiveHere.tsx`). It still sends `wc72_invite()`, and the person has to tap Go up.

## Claude update: Circle and invite links (2026-12-24)
- `circle.sql` (`wc90_`): `wc90_circle` has one row per pair and both have to agree. Unfollowing or blocking ends it. Circles are private: only `wc90_home()` lists them, and only your own.
- Invite links are `/join/<code>`. The code goes into the new account's sign up data (`user_metadata.invite`), so it survives an email link opening in another browser. `InviteClaim` in `__root.tsx` calls `wc90_claim()` once: it only counts for accounts under 7 days old. app.wontchange.com drops the path, so invite links use the Worker's address.
- "Went live" alerts already reach every follower, so Circle has no alert of its own.

## Claude update: servers (2026-12-24)
- `servers.sql` (`wc91_`, run after co-owner.sql and together.sql) also makes the first eight servers, run by the owner. Running it again changes nothing already there.
- Ranks: 5 owner, 4 staff and co-owners, 3 runs the server, 2 its mods, 1 member. `wc91_act()` only works on somebody below you. Kicking whoever runs a server makes you run it.
- Messages, names and photos are only written by `servers.functions.ts`, after the safety check. Photos use the private `group-pictures` bucket, like Together.
- To go easy on the free database, a new message sends an empty signal over Supabase broadcast, and phones looking at that channel fetch the newest 50 at most every 1.5 seconds. Every 25 seconds is the fallback. There are no alerts for servers.
- Only Spotify and SoundCloud links open. Other links stay plain text on purpose.

## Claude update: Backstage (2026-12-24)
- `/backstage` is for staff (`backstage.sql`, `wc92_`, run after servers.sql and circle.sql). It replaces `wc91_remove()` and `wc70_end()` to add log lines. The Safety Center is still `/admin`.
- `wc92_log` is written by `modAction`, `setRole`, `wc3Moderate`, and triggers on servers and `wc3_audit`. Logging can fail without stopping the action. Kicks from private group chats and removals inside lives aren't logged.
- Mods used to be able to pause anybody, the owner included, and a co-owner could change the owner's role. `wc92_may_act()` now stops both: you can only act on somebody below you.
- Mod of the week counts answered queue items only, Monday to Monday UTC, and never the owner. The spotlight lasts 24 hours, one pick per person a week.
- Not built yet: staff notes, a staff chat, a list of new members, staff votes, confetti in lives, and badges.

## Claude update: pictures wait for a mod when the checker is down (2026-12-24)
- Profile pictures and backgrounds used to be thrown away whenever the picture check couldn't run, most likely because Workers AI's free daily allowance (10,000 neurons, back at 00:00 UTC) had run out. Now the rest of the profile saves and the picture waits for staff, like held posts.
- `held-pictures.server.ts` keeps them as open `moderation_flags` rows: source `held picture:avatar` or `held picture:background`, the path in `excerpt`. No database change. They show in Backstage and in the Safety Center's REVIEW tab. The old picture stays until somebody approves the new one, and a newer upload replaces one that's waiting.
- Pictures the checker does look at and blocks are still blocked. Public live picture checks share the same daily allowance (up to 20 a day, `wc70_settings.day_checks`).
- `live-checks.sql` (run after live-steady.sql and co-owner.sql): the owner chose lighter checks on public video lives, one every 10 minutes and 20 a day. Running out never closes a live or blocks a new one. A check that sees something bad, reports, and staff still end lives. This replaces the older numbers above.

## Claude update: custom tags (2026-12-24)
- `/tags` is the owner's own tab (not co-owners, not staff). `tags.sql` (`wc93_`, run after owner.sql, co-owner.sql and backstage.sql) checks `wc82_is_top()` on every change.
- Only verified members can have one. Losing the check mark hides the tag without deleting it. The owner and co-owners keep using Owner settings.
- What a tag can come with: moving name, profile entrance, entrance when they go up in a live, moving glow, picking their own colors, changing their own words. None of it gives any staff power.
- `useAnyLook()` in `tags.ts` is for drawing somebody. `useLookOf()` and `useLooks()` in `owner.ts` still mean "runs the app" and gate things, so never add members to them.
- Words a member picks only go in through `saveMyTagWords` (safety check, no staff-sounding words); `wc93_my_words()` is service role only.

## Claude update: applying for verification (2026-12-24)
- `public/verify.html` is a plain page outside React, like the download page. Nobody signs in. Link people to `/verify.html` on the Worker's address, because app.wontchange.com drops the path.
- `verify-apply.sql` (`wc94_`, run after backstage.sql): anonymous visitors can only call `wc94_apply()` and `wc94_status()`. The status needs a private code, kept on their phone and in their status link.
- Nobody proves the account is theirs. Staff check that when they answer, in the Safety Center's APPLICATIONS tab. Approving verifies the account that was named, never whoever sent it.
- Web addresses in announcements can be tapped now, and only announcements that mention the holidays get the Christmas look.

## Claude update: radio bot and DJ booth (2026-12-24, merged from feature/live-radio-and-games)
- `src/lib/radio.sql` (additive: 4 tables, wc95_ functions) was applied to production on 2026-12-24 as migration `wc95_radio`. If the radio can't be read, its button just doesn't show.
- Songs come from YouTube, SoundCloud, Spotify and the music library. Each phone plays them in the site's own player at the same spot (`src/lib/radio-players.ts`). Spotify's rules don't allow one song for a whole room, so each person presses play on Spotify's own player.
- The booth (owner and each co-owner, separately) mixes music library songs and sends them out with your voice (`src/lib/live-decks.ts`, `VoiceMixer.line()`).
- `src/lib/live-party.ts` has the rules for Imposter, hot seat, hype and streaks. They aren't on any screen yet.

## Claude update: live games, looks, daily drop and server battles (2026-12-24, from feature/games-looks-drops)
- `src/lib/live-games.sql` (wc96_, 5 tables): Imposter, hot seat, guess the song, aux battle, the hype meter and win streaks. The database deals and keeps time; `wc96_see()` never sends anybody else's secret. Tests: `scripts/games-db.test.mjs`.
- `src/lib/looks-and-drops.sql`: looks (wc97_), the daily drop (wc98_) and server battles (wc99_, worked out from messages, no table).
- Picture frames find the owner from the picture's address (`ownerOfPicture`), so people without a picture don't get one.
- Guess the song and aux battle only use the app's own music library. Spotify doesn't allow games with its songs.

## Claude update: 18+ only (2026-12-25, merged)
- The owner decided Wontchange is 18+ only, ahead of the App Store version. `adults.sql` (`wc100_`, run after co-owner.sql) was applied to production on 2026-12-25 as `wc100_adults_only`. `AgeCheck` stays hidden when it can't ask.
- Every member, old and new, enters a birth date once. Only the yes or no is kept. Under 18 sets `profiles.suspended`; if staff unpause the account, it's asked again. The owner can't be paused by a typo.
- It's self-declared, and the screen is a cover: a signed in account that never answers can still reach the database directly. Pages open to people who aren't signed in are unchanged.
- Being approved for public lives is still separate.
- Drug and gun photos were already allowed. Blurring hard drugs is for the iPhone version and isn't built.
- `/privacy` is a first draft for the owner to read.

## Claude update: the iPhone app (2026-12-25, merged)
- `ios/` is a small Swift app around the site, with no packages. It replaces the Capacitor idea above. The Xcode project is made from `ios/project.yml` with XcodeGen and isn't committed. `.github/workflows/ios.yml` builds it on a cloud Mac, runs its tests, and takes a picture.
- It opens the Worker's address, because app.wontchange.com drops the path. That's one line in `Site.swift`, and `APP_ID` must match in `push-notify`.
- Pages talk to the phone through `src/lib/native.ts`. Everything about alerts goes through `src/lib/alerts.ts`, for the app and for browsers.
- `ios-push.sql` (`wc101_`, after push-notifications.sql) was applied on 2026-12-25 as `wc101_iphone_alerts`. The new `push-notify` is NOT deployed yet. Alerts also need the APNS_ secrets listed in that file, which come from the Apple Developer account.
- Added a Report button on other people's chat messages. Apple asks for one.
- Not built: phone screen share, a real call screen for a locked phone, links that open the app, and blurring hard drugs. The mic in the background is allowed (`audio`) but hasn't been tried on a real iPhone.
- `icon.png` is enlarged from a 512 picture that was already soft. It needs the original.

## Claude update: blurred photos (2026-12-25)
- `blur.sql` (`wc102_`, run after adults.sql and backstage.sql) was applied on 2026-12-25 as `wc102_blurred_photos`. It has to be there before this code: when the server can't read `wc102_blurred`, it covers every photo.
- The owner's choice: sexy photos (lingerie, thongs, bare butts, suggestive poses) post normally. Almost-nude ones (see-through, covered by hands) post blurred as "revealing". Close-ups of hard drugs post blurred. Full nudity, sex acts, anybody who may be under 18, and anything shared without permission stay blocked.
- "Revealing" is only for posts and stories (`canBlur`). Nothing else has a blur, so `moderate()` blocks it there.
- Settings > Sensitive photos turns each kind off, per account. In the iPhone app a tap still opens one, but the revealing switch can only be changed on the website, to stay inside Apple's guideline 1.2.
- A blurred post is saved as pending, marked, then published, so it's never seen bare.
- Anything that draws a post's picture has to go inside `BlurCover`.
- Staff can blur or unblur a post from its menu. Posts from before this aren't marked.
- The US Take It Down Act needs private photos shared without permission gone within 48 hours. The steps are on `/safety`, linked from the footer, and reports for it hide the post at once. Somebody has to read wewontchange@yahoo.com daily.

## Claude update: ID checks in some states (2026-12-25, merged)
- The owner asked for ID checks in Mississippi, Tennessee and Georgia, whose social media laws ask for age checks on accounts. The list is `ID_STATES` in `src/lib/id-check.ts`. A lawyer hasn't looked at it.
- `id-check.sql` (`wc103_`, run after adults.sql) was applied on 2026-12-25 as `wc103_id_checks`.
- Stripe Identity does the check (a paid service, per check). It stays off until `STRIPE_IDENTITY_KEY` is in the Worker's settings: a restricted key (`rk_`) with Verification Sessions write, Identity Verification Results read and Recent Detailed Verification Results read. Never use the shop's secret key here.
- Only "passed" is saved. The state comes from Cloudflare (`request.cf`) on each request and isn't saved. A VPN gets around it. Finished checks are erased at Stripe.
- The Safety Center shows whether it's on and which state the app sees you in. Check that line first: if it can't tell a state, nobody is ever asked.
- An ID under 18 pauses the account, like the birth date screen. Three new checks a day each.

## Claude update: loading intro (2026-12-25, branch feature/loading-intro)
- The WONTCHANGE name bounces in and the sign in page's dots fall behind it. It runs from text inside the page (`src/lib/intro.ts`, `intro-show.js`, `intro.css`), before React, and `IntroReady` tells it when there's a page to show.
- It plays once per visit, only on `/` and `/auth`. Shared links, email links and refreshes skip it. A tap skips it once the page is ready, and it always leaves within 12 seconds.
- Anything else that covers the screen when the app opens should go through `afterIntro()`, like the New Year's fireworks do. The Happy Holidays greeting was removed on 2026-12-25 at the owner's request.

## Claude update: 30 second songs (2026-12-25, branch feature/short-songs)
- The owner wants publicly shared songs short, in case people share music they don't have the rights to. A short clip isn't a legal pass, so rights and reports still matter.
- `CLIP_SECONDS` in `src/lib/song-clip.ts` is the limit. Every public player calls `clipEnded()` in onTimeUpdate, so older songs are covered too: posts, stories, notes, profiles, the people pile and the music page. Any new public player has to do the same.
- New post, story and profile songs are cut on the phone before upload (`cutSong`), and people pick their part. A file the phone can't open uploads whole and is only limited by the players.
- Not limited: SoundCloud and Spotify links (their own players), the radio, DJ booth and games in lives, and songs inside videos. The shared library keeps whole files because the radio and DJ booth use them. Staff hear whole songs when checking them.

## Claude update: getting ready for App Review (2026-12-25, branch fix/app-review)
- `DeleteAccount` deletes the account right away through `deleteMyAccount`. It used to only save a row in `account_deletion_requests` that no screen showed. Never log a self-deletion as "pending" first: the `wc3_before_account_delete` trigger refuses it. The owner and co-owners can't delete themselves.
- Blocking works both ways and hides posts, stories, people, server messages, daily drops and songs. Any new list of people's things should go through `keep()` from `useUnblocked()`, or `useUnblockedFor(userId)` when the id is already there (`src/lib/blocks.ts`). It's done on the phone, so it's for comfort, not access.
- `window.prompt` does nothing in the iPhone app. Use `ReportForm`.
- `AiConsent` asks everybody once (saved as `ai_ok` in their account's metadata; new people tick it when they join). If what goes to the AI changes, change `AI_WHAT` or `AI_WHO` in `src/lib/ai-consent.ts`.
- In the iPhone app, revealing photos can't be opened with a tap. They have to be turned on from the website (App Review 1.2).
- Songs in the library can be reported, and taken down by whoever added them or by the owner and co-owners (`removeTrack`).

## Claude update: TestFlight (2026-12-26, branch feature/testflight)
- `.github/workflows/testflight.yml` builds the iPhone app and uploads it. Run it from the Actions tab once it's on main. It needs the secrets ASC_KEY_ID, ASC_ISSUER_ID and ASC_KEY (an App Store Connect team key with the Admin role, which signing without a Mac needs). Never put the key in the code or a chat.
- The build number is the run number. Raise MARKETING_VERSION in `ios/project.yml` after a version is released.
- The app has to exist in App Store Connect with the bundle ID com.wontchange.app first.

## Claude update: sharing a phone's screen in a live (2026-12-26, branch feature/phone-screen-share)
- iPhone app only, build 3 and up (`canPhoneShare()` reads WontchangeApp/2 from the browser name). `ios/Screen` is a separate small app the phone runs while the screen is shared. It has 50 MB of memory at most, so keep it tiny.
- It isn't signed in. `phoneShareTicket` gives it a signed ticket through the keychain group they share, and `/api/phone-share` (`src/lib/phone-share.server.ts`, caught in `server.ts`) does the rest. No database changes: the screen stands in for the video track in `wc70_people.sent`, with its own `session` and the camera under `was`.
- The phone's sound (branch feature/phone-share-sound, app version `WontchangeApp/4`): `ios/Screen/PhoneSound.swift` hands ReplayKit's app sound to WebRTC as a made-up microphone. It goes out as a `screen` track, so mute and host controls are the ones computers use. The sharer's own mute is a note (`hush`) in the shared keychain.
- NOT KNOWN until a real iPhone tries it: whether ReplayKit's sound has the live's voices in it (echo), and whether opening another app that plays sound cuts the live's mic. If voices are in there, they have to be taken out before this is merged.
- It can't be tried on a simulator. Only a real iPhone can broadcast.

## Claude update: cleaner chats, and the app opens on the intro (2026-12-26)
- Chats (`MessagesPanel`, styles under "v88"): one soft color for bubbles and fields, no divider lines, messages from one person sit together, and names and pictures only show in groups. Everybody's own bubble shape and color still wins. A message of one to three emoji is drawn big without a bubble (`onlyEmoji`).
- Tapping a message still shows its time, react, reply, pin and report. Only the newest message shows its time without a tap.
- The header has one "..." button. Pin chat, Move, and everything in `ConversationTools` are in there. `threadTools` gets the pin and move buttons as its third argument.
- The end of the message box is a mic until there's something to send.
- The iPhone app plays the intro itself (`ios/App/OpeningView.swift`) from the site's own `intro.css` and `intro-show.js`, on a white launch screen. The site skips its own when the app is `WontchangeApp/3` or newer, posts `opened` when a page is drawn, and gets its answer when the intro is over (`afterIntro` waits for it). Older apps still get the site's intro.
- The tagline is written twice: `src/lib/intro.ts` and `OpeningView.swift`.
- Merge the site before sending the app to TestFlight, or the new app plays the intro twice.

## Claude update: the message box stays on screen (2026-12-26)
- An open chat on a phone is as tall as what's left under the menu (`--wc-chat-top`, measured in `messages.tsx`). A fixed number was wrong for signed-in people, whose menu takes three rows.

## Claude update: server covers and parts (2026-12-26, branch feature/server-parts)
- `src/lib/server-parts.sql` (`wc104_`, run after servers.sql, backstage.sql and looks-and-drops.sql) has to be applied BEFORE this code is merged. The app from before it keeps working on it. It redefines `wc91_open`, `wc91_read`, `wc91_may_say`, `wc91_say`, `wc91_channel` and `wc91_photo_used`, so change those here from now on, not in servers.sql.
- A server opens on its front page (`ServerHome`): a tile for each part. Kinds are talk, photos, songs, polls, list, plans and news. Each is still a row in `wc91_channels`, and everything in one is still a message, so blocks, reports, mutes, bans and server battles cover them all. Hearts double as list votes and "I'm going".
- Members can have 2 parts up at once. Whoever runs a server can switch that off, reorder parts and take any down. Taking one down hides it and keeps what was said.
- Covers go through `setServerCover`, which safety-checks them first. They're in the group-pictures bucket, in the folder of whoever uploaded them, so a cover goes away if that account is deleted and the server's color shows instead.
- Tests: `scripts/server-parts-db.test.mjs` and `src/test/servers.test.tsx`.
- Fixed after (branch fix/server-faces): lists straight from the database (servers, Circle, invites, Backstage) carry a picture's saved path, not a link. `ProfileAvatar` turns that into a link itself now, so don't draw a saved `avatar_url` with a plain `<img>`.

## Claude update: volume on phones, and people going silent (2026-12-26, branch fix/live-hearing)
- Playing voices through a Web Audio mixer on iPhones was tried and taken out: after going up on the panel, people couldn't hear each other. Don't bring it back without a test on a real iPhone. Voices play straight from their own `<audio>` there.
- iPhones ignore `audio.volume`, so they have no headphone or per-person slider. Android and computers do. Mic volume is for computers only.
- iPhones always open the mic with echo cancellation, whatever was saved.
- Settings, Voice shows "Reset voice settings" once anything is changed.

## Claude update: the iPhone app can run a live's sound (2026-12-26, branch feature/app-voice)
- A test, off by default: Settings, Voice, "Let the app run the sound" (`appSound`), only in app version `WontchangeApp/5` and up. With it off nothing changes. It's the only way an iPhone gets mic, headphone and per-person volume.
- The page keeps pictures and everything about who's allowed. `src/lib/app-voice.ts` tells `ios/App/AppVoice.swift` who to play and how loud. `VoiceDevice.swift` is the mic and speaker: Apple's voice unit against echo, mixing with other apps.
- The sound has its own Cloudflare session, named by a signed pass. Its tracks are saved as `session~mid` in `sent` and `got`, and `cut()` splits them, so kicking somebody or ending a live reaches them without a database change.
- While the page sleeps in the background, the app calls `/api/live-voice` to stay in the live. People who come up during that time are heard once the app is opened again.
- Not in it yet: soundboard and DJ booth (they're mixed in the page), and direct calls.
- NOT KNOWN until a real iPhone tries it: how it sounds, echo, other apps playing at the same time, Bluetooth.

## Password reset opens in the app (2026-12-27, branch fix/password-reset)
- Mail apps on iPhone open the reset link twice, and Supabase's own link is spent by the first open. `/reset-password?token_hash=...` now spends it only when the new password is saved, then the person is signed in and sent home. Old-style links still work as before.
- The Supabase email template "Reset password" has to link to `{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=recovery`. Change it only AFTER this branch is live.
- The link opens the iPhone app through Associated Domains (`src/lib/app-links.ts`, `Site.linked`). It needs a new TestFlight build, and Associated Domains switched on for com.wontchange.app at developer.apple.com.
- Not tested: a real email on a real phone.

## Videos are watched from Cloudflare (2026-12-27, branch fix/less-data)
- Supabase's Cached Egress went over the plan (368 of 250 GB) because iPhones ask for a whole video to show its first picture. Seven videos were nearly all of it.
- Post, story and profile-song files ending in mov, mp4, m4v or webm get a signed link to `/api/video/...` (`src/lib/videos.server.ts`). It answers from a copy in the private R2 bucket `wontchange-videos` (binding `VIDEOS`, only in `wrangler.json`: the build merges it with `vite.config.ts`, and a bucket listed in both fails), where downloads are free. The original stays in Supabase, and the first view redirects there and makes the copy.
- Every play asks Supabase if the original still exists, so a deleted video stops playing right away. Copies are thrown away after two weeks. Anything that needs a video gone sooner has to delete it from the bucket too.
- With no bucket or no secret, videos play from Supabase like before.
- Videos in chats still come from Supabase. They're a small part.

## Live alerts reach the iPhone app (2026-12-29, branch fix/live-alerts)
- `live-alerts.sql` (`wc105_`, run after live-extras.sql, co-owner.sql and ios-push.sql) replaces `wc71_on_live`. It only looked for browsers, so somebody with alerts on in just the iPhone app was skipped. Use `wc105_has_device()` for anything new that sends alerts.
- The owner's public lives are announced to every member who can watch, each time (five minutes apart, so a reconnect doesn't repeat it). Friends lives, and everybody else's lives, still go to followers. The "Posts and lives" switch turns them all off.
- The production `push-notify` was still version 4, which can't send to iPhones. The one in `edge-functions/` can, once it's deployed (verify_jwt = false) and has the secrets APNS_KEY, APNS_KEY_ID and APNS_TEAM_ID.
- Messages, posts, calls, reports and `wc72_note` still only look for browsers. They need the same change.

## Black picture after coming back to a live (2026-12-29, branch fix/live-alerts)
- Phones pause a live's `<video>` when you leave the app. The sound was started again on return, but the picture wasn't. `Tile` in `LiveRoomView.tsx` does it now, like `CallRoom` already did.
- `LiveMedia.look()` checks every few seconds for a picture that never showed, or that gets data it can't draw, and asks for that person again, three times at most. A still screen that sends nothing is left alone.
- NOT KNOWN until a real iPhone tries it.

## Coming back to a live (2026-12-29, branch fix/live-return)
- `live-return.sql` (`wc106_`, run after live-steady.sql) has to be applied BEFORE this code. It replaces `wc70_beat`, `wc70_set_session` and `wc70_sent`.
- A phone's shared screen has its own connection, so it stays in `sent` when the sharer's page reconnects, as long as `share_at` is under 12 seconds old. When a share ends, `share_at` has to be cleared BEFORE `sent` is saved.
- Each person in the check-in has `parts` (picture, voice, screen sound). `LiveMedia` fetches only what changed and shows the new one before stopping the old one. Calls don't send parts and still go by `key`.
- One person who can't be reached (`NotThere`) no longer counts toward starting the whole connection over. Before, a phone in the background made everybody else reconnect every 8 to 12 seconds.
- `AppVoice` ignores a "lost" note until its own connection is open. An old one used to kill the new connection right after coming back.

## The soundboard with App sound (2026-12-29, branch fix/app-soundboard)
- `live-soundboard.sql` (`wc107_`) has to be applied before this code. With App sound on, the app has the microphone, so the page can't mix a sound into it. `playLiveSound` asks the database instead, which tells everybody on the private channel `live-sound-<id>` and each phone plays it (`src/lib/live-heard.ts`).
- Only the database can write to that channel. It checks the panel, mutes and the host's switch. Phones also skip anybody they can't see on the panel.
- Everybody else still mixes sounds into their voice like before.
- People who have the app in the background don't hear these. The DJ booth still doesn't work with App sound.

## The play button over cameras (2026-12-29, branch fix/app-soundboard)
- iPhones that won't start a video by themselves (the phone is hot, or it's in Low Power Mode) put their own play button on it. The "make big" button covered it, so tapping it did nothing. Now any tap starts every held-back picture, and the tile says "Tap to see @name" instead.
- A picture that sits stopped for about four seconds gets the same "Tap to see" words, even if the phone never gave an error. Calls start on any tap too.

## The app's sound stays when you come back (2026-12-29, branch fix/keep-voice)
- `live-voice-stays.sql` (`wc108_`) has to be applied BEFORE this code, or nobody can join a live. It replaces `wc70_session` and `wc70_sent`.
- With App sound on, the app keeps the sound going while the page sleeps. The page's own connection usually dies, and coming back used to throw the working sound away too. Now only the page connects again (`unplug`), and `wc108_session` keeps the app's sound on the list (`sound_session`). `hush` ends just the sound.
- Still open: sometimes the app itself stops in the background soon after somebody joins (no check-ins to /api/live-voice). That needs a change in `VoiceDevice.swift` and a new build.
