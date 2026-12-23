# Browser storage and account switching

What FrostBound keeps in the browser, whose it is, and what happens on sign-out.
When a session ends (sign-out, another tab signing out, expiry) the session
controller (`apps/web/src/session/sessionController.ts`) drops the Firebase
token holder and API client and runs every reset registered through
`onSessionEnd` (`session/sessionScope.ts`). The village and every signed-in
screen unmount first, so no React state survives either.

| Item                                                                                                                  | Where                                       | Scope                                                                                                           | On sign-out                                          |
| --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Saved avatar look, dressing-room preview                                                                              | in-memory `appearanceStore`                 | Player                                                                                                          | **Reset** (registered in `features/avatar/store.ts`) |
| Firebase user, ID token, API client                                                                                   | controller closure + Firebase's own storage | Player                                                                                                          | Dropped; Firebase clears its persistence             |
| Welcome-tour progress `frostbound.frosty.v1.<playerId>`                                                               | localStorage                                | Player, **keyed by player id**                                                                                  | Kept. Account B reads its own key, never A's         |
| Wallet "disconnected" flag `fb-chain-wallet-off`                                                                      | sessionStorage (one tab)                    | **Device/tab**: it records that someone pressed Disconnect on this tab's MetaMask link. It holds no player data | Kept on purpose (see below)                          |
| Unsubmitted transaction hashes `fb-chain-unsubmitted`                                                                 | localStorage                                | **Device**: transaction recovery for the admin publishing screen. Public on-chain hashes only                   | Kept on purpose (see below)                          |
| Pastime preferences `frostbound.*`, Secret Santa intro flag `frostbound.santa.introSeen`, graphics tier, music volume | localStorage                                | Device preferences (cosmetic)                                                                                   | Kept                                                 |

## Why the two chain items are not cleared

- **`fb-chain-wallet-off`** only stops the page from re-attaching to a MetaMask
  account automatically. Keeping it errs on the safe side: a different admin
  signing in on that tab has to press Connect themselves, so a wallet is never
  picked up silently. Clearing it would do the opposite. The wallet itself is
  a `WalletController` created and disposed with the chain screen, so no
  address survives a sign-out in memory.
- **`fb-chain-unsubmitted`** lists transactions that were sent to the chain but
  not yet recorded with the server, kept "in case this page is closed". It is
  recovery information. Clearing it on sign-out could lose the only record of
  a published batch, so it is deliberately left alone, and `sessionScope.test.ts`
  asserts that a session end does not touch it. It contains public transaction
  hashes, no player data. The screen is administrator-only, and recording a
  hash is authorised and checked by the server, so another admin seeing the
  entry cannot do anything the server would not allow them.

## Known limit

Two administrators sharing one browser profile share that recovery list and
those preferences. Making the list per-administrator would orphan existing
entries, so it is not done here; the list is cleared as each hash is recorded
or found reverted.
