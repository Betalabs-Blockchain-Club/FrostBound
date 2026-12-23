# Secret Santa

Registered players are paired two by two and can exchange private messages with
their partner. Neon PostgreSQL is the source of truth. No Snowflakes, items,
purchases, receipts or chain activity are involved.

## How it works
1. An administrator opens registration (Admin > Events > Secret Santa).
2. Players join from the Secret Santa satchel in the village.
3. The administrator closes registration, then starts pairing. Everyone
   registered and not yet paired is shuffled (crypto-random Fisher-Yates) and
   paired; people who blocked each other in the Post Office are not put together.
4. With an odd number one player is left over and sees a "waiting for a partner"
   status. If registration is reopened, others join and pairing is run again,
   only the unpaired are matched. **Existing pairs are never reshuffled.**
5. Pairs read and write messages. Revisiting the page, refreshing or restarting
   the API changes nothing, because pairs and messages are rows in the database.

## Schema (`apps/api/migrations/0014_secret_santa.sql`, rollback in `migrations/rollback/`)
| Table | Purpose | Rules the database enforces |
|---|---|---|
| `secret_santa_events` | One row per event; status `open` or `closed` | status check; the newest row is the current event |
| `secret_santa_pairs` | A pair | belongs to one event |
| `secret_santa_participants` | A player in an event | primary key `(event_id, player_id)`: a player is in one row per event; `pair_slot` 1 or 2, unique per pair: **at most two per pair**; `pair_id` and `pair_slot` set together; a player cannot be their own partner because the two slots are two rows of two players |
| `secret_santa_messages` | A message | body 1 to 500 characters; belongs to a pair; ordered by `seq` |
| `secret_santa_reports` | A player's report | one report per player per message; reason from a fixed list |

Indexes: pairs by event, participants by player, messages by `(pair_id, seq)` and
by `(sender_id, created_at)` (rate limiting), reports by `(status, created_at)`.

Pairing is a **maximum matching** (Edmonds' blossom algorithm in `pairing.ts`),
started from a random order: as many pairs as the allowed relationships make
possible, never a pair where either player blocked the other, and people with
no allowed partner left unpaired instead of forced together. A plain greedy
pass can strand people that a different choice would have paired; this cannot.

Idempotency and races: pairing locks the event row (`FOR UPDATE`) and the waiting
participants, so concurrent requests run one after another and later ones find
nobody left (verified with six simultaneous requests). Joining takes a share lock
on the event so it cannot interleave with a close or pairing, and is
`ON CONFLICT DO NOTHING`. Reports are `ON CONFLICT DO NOTHING`.

## Endpoints (all need Firebase sign-in; feature flag `secretSanta`)
Player, always acting as the signed-in player; **the pair is found from who is
signed in and is never taken from the request**:

| Method and path | What it does | Rules |
|---|---|---|
| `GET /v1/secret-santa/me` | status (`closed`, `open`, `registered`, `waiting`, `paired`) and partner name and avatar | partner shown only to the paired player |
| `POST /v1/secret-santa/join` | join | 409 `REGISTRATION_CLOSED` unless open; 409 `PROFILE_REQUIRED` if profile unfinished; repeat is harmless |
| `POST /v1/secret-santa/leave` | leave | 409 `ALREADY_PAIRED` once paired |
| `GET /v1/secret-santa/messages?after=<cursor>` | the pair's messages, oldest first, 200 at most | 403 `NOT_PAIRED` unless in a pair |
| `POST /v1/secret-santa/messages` | send `{content}` | 403 `NOT_PAIRED`; body must be exactly `{content}`; cleaned and 1 to 500 characters; 429 over 1 per 2 s, 8 per minute, 60 per hour |
| `POST /v1/secret-santa/messages/:id/report` | report the partner's message `{reason, details?}` | the message must be the partner's, in the reporter's pair; otherwise 404 (no hint whether it exists) |

Staff:

| Method and path | Role | What |
|---|---|---|
| `GET /v1/admin/secret-santa/overview` | admin | counts only: registration state, participants, pairs, paired, unpaired, messages, open reports. **No message text.** |
| `POST /v1/admin/secret-santa/registration` | admin | `{open, reason}` open or close |
| `POST /v1/admin/secret-santa/pair` | admin | `{reason}`; needs registration closed; repeat creates nothing |
| `GET /v1/admin/secret-santa/reports` | admin or moderator | open reports, with the **reported message only** |
| `POST /v1/admin/secret-santa/reports/:id` | admin or moderator | `{action: dismiss \| resolve \| remove_message, reason}`; removal blanks the text for both players |

Every staff action is written to the audit log (`secret_santa_open`,
`secret_santa_close`, `secret_santa_pair`, `secret_santa_remove_message`, ...).
The existing per-IP and per-user rate limits apply as well. The old
`/v1/secret-santa/participation` and `/v1/admin/secret-santa/draw` routes are gone
(they were one-directional, in-memory and lost on restart).

## Message text
Stored as plain text after: Unicode normalisation, removal of control, zero-width
and direction-override characters, removal of HTML-like tags (`<3` and `a < b`
survive), tidy blank lines, trim. The web app shows it as text, never as HTML.

## Code
API `apps/api/src/modules/secret-santa/` (`pairing.ts`, `text.ts`, `repository.ts`
in-memory for development and tests, `postgres.ts`, `service.ts`, `routes.ts`).
Contracts `packages/contracts/src/secretSanta.ts`. Web
`apps/web/src/features/secretSanta/` and `features/admin/SecretSantaAdmin.tsx`.

## Tests
`pairing.test.ts` (fairness over 5,000 runs, no self or double pairs, odd counts),
`text.test.ts`, `secretSanta.test.ts` (HTTP: pairing, privacy between pairs,
messages, rate limits, reports, moderation), `santa.db.test.ts` (PostgreSQL 16:
constraints, concurrency, restart, isolation; runs when `TEST_DATABASE_URL` is
set), web unit tests, and a Playwright test on desktop and mobile layouts.

## Limitations
- Anyone can send to their partner for as long as the event is current; a
  participant cannot ask for a new partner, and a pair cannot be dissolved from
  the admin screen.
- Messages are not end-to-end encrypted: moderators can read a reported message,
  and a database administrator can read all of them.
- Notifications are not sent: the page checks for new messages every 15 seconds
  while it is open.
- The admin screens were type-checked and exercised through the API tests, but
  not driven in a browser.

## Applying migration 0014 to Neon (needs your approval; not done)

What it is: five new tables and their indexes (`CREATE ... IF NOT EXISTS`, so
running it twice is harmless). It touches no existing table: the only references
into existing tables are foreign keys to `players(id)`. Checked locally on
PostgreSQL 16: all 14 migrations apply from empty, apply again unchanged, and
the 0014 rollback followed by a re-apply works. It uses only core features (no
extensions, no `CREATE INDEX CONCURRENTLY`), so any Neon Postgres 14 to 17
project accepts it. The version of your Neon project was not checked.

Do it on a **Neon branch** first (Neon console > Branches > Create branch from
the development branch), then, using that branch's connection string:

```sh
# 1. What is applied now (expect versions up to 0013_admin_audit_log.sql)
psql "$BRANCH_URL" -c "select version from schema_migrations order by version desc limit 3"

# 2. Apply. The runner reads DATABASE_URL (a root .env value works too).
DATABASE_URL="$BRANCH_URL" npm run db:migrate --workspace @frostbound/api
# expect exactly: Applied migration 0014_secret_santa.sql

# 3. Verify
psql "$BRANCH_URL" -c "select version from schema_migrations where version like '0014%'"          # 1 row
psql "$BRANCH_URL" -c "\dt secret_santa_*"                                                         # 5 tables
psql "$BRANCH_URL" -c "select conname from pg_constraint where conrelid = 'secret_santa_participants'::regclass order by 1"
psql "$BRANCH_URL" -c "select count(*) from secret_santa_events"                                   # 0

# 4. Run it again: nothing should apply (it is recorded)
DATABASE_URL="$BRANCH_URL" npm run db:migrate --workspace @frostbound/api

# 5. Point a local API at the branch and walk the flow: admin opens registration,
#    two accounts join, admin closes and pairs, the two exchange a message.
```

Undo on the branch: `psql "$BRANCH_URL" -f apps/api/migrations/rollback/0014_secret_santa.sql`
(drops the five tables and the version row; export messages first if they matter).
Only after the branch is happy, repeat steps 1 to 4 against the development
database, and later production, each time with your approval.
