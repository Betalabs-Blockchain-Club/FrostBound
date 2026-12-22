# FROSTBOUND — Market Catalogue, Pricing, and Purchase Quote Specification

- **Issue:** `FB-23`
- **Network:** Polygon Amoy (`chainId: 80002`)
- **Display convention:** `1 Play Money = 0.005 POL` (`PLAY_MONEY_POL_RATE_WEI = 5000000000000000`)
- **Feature gate:** `PURCHASES_ENABLED=false` by default until organizer pricing sign-off and Amoy router verification (`FB-24`) are complete.

## 1. Pricing & Quote Rules

1. **Server-authoritative catalogue:** Prices and availability are resolved exclusively from `AUTHORITATIVE_MARKET_CATALOGUE` in `apps/api/src/modules/market/catalogue.ts`. Client-supplied amounts or recipients are rejected.
2. **Integer wei internally:** Canonical prices are stored and compared as integer wei strings via `playMoneyToWei()`. Floating-point arithmetic is never used.
3. **Bound purchase quotes:** Every quote binds `playerId`, SIWE-verified `walletAddress`, `itemId`, `amountWei`, `recipientAddress`, `chainId` (`80002`), CSPRNG `paymentReference` (32 bytes, zero PII), and `expiresAt`.
4. **Separate gas display:** Quotes return `amountWei` and non-guaranteed `estimatedGasWei` separately so UI displays item price and gas distinctly.
5. **Zero leaderboard points:** Every catalogue item enforces `leaderboardPoints: 0`.

## 2. Current Catalogue Snapshot

| Item ID                  | Category       | Compatible Anchors                        | Play Money | Canonical `priceWei`    | Points |
| ------------------------ | -------------- | ----------------------------------------- | ---------: | ----------------------- | -----: |
| `snowflake_ornament`     | `ornament`     | `cottage_window_left`, `cottage_door_wreath` |          1 | `5000000000000000`      |      0 |
| `golden_star`            | `ornament`     | `cottage_roof_peak`, `cottage_window_left`   |          2 | `10000000000000000`     |      0 |
| `cottage_window_glow`    | `lighting`     | `cottage_window_left`, `cottage_window_right`|          2 | `10000000000000000`     |      0 |
| `yard_wrapped_presents`  | `yard_decor`   | `cottage_front_yard`                      |          2 | `10000000000000000`     |      0 |
| `pine_wreath`            | `cottage_trim` | `cottage_door_wreath`                     |          3 | `15000000000000000`     |      0 |
| `yard_snowman`           | `yard_decor`   | `cottage_front_yard`                      |          3 | `15000000000000000`     |      0 |
| `warm_lantern`           | `lighting`     | `cottage_porch_lantern`                   |          5 | `25000000000000000`     |      0 |
| `cottage_roofline_lights`| `lighting`     | `cottage_front_eaves`                     |          5 | `25000000000000000`     |      0 |
| `grand_tree_decoration`  | `tree_decor`   | `cottage_hearth_mantel`                   |         10 | `50000000000000000`     |      0 |
| `yard_fir_tree`          | `tree_decor`   | `cottage_front_yard`                      |         10 | `50000000000000000`     |      0 |

## 3. Organizer Approval Sign-Off (`FB-23`)

| Decision Item                                   | Current Value in Code               | Status                     | Approver / Date |
| ----------------------------------------------- | ----------------------------------- | -------------------------- | --------------- |
| Catalogue item selection & anchor compatibility | 10 items (see Section 2)            | Pending organizer approval | —               |
| Play Money display rate                         | `1 Play Money = 0.005 POL`          | Pending organizer approval | —               |
| Item prices (`playMoneyPrice` / `priceWei`)     | `1–10` Play Money (`0.005–0.05 POL`)| Pending organizer approval | —               |
| Quote TTL                                       | `5 minutes` (`300000 ms`)           | Pending organizer approval | —               |
| Enable `PURCHASES_ENABLED`                      | `false` (default)                   | Pending FB-24 Amoy verify  | —               |
