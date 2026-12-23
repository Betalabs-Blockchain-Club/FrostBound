import { SANTA_MESSAGE_MAX_LENGTH } from "@frostbound/contracts";

export type Cleaned =
  { ok: true; value: string } | { ok: false; message: string };

// Characters that hide or reorder text: zero-width marks, bidi overrides.
const HIDDEN = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
// Markup such as <b> or </div> or <!--, but not "<3" or "a < b".
const TAGS = /<\/?[a-zA-Z!][^>]*>/g;

/**
 * Makes a message safe to store and show. The page also renders it as plain
 * text, never as HTML; this removes what could trick a reader or a log:
 * markup, control and hidden characters, runaway blank lines.
 */
export function cleanMessage(raw: unknown): Cleaned {
  if (typeof raw !== "string")
    return { ok: false, message: "Write a message first" };
  // Bounds the work below before any pattern runs.
  if (raw.length > SANTA_MESSAGE_MAX_LENGTH * 8)
    return { ok: false, message: tooLong() };
  const value = raw
    .normalize("NFC")
    .replace(/\r\n?/g, "\n")
    .replace(HIDDEN, "")
    .replace(CONTROL, "")
    .replace(TAGS, "")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (value.length === 0)
    return { ok: false, message: "Write a message first" };
  if ([...value].length > SANTA_MESSAGE_MAX_LENGTH)
    return { ok: false, message: tooLong() };
  return { ok: true, value };
}

function tooLong() {
  return `Keep it to ${SANTA_MESSAGE_MAX_LENGTH} characters or fewer`;
}

/** A short free-text note on a report; same treatment, may be empty. */
export function cleanDetails(raw: unknown): string | undefined {
  if (raw === undefined || (typeof raw === "string" && raw.trim() === ""))
    return "";
  if (typeof raw !== "string" || raw.length > 4000) return undefined;
  // Long notes are shortened, not refused: the report itself still counts.
  const cleaned = cleanMessage([...raw].slice(0, 500).join(""));
  return cleaned.ok ? cleaned.value : "";
}
