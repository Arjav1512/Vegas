// Privacy-notice sentences that make factual claims about what Vegas stores. Kept here as plain strings (no DOM,
// no browser imports) so legalText.test.ts can check them; Legal.tsx renders them verbatim. Update both the string
// and LEGAL_UPDATED in Legal.tsx when the facts change.

/** Game history that is persisted. Chat is deliberately absent: it is never written to the log or the database. */
export const PRIVACY_GAME_HISTORY =
  "seats, chips, actions and the hands played at each table. Your own cards are stored encrypted and shown only to " +
  "you during the hand. After the session, players dealt into the same hand can verify its shuffle, which shows every " +
  "card dealt in it, including yours. A table's history can't be edited afterwards, so nicknames stay in session " +
  "results and hand history.";

/** Chat is live-only: broadcast, held briefly in the server's memory, never persisted, dropped at session end. */
export const PRIVACY_CHAT =
  "Chat messages aren't kept. They're shown live and held only briefly in the game server's memory — only the most " +
  "recent lines, so someone who joins mid-session sees them — and are never written to the database or the backups. " +
  "They're cleared when the session ends.";

/** What the app stores in the browser, beyond the sign-in session and the guest seat token. */
export const PRIVACY_BROWSER =
  "your sign-in session; as a guest, the token that keeps your seat; the nickname you last used; your display " +
  "preferences, such as theme and sound; table set-up drafts; and any invite links you've opened. If a table has " +
  "shuffle verification switched on, your browser also keeps that table's shuffle records, so you can check them " +
  "after the game. No advertising, no analytics and no tracking cookies.";
