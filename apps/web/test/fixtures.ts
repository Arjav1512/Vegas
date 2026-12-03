// Shared TableView pieces for web unit tests: one place to update when the protocol grows.
import type { TableView } from "@vegas/protocol";

export const CONFIG: TableView["config"] = {
  variant: "NLHE",
  smallBlind: 1,
  bigBlind: 2,
  maxSeats: 2,
  minBuyIn: 40,
  actionTimeoutSec: 30,
  betweenHandsSec: 5,
  timeBankSec: 30,
  timeBankRefillHands: 10,
  autoApprove: false,
  showHandStrength: true,
  chatEnabled: true,
  guestChat: true,
  liveLog: false,
};

export const YOU: TableView["you"] = {
  alias: "sp_a",
  nickname: "Ana",
  isHost: true,
  seat: 1,
  pendingChips: 0,
  request: null,
  handLabel: null,
  timeBankSec: 30,
  isCohost: false,
  canManage: true,
  muted: false,
  canChat: true,
};
