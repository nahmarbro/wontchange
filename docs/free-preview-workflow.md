# Zero-cost Wontchange preview and verification

## Cost boundary

Do not create a hosted Supabase project or branch, enable a paid plan, or add a billing commitment for this PR. The Supabase smoke workflow starts a disposable local Supabase stack inside GitHub Actions. It creates synthetic accounts and data, runs the reviewed migrations, checks Auth/Storage/PostgREST privacy, then destroys the stack. This is the free automated integration environment; it is not a persistent hosted database.

## Browser preview configuration

The browser client requires `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`. For any hosted preview, those must belong to a separate non-production backend. Set `VITE_WONTCHANGE_PREVIEW=true`; the client rejects the production project ref. Never put `sb_secret_*` or a service-role key in a `VITE_*` variable or browser bundle. Server-only Supabase values belong only in the hosting provider's encrypted secret store and must refer to the same isolated backend.

If no free hosted staging backend is available, leave the hosted preview backend disabled and use the disposable local Supabase integration workflow plus local browser tests. Do not point the preview at production merely to make sign-in work. Do not represent the static/disabled preview as end-to-end verified.

## Free verification sequence

1. Run the existing GitHub Actions build, app tests, isolated SQL tests, and disposable local Supabase smoke test.
2. Run the app against the local Supabase stack with synthetic test accounts.
3. Verify feed, profiles, chat, uploads, Notes, collections, carousel publication, blocking and pin visibility in browser tests where supported.
4. Keep real iPhone Safari checks as a manual release gate; CI simulation is not a substitute.
5. Delete synthetic accounts and test records when the disposable stack is stopped.
6. Keep PR #30 unmerged until hosted preview configuration and required mobile checks are complete. Production remains unchanged.
