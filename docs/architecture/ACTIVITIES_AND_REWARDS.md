# FROSTBOUND — Activities, Quests, and Reward Rules

- **Issue:** `FB-17`
- **Status:** Draft specification & authoritative catalogue (numeric tuning pending final organizer sign-off)
- **Reset timezone:** `Asia/Kolkata` (`UTC+05:30`)

## 1. Core Principles

1. **Server-authoritative rewards:** All resource grants, quest rewards, and leaderboard points are resolved exclusively on the backend from the canonical activity/quest catalogue. Clients never supply reward quantities, resource types, or point totals.
2. **Wallet-free core gameplay:** All free activities and daily quests are playable without connecting a wallet or spending POL.
3. **Zero leaderboard points for paid actions:** Paid POL purchases, Play Money prices, and diary entry length/disclosure **always award `0` leaderboard points**.
4. **Deterministic daily reset:** Timestamps are stored in UTC; daily cap buckets (`YYYY-MM-DD`) are computed in `Asia/Kolkata` (`DAILY_RESET_TIMEZONE`).

## 2. Free Resources

| Resource ID | Label | Earned From | Used For |
|---|---|---|---|
| `decorative_supplies` | Decorative Supplies | Quests and craft activities | Eligible cottage decoration slots |
| `snowflakes` | Snowflakes | Exploration and village activities | Free decorations and winter unlocks |
| `bells` | Bells | Daily quests and milestones | Non-paid unlocks and tree offerings |
| `gift_tokens` | Gift Tokens | Participation and quests | Eligible virtual gifts |
| `ingredients` | Ingredients | Free kitchen/foraging activities | Optional Kitchen recipes |
| `lanterns` | Lanterns | Shared community activities | Common Tree and village lighting milestones |

## 3. Activity Catalogue

| Activity ID | Title | Category | Location | Repeat | Daily Limit | Total Cap | Free Rewards | Points |
|---|---|---|---|---|---:|---:|---|---:|
| `daily_greeting` | Share a village greeting | `social` | `village_square` | `daily` | 1 | — | `2 snowflakes`, `1 bell` | 10 |
| `snowfall_walk` | Explore the snowy boardwalk | `exploration` | `frozen_lake` | `daily` | 1 | — | `3 snowflakes` | 10 |
| `lantern_lighting` | Light a pathway lantern | `community` | `common_tree` | `daily` | 1 | — | `2 lanterns`, `1 bell` | 15 |
| `pinecone_forage` | Gather winter craft supplies | `craft` | `pine_woods` | `daily` | 2 | — | `2 decorative_supplies`, `1 ingredients` | 10 |
| `cottage_first_visit` | Arrive at your winter cottage | `exploration` | `player_cottage` | `once` | 1 | 1 | `4 decorative_supplies`, `2 snowflakes` | 25 |
| `village_welcome_tour` | Meet Frosty at the square | `exploration` | `village_square` | `once` | 1 | 1 | `2 gift_tokens`, `2 bells` | 25 |

## 4. Quest Catalogue

| Quest ID | Title | Frequency | Required Activities | Target Count | Max Claims / Window | Free Rewards | Points |
|---|---|---|---|---:|---:|---|---:|
| `quest_daily_warmth` | Daily Village Warmth | `daily` | `daily_greeting`, `lantern_lighting` | 2 | 1 | `2 bells`, `1 gift_tokens`, `1 lanterns` | 30 |
| `quest_daily_crafter` | Daily Cottage Crafter | `daily` | `pinecone_forage`, `snowfall_walk` | 2 | 1 | `3 decorative_supplies`, `2 snowflakes` | 25 |
| `quest_welcome_settler` | Welcome to FrostBound | `milestone` | `cottage_first_visit`, `village_welcome_tour` | 2 | 1 | `3 bells`, `2 gift_tokens`, `2 lanterns` | 50 |

## 5. Caps, Deduplication, and Authority Rules

- **Idempotency:** Every completion submission requires a caller-provided `idempotencyKey`. Reusing the same `(playerId, idempotencyKey)` returns the already-recorded `ActivityEvent` without granting additional resources or points.
- **Daily cap enforcement:** An activity with `maxCompletionsPerDay: N` cannot be completed more than `N` times within the same `Asia/Kolkata` calendar day (`YYYY-MM-DD`).
- **One-time cap enforcement:** An activity with `repeat: "once"` (`maxCompletionsTotal: 1`) can be completed at most once per player across the entire event.
- **Paid purchase exclusion:** Purchase fulfillment (`sourceType: "paid_purchase"`) may grant owned cosmetic items into inventory, but `pointsAwarded` is enforced to `0` at both contract validation and ledger/scoring levels.

## 6. UI Fixtures

UI contributors (`FB-19` and others) should import `activityCatalogueFixtures` from `@frostbound/contracts`. Fixtures provide realistic activities, quests, resource balances, and reset window metadata so UI screens can render `available`, `completed`, `capped`, and `unavailable` states without duplicating reward logic in the browser.

## 7. Organizer Approval Sign-Off (`FB-17`)

The catalogue implementation and invariants are complete and tested. Record explicit organizer sign-off below before locking event scoring/economy rules:

| Decision Item                                   | Current Value in Code                                    | Status                      | Approver / Date |
| ----------------------------------------------- | -------------------------------------------------------- | --------------------------- | --------------- |
| Daily reset timezone (`DAILY_RESET_TIMEZONE`)   | `Asia/Kolkata` (`UTC+05:30`)                             | Pending organizer approval  | —               |
| Activity list, daily limits, and one-time caps  | 6 activities (see Section 3)                             | Pending organizer approval  | —               |
| Quest list, requirements, and claim limits      | 3 quests (see Section 4)                                 | Pending organizer approval  | —               |
| Free resource rewards & leaderboard point values| Server-authoritative (10–50 pts; see Sections 3–4)       | Pending organizer approval  | —               |
| Paid purchases award `0` leaderboard points     | Enforced in contract validation, ledger, and scoring     | Enforced invariant (locked) | —               |
