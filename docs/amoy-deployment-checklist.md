# Deploying the receipt contract through MetaMask (Polygon Amoy)

Two accounts:

- **Account 1, the administrator:** your MetaMask. It deploys and administers
  the contract. FrostBound never sees its key or recovery phrase, and nothing
  is deployed until you click and then confirm in MetaMask.
- **Account 2, the automated publisher:** a separate account that holds only
  `SUBMITTER_ROLE`. The API signs with it to publish receipts, 10 at a time.

**Amoy only. Test POL has no value. Mainnet is not supported.** Not deployed by
this procedure: `FrostBoundRegistry` (Merkle roots) stays for later.

## Before you start

- [ ] MetaMask installed, with the account you want as administrator (about 90
      test POL on Amoy is plenty: a deployment costs about 0.04 POL).
- [ ] Account 2 is your existing publisher account
      `0x521345A470064991f6f028fb6De413f5f81C5094` (not your MetaMask
      administrator account). Nothing new to create. Keep its key in a file
      outside the repository (for example `~/.frostbound/publisher.key`,
      mode 600, containing `0x` + 64 hex characters). Never paste the key into
      chat or commit it. The account needs a little test POL for gas (about 1
      POL is plenty).
- [ ] The database is migrated (`npm run db:migrate --workspace @frostbound/api`,
      through 0011).
- [ ] Root `.env` has, at least:
  - `PURCHASE_RECEIPTS_ENABLED=true`
  - `POLYGON_AMOY_RPC_PRIMARY_SECRET_REF=` an Amoy RPC URL (`env:NAME` /
    `file:/path` also accepted)
  - `RECORD_PSEUDONYM_SECRET=` 32+ random bytes, backed up somewhere safe
  - `RECEIPT_ADMIN_ADDRESS=0xA23FE5d918bFbab298d4BDDA7f5Fcdb625091566`
  - `RECEIPT_PUBLISHER_ADDRESS=0x521345A470064991f6f028fb6De413f5f81C5094`
  - `PURCHASE_RECEIPT_PUBLISHER_ENABLED=true` and
    `RECEIPT_PUBLISHER_SIGNER_SECRET_REF=age-file:/path/to/publisher.key.age`
    (encrypted with `age`, unlocked by `~/.config/frostbound/age-identity.txt`;
    decrypted in memory only. The API refuses to start if decryption fails or
    the key is for another account. `file:` and `env:` also work.)
  - optional ceilings: `PURCHASE_RECEIPT_MAX_FEE_PER_GAS_GWEI` (150),
    `PURCHASE_RECEIPT_MAX_GAS` (600000), `PURCHASE_RECEIPT_MAX_TX_PER_HOUR` (60)
  - `PURCHASE_RECEIPT_CONTRACT_ADDRESS` left empty until after deployment
- [ ] Your Google account has the **admin** staff role.
- [ ] The artifact is current: `npm run export:receipt` produces no git change
      (a test also checks it).

## Deploy

1. Open FrostBound and sign in with Google.
2. Open the treasury room and **Chain**, or go to `/admin/chain`. The
   **Automatic publisher** card shows account 2's address (it does not yet hold
   the role).
   **You can deploy with both flags off.** `PURCHASE_RECEIPTS_ENABLED=false` and
   `PURCHASE_RECEIPT_PUBLISHER_ENABLED=false` still let the API read the RPC and
   the two pinned addresses, check a deployment and save its address (it needs
   the database, migrated to 0012). Nothing is recorded, followed or sent until
   you switch those flags on. Recording a published batch
   (`/v1/admin/chain/transactions`) stays refused while recording is off.
3. **1 · Wallet:** _Connect MetaMask_ and approve. You see your address and
   live Amoy POL balance. If MetaMask is on another network the page says so
   and offers _Switch to Polygon Amoy_. It re-reads if you switch account or
   network, and _Disconnect_ forgets the connection.
4. **2 · Receipt contract:** _Review deployment_. Check the contract name,
   network (Polygon Amoy, 80002), deploying wallet, constructor arguments
   (admin = account 1 `0xA23F…1566`, submitter = account 2 `0x5213…5094`,
   24 h admin transfer delay), bytecode hash, gas estimate and the maximum POL
   it can cost.

   **Safeguards.** The page refuses to review or deploy ("Deployment is
   blocked") unless `RECEIPT_ADMIN_ADDRESS` and `RECEIPT_PUBLISHER_ADDRESS` are
   both set, valid and different, and MetaMask is connected to the
   administrator. There is no fallback that makes your wallet the submitter. It
   checks the connected account again just before asking MetaMask to sign.

5. Click **Deploy to Polygon Amoy**, then **Confirm** in the MetaMask window.
6. The page waits for 5 confirmations and sends the creation transaction to the
   server, which checks it independently and saves the address only if: it
   succeeded; the runtime code hash is this repository's build; the sender is
   `RECEIPT_ADMIN_ADDRESS`; account 1 holds the admin and pauser roles and not
   the submitter role; account 2 holds the submitter role and neither the admin
   nor the pauser role.
7. The page shows the contract address and links to it on Amoy Polygonscan. The
   publisher card now shows "Holds submitter role: Yes".

### Optional: verify the source on Polygonscan

On the contract's Polygonscan page choose _Verify and Publish_, compiler 0.8.28
(commit `7893614a`), _Solidity (Standard-Json-Input)_, and upload
`apps/web/public/contracts/FrostBoundPurchaseReceipt.standard-input.json` (also
served at `/contracts/FrostBoundPurchaseReceipt.standard-input.json`). The page
shows the ABI-encoded constructor arguments to paste in.

### Optional: pin the address

Add `PURCHASE_RECEIPT_CONTRACT_ADDRESS=0x…` to `.env` and restart the API. If
unset, the server uses the latest deployment saved above.

## Publishing

1. Players buy things; each purchase appears as **Pending** in their Purchase
   History.
2. The publisher sends them automatically every 15 seconds, at most 10 per
   transaction: 23 pending receipts take three transactions (10, 10, 3). A
   refund goes alone, after its purchase is confirmed. The publisher does
   nothing while the contract is paused or its account lacks the role, and the
   card shows why.
3. After 5 confirmations the receipts turn **Confirmed** for players, with the
   hash and an Amoy Polygonscan link.
4. **4 · Published transactions** lists every transaction and its status.

Manual fallback: with no publisher configured, a wallet that holds the
submitter role can tick up to 10 receipts under **3 · Publish receipts**, review
the gas estimate and sign in MetaMask. A hash saved in the browser is offered
again if the page was closed after signing.

## Checks after deploying

- [ ] The contract's Polygonscan page shows your wallet as creator.
- [ ] A test purchase appears as Pending, then Confirmed within a minute or two
      without anyone pressing anything.
- [ ] The transaction's "From" on Polygonscan is account 2, not your MetaMask.
- [ ] A different player can open that receipt's public data and verify it.
- [ ] `git status` shows no key file in the repository.

## If something goes wrong

| Symptom                          | What it means                                                  |
| -------------------------------- | -------------------------------------------------------------- |
| "Wrong network"                  | MetaMask is not on Amoy; use the switch button                 |
| "Not enough POL"                 | Top up from an Amoy faucet                                     |
| You reject in MetaMask           | Nothing was sent; try again                                    |
| Publisher card: "Holds role: No" | Deployed with another submitter; redeploy, or grant the role   |
| Publisher: "contract is paused"  | The administrator paused it; unpause from MetaMask             |
| Publisher: out of gas or funds   | Send account 2 more test POL                                   |
| Publisher: "above the ceiling"   | Fees spiked; it waits. Raise the gwei ceiling if you accept it |
| Publisher: "Hourly limit"        | Safety cap hit; it resumes within the hour                     |
| API restarted mid-publish        | Nothing to do: the next pass finishes the saved transaction    |
| Server cannot reach the chain    | RPC down; purchases are unaffected; the publisher retries      |
| Receipts return to Pending       | A reorganisation or revert; the publisher sends them again     |
