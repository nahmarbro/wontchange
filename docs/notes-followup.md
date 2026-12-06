# Deferred Notes upgrade

Paused at owner's request. The standalone text Notes implementation lives on `wontchange-chat-notes` and is not merged by this change.

- Photo and GIF attachments with private storage and moderation.
- Music attachments with rights confirmation and moderation.
- Contact audience enforcement, including blocking and suspended accounts.
- Replies through authorized existing direct-message conversations.
- Integration and end-to-end tests after the standalone feature is merged.

Do not duplicate the standalone implementation. Reconcile with main before resuming. The standalone database schema still needs deployment and verification.
