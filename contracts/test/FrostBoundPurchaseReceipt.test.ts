import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { describe, it } from "node:test";
import { network } from "hardhat";
import { getAddress, keccak256, toHex, zeroHash, type Hex } from "viem";
import { RECEIPT_ABI } from "@frostbound/contracts";

const { viem } = await network.create();
const client = await viem.getPublicClient();
const [admin, publisher, stranger] = await viem.getWalletClients();
const random32 = (): Hex => `0x${randomBytes(32).toString("hex")}`;
const AT = 1_797_206_400n;

const deploy = () =>
  viem.deployContract("FrostBoundPurchaseReceipt", [
    admin!.account.address,
    publisher!.account.address,
    0,
  ]);
type Contract = Awaited<ReturnType<typeof deploy>>;
const as = (contract: Contract, account: typeof admin) =>
  viem.getContractAt("FrostBoundPurchaseReceipt", contract.address, {
    client: { wallet: account! },
  });

type ContractError = Extract<
  Contract["abi"][number],
  { type: "error" }
>["name"];
const rejects = (
  call: Promise<unknown>,
  contract: Contract,
  error: ContractError,
) =>
  viem.assertions.revertWithCustomError(call as Promise<Hex>, contract, error);

const purchase = (id = random32()) =>
  [id, random32(), keccak256(toHex("warm_lantern")), 40n, AT, 1] as const;
const batch = (count: number) =>
  Array.from({ length: count }, () => ({
    purchaseId: random32(),
    playerReference: random32(),
    itemReference: keccak256(toHex("warm_lantern")),
    snowflakesSpent: 40n,
    purchasedAt: AT,
    schemaVersion: 1,
  }));
const refund = (purchaseId: Hex, id = random32()) =>
  [id, purchaseId, random32(), 40n, AT, 1] as const;
const mined = async (hash: Hex) => client.waitForTransactionReceipt({ hash });

describe("FrostBoundPurchaseReceipt", () => {
  it("emits one event per purchase and refuses a duplicate ID", async () => {
    const contract = await deploy();
    const server = await as(contract, publisher);
    const args = purchase();
    const receipt = await mined(await server.write.recordPurchase([...args]));
    const [event] = await contract.getEvents.PurchaseRecorded();
    assert.deepEqual(
      { ...event!.args },
      {
        purchaseId: args[0],
        playerReference: args[1],
        itemReference: args[2],
        snowflakesSpent: 40n,
        purchasedAt: AT,
        schemaVersion: 1,
      },
    );
    assert.equal(
      await contract.read.recordedAt([args[0]]),
      receipt.blockNumber,
    );
    await rejects(
      server.write.recordPurchase([...args]),
      contract,
      "AlreadyRecorded",
    );
    await rejects(
      server.write.recordPurchase([...purchase(args[0])]),
      contract,
      "AlreadyRecorded",
    );
  });

  it("refunds a recorded purchase once, linked to it", async () => {
    const contract = await deploy();
    const server = await as(contract, publisher);
    const [id] = purchase();
    await rejects(
      server.write.recordRefund([...refund(id)]),
      contract,
      "UnknownPurchase",
    );
    await server.write.recordPurchase([...purchase(id)]);
    const args = refund(id);
    await server.write.recordRefund([...args]);
    const [event] = await contract.getEvents.PurchaseRefunded();
    assert.equal(event!.args.refundId, args[0]);
    assert.equal(event!.args.purchaseId, id);
    assert.equal(await contract.read.refundOf([id]), args[0]);
    await rejects(
      server.write.recordRefund([...refund(id)]),
      contract,
      "AlreadyRefunded",
    );
    const [other] = purchase();
    await server.write.recordPurchase([...purchase(other)]);
    await rejects(
      server.write.recordRefund([...refund(other, id)]),
      contract,
      "AlreadyRecorded",
    );
    await rejects(
      server.write.recordRefund([...refund(other, other)]),
      contract,
      "UnknownPurchase",
    );
  });

  it("refuses empty values", async () => {
    const contract = await deploy();
    const server = await as(contract, publisher);
    const good = purchase();
    for (const [index, empty] of [
      [0, zeroHash],
      [1, zeroHash],
      [2, zeroHash],
      [3, 0n],
      [4, 0n],
      [5, 0],
    ] as const) {
      const bad: unknown[] = [...good];
      bad[index] = empty;
      await rejects(
        server.write.recordPurchase(bad as never),
        contract,
        "InvalidReceipt",
      );
    }
  });

  it("lets only the publisher record, and the admin revoke it", async () => {
    const contract = await deploy();
    for (const account of [stranger, admin])
      await rejects(
        (await as(contract, account)).write.recordPurchase([...purchase()]),
        contract,
        "AccessControlUnauthorizedAccount",
      );
    await contract.write.revokeRole([
      keccak256(toHex("SUBMITTER_ROLE")),
      publisher!.account.address,
    ]);
    await rejects(
      (await as(contract, publisher)).write.recordPurchase([...purchase()]),
      contract,
      "AccessControlUnauthorizedAccount",
    );
  });

  it("lets one wallet hold every role, still revocable and transferable", async () => {
    const one = await viem.deployContract("FrostBoundPurchaseReceipt", [
      admin!.account.address,
      admin!.account.address,
      3600,
    ]);
    const me = admin!.account.address;
    assert.equal(await one.read.defaultAdmin(), getAddress(me));
    for (const role of ["SUBMITTER_ROLE", "PAUSER_ROLE"])
      assert.equal(await one.read.hasRole([keccak256(toHex(role)), me]), true);
    assert.equal(await one.read.hasRole([zeroHash, me]), true);
    await one.write.recordPurchase([...purchase()]);
    await one.write.recordPurchases([[...batch(2)]]);
    // Roles are still separate, so the submitter can be moved later.
    await one.write.revokeRole([keccak256(toHex("SUBMITTER_ROLE")), me]);
    await rejects(
      one.write.recordPurchase([...purchase()]),
      one,
      "AccessControlUnauthorizedAccount",
    );
    // The admin cannot be handed over before the delay has passed.
    await one.write.beginDefaultAdminTransfer([stranger!.account.address]);
    await rejects(
      (await as(one, stranger)).write.acceptDefaultAdminTransfer(),
      one,
      "AccessControlEnforcedDefaultAdminDelay",
    );
    assert.equal(await one.read.defaultAdminDelay(), 3600);
  });

  it("records a batch of up to ten, one event each", async () => {
    const contract = await deploy();
    const server = await as(contract, publisher);
    for (const count of [1, 5, 10]) {
      const items = batch(count);
      const receipt = await mined(await server.write.recordPurchases([items]));
      const events = await contract.getEvents.PurchaseRecorded(
        {},
        { fromBlock: receipt.blockNumber, toBlock: receipt.blockNumber },
      );
      assert.equal(events.length, count);
      events.forEach((event, i) => {
        assert.equal(event.args.purchaseId, items[i]!.purchaseId);
        assert.equal(event.args.playerReference, items[i]!.playerReference);
        assert.equal(event.args.itemReference, items[i]!.itemReference);
        assert.equal(event.args.snowflakesSpent, items[i]!.snowflakesSpent);
        assert.equal(event.args.purchasedAt, AT);
        assert.equal(event.args.schemaVersion, 1);
      });
      for (const item of items)
        assert.equal(
          await contract.read.recordedAt([item.purchaseId]),
          receipt.blockNumber,
        );
    }
    assert.equal(await contract.read.MAX_BATCH(), 10n);
  });

  it("refuses empty, oversized, repeated and invalid batches whole", async () => {
    const contract = await deploy();
    const server = await as(contract, publisher);
    await rejects(server.write.recordPurchases([[]]), contract, "InvalidBatch");
    await rejects(
      server.write.recordPurchases([batch(11)]),
      contract,
      "InvalidBatch",
    );
    // Repeated inside one batch: nothing at all is recorded.
    const items = batch(3);
    await rejects(
      server.write.recordPurchases([[items[0]!, items[1]!, items[0]!]]),
      contract,
      "AlreadyRecorded",
    );
    assert.equal(await contract.read.recordedAt([items[0]!.purchaseId]), 0n);
    assert.equal(await contract.read.recordedAt([items[1]!.purchaseId]), 0n);
    // Repeated from an earlier transaction.
    await server.write.recordPurchase([...purchase(items[2]!.purchaseId)]);
    await rejects(
      server.write.recordPurchases([items]),
      contract,
      "AlreadyRecorded",
    );
    assert.equal(await contract.read.recordedAt([items[0]!.purchaseId]), 0n);
    // One invalid entry rejects the batch.
    const fresh = batch(3);
    await rejects(
      server.write.recordPurchases([
        [fresh[0]!, { ...fresh[1]!, snowflakesSpent: 0n }, fresh[2]!],
      ]),
      contract,
      "InvalidReceipt",
    );
    assert.equal(await contract.read.recordedAt([fresh[0]!.purchaseId]), 0n);
  });

  it("lets only a submitter publish a batch, and not while paused", async () => {
    const contract = await deploy();
    await rejects(
      (await as(contract, stranger)).write.recordPurchases([batch(1)]),
      contract,
      "AccessControlUnauthorizedAccount",
    );
    await rejects(
      (await as(contract, admin)).write.recordPurchases([batch(1)]),
      contract,
      "AccessControlUnauthorizedAccount",
    );
    const server = await as(contract, publisher);
    await contract.write.pause();
    await rejects(
      server.write.recordPurchases([batch(1)]),
      contract,
      "EnforcedPause",
    );
  });

  it("pauses and resumes; only the admin resumes", async () => {
    const contract = await deploy();
    const server = await as(contract, publisher);
    await contract.write.pause();
    await rejects(
      server.write.recordPurchase([...purchase()]),
      contract,
      "EnforcedPause",
    );
    await rejects(
      server.write.unpause(),
      contract,
      "AccessControlUnauthorizedAccount",
    );
    await contract.write.unpause();
    await server.write.recordPurchase([...purchase()]);
  });

  it("cannot receive or send POL", async () => {
    const contract = await deploy();
    await assert.rejects(
      admin!.sendTransaction({ to: contract.address, value: 1n }),
    );
    for (const item of contract.abi) {
      const type: string = item.type;
      assert.ok(type !== "fallback" && type !== "receive", type);
      if (item.type === "function") {
        const mutability: string = item.stateMutability;
        assert.notEqual(mutability, "payable", item.name);
      }
    }
  });

  it("matches the ABI the server calls it with", async () => {
    const contract = await deploy();
    for (const wanted of RECEIPT_ABI) {
      const found = contract.abi.find(
        (item) => "name" in item && item.name === wanted.name,
      );
      assert.ok(found, wanted.name);
      assert.deepEqual(
        (found as { inputs: { type: string }[] }).inputs.map((i) => i.type),
        wanted.inputs.map((i) => i.type),
        wanted.name,
      );
    }
  });

  it("measures gas for up to 1,600 purchases", async (t) => {
    const contract = await deploy();
    const server = await as(contract, publisher);
    const deployment = await viem.sendDeploymentTransaction(
      "FrostBoundPurchaseReceipt",
      [admin!.account.address, publisher!.account.address, 0],
    );
    const deployGas = (await mined(deployment.deploymentTransaction.hash))
      .gasUsed;
    let total = 0n;
    let first: Hex | undefined;
    const marks: string[] = [];
    for (let count = 1; count <= 1600; count += 1) {
      const args = purchase();
      first ??= args[0];
      const used = (await mined(await server.write.recordPurchase([...args])))
        .gasUsed;
      total += used;
      assert.ok(used < 80_000n, `${used}`);
      if ([1, 100, 500, 1000, 1600].includes(count))
        marks.push(`${count}=${total}`);
    }
    const refundGas = (
      await mined(await server.write.recordRefund([...refund(first!)]))
    ).gasUsed;
    const batches: string[] = [];
    for (const count of [1, 5, 10]) {
      const used = (
        await mined(await server.write.recordPurchases([batch(count)]))
      ).gasUsed;
      batches.push(`${count}=${used}`);
    }
    t.diagnostic(
      `GAS deploy=${deployGas} refund=${refundGas} purchases ${marks.join(" ")} batches ${batches.join(" ")}`,
    );
  });
});
