import type { AvatarId, ISODateTime } from "./index.js";

/** Longest message, counted in characters (code points). */
export const SANTA_MESSAGE_MAX_LENGTH = 500;
export const SANTA_REPORT_REASONS = [
  "spam",
  "harassment",
  "unsafe",
  "other",
] as const;
export type SantaReportReason = (typeof SANTA_REPORT_REASONS)[number];

/** What a player sees of the person they are paired with. */
export interface SantaPartner {
  displayName: string;
  avatarId: AvatarId;
}

/**
 * Where a player stands in the current Secret Santa.
 * - `closed`: nothing is open and the player is not taking part.
 * - `open`: registration is open and the player has not joined.
 * - `registered`: joined; waiting for pairing to start.
 * - `waiting`: pairing has run and there was no one left to pair with; the
 *   player is paired as soon as another participant joins and pairing runs.
 * - `paired`: paired, with `partner` set.
 */
export type SantaStatus =
  "closed" | "open" | "registered" | "waiting" | "paired";

export interface SantaState {
  status: SantaStatus;
  registrationOpen: boolean;
  partner: SantaPartner | null;
  /** When the player was paired. */
  pairedAt: ISODateTime | null;
}

export interface SantaMessage {
  id: string;
  /** Whether the viewer wrote it. */
  mine: boolean;
  sender: SantaPartner;
  content: string;
  createdAt: ISODateTime;
  /** A moderator removed the text; `content` is then empty. */
  removed: boolean;
}

export interface SantaMessageList {
  messages: SantaMessage[];
  /** Pass back as `after` to fetch only newer messages. */
  cursor: string | null;
}

export interface SantaSendResult {
  message: SantaMessage;
  /** True for the sender's first message of this Secret Santa. */
  first: boolean;
}

/** Counts only. Message text never appears in the overview. */
export interface SantaOverview {
  status: "none" | "open" | "closed";
  eventId: string | null;
  participants: number;
  pairs: number;
  pairedParticipants: number;
  unpaired: number;
  messages: number;
  openReports: number;
}

export interface SantaPairingResult {
  created: number;
  overview: SantaOverview;
}

export interface SantaReport {
  id: string;
  messageId: string;
  reason: SantaReportReason;
  details: string;
  status: "open" | "resolved" | "dismissed";
  createdAt: ISODateTime;
  /** Shown only here, to moderators, for the reported message alone. */
  content: string;
  removed: boolean;
}

export type SantaModerationAction = "dismiss" | "resolve" | "remove_message";
