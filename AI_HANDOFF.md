# Wontchange AI handoff

Active editor: Claude (once owner starts handoff). ChatGPT should not write to this branch until owner returns control. This is a cooperative protocol, not a technical lock.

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
