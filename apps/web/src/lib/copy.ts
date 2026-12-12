/** Friendly messages for error codes (design.md §13). Raw codes never reach the screen. */
const MESSAGES: Record<string, string> = {
  INVITE_INVALID: "This invite link is not valid. Ask the host for a new one.",
  INVITE_EXPIRED: "This invite link has expired. Ask the host for a new one.",
  NICKNAME_TAKEN: "Someone at this table already uses that nickname.",
  TABLE_FULL: "All seats are taken.",
  NOT_YOUR_TURN: "Hold on, it's not your turn yet.",
  ILLEGAL_ACTION: "That move isn't allowed right now.",
  BAD_AMOUNT: "That amount isn't allowed. Pick one between the limits shown.",
  STALE_HAND: "That hand has already moved on.",
  NO_HAND: "There's no hand in progress.",
  SEAT_TAKEN: "Someone just took that seat.",
  ALREADY_SEATED: "You already have a seat.",
  NOT_SEATED: "Take a seat first.",
  BUY_IN_TOO_SMALL: "That's below the table's minimum buy-in.",
  NOT_ENOUGH_PLAYERS: "At least two players with chips need to be seated.",
  NOT_HOST: "Only the host can do that.",
  HAND_IN_PROGRESS: "A hand is already in progress.",
  RATE_LIMITED: "Slow down a little and try again.",
  UNAUTHENTICATED: "This tab isn't seated at this table. Open the invite link to join.",
  VALIDATION: "Please check the details and try again.",
  FORBIDDEN_ORIGIN: "This site isn't allowed to use the table server.",
  ACCOUNT_REQUIRED: "Sign in to host a table.",
  CHIP_LIMIT: "That's over the chip limit for a stack or a session.",
  HOST_NOT_ALLOWED: "This account can't host tables right now.",
  // P5 (review pack): the hosting limits for verified accounts and the global cap on open tables.
  HOST_LIMIT: "You have 2 open tables. End one to create another.",
  HOST_DAILY_LIMIT: "You've created 10 tables in the last 24 hours. Try again later.",
  SERVER_FULL: "Vegas is full right now. Try again later.",
  ALREADY_LINKED: "That account already has a seat at this table.",
  UNAVAILABLE: "The table server is restarting. Try again in a moment.",
  TOO_MANY_CONNECTIONS: "This table is open in too many tabs. Close one, then reload this page.",
  TABLE_CROWDED: "This table is full of people already. Ask the host.",
  REMOVED: "The host removed you from this table.",
  INTERNAL: "Something went wrong. Try again.",
};

export function messageFor(code: string, fallback?: string): string {
  return MESSAGES[code] ?? fallback ?? "Something went wrong. Try again.";
}
