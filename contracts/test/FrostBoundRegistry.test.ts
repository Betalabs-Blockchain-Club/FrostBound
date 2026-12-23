import assert from "node:assert/strict";
import { randomBytes, randomInt } from "node:crypto";
import { describe, it } from "node:test";
import { StandardMerkleTree } from "@openzeppelin/merkle-tree";
import { network } from "hardhat";
import { getAddress, keccak256, toHex, zeroHash, type Hex } from "viem";

const { viem } = await network.create();
const client = await viem.getPublicClient();
const [admin, submitter, stranger] = await viem.getWalletClients();
const SUBMITTER_ROLE = keccak256(toHex("SUBMITTER_ROLE"));

const random32 = (): Hex => `0x${randomBytes(32).toString("hex")}`;

const deploy = (delay = 0) =>
  viem.deployContract("FrostBoundRegistry", [
    admin!.account.address,
    submitter!.account.address,
    delay,
  ]);
type Registry = Awaited<ReturnType<typeof deploy>>;

const as = async (registry: Registry, account: typeof admin) =>
  viem.getContractAt("FrostBoundRegistry", registry.address, {
    client: { wallet: account! },
  });

const tree = (size: number) =>
  StandardMerkleTree.of(
    Array.from({ length: size }, (_, i) => [random32(), BigInt(i)]),
    ["bytes32", "uint256"],
  );

type RegistryError = Extract<
  Registry["abi"][number],
  { type: "error" }
>["name"];

const rejects = (
  call: Promise<unknown>,
  registry: Registry,
  error: RegistryError,
) =>
  viem.assertions.revertWithCustomError(call as Promise<Hex>, registry, error);

describe("FrostBoundRegistry", () => {
  it("records a batch once, with its time and an event", async () => {
    const registry = await deploy();
    const server = await as(registry, submitter);
    const id = random32();
    const root = random32();
    const hash = await server.write.submitBatch([id, root, 5, 1]);
    const receipt = await client.waitForTransactionReceipt({ hash });
    const block = await client.getBlock({ blockNumber: receipt.blockNumber });

    assert.deepEqual(await registry.read.getBatch([id]), {
      root,
      anchoredAt: block.timestamp,
      leafCount: 5,
      schema: 1,
    });
    const [event] = await registry.getEvents.BatchAnchored();
    assert.deepEqual(
      { ...event!.args },
      {
        batchId: id,
        root,
        leafCount: 5,
        schema: 1,
        anchoredAt: block.timestamp,
      },
    );
    await rejects(
      server.write.submitBatch([id, random32(), 5, 1]),
      registry,
      "BatchExists",
    );
    assert.equal((await registry.read.getBatch([id])).root, root);
  });

  it("refuses empty values", async () => {
    const registry = await deploy();
    const server = await as(registry, submitter);
    const id = random32();
    for (const args of [
      [zeroHash, random32(), 1, 1],
      [id, zeroHash, 1, 1],
      [id, random32(), 0, 1],
      [id, random32(), 1, 0],
    ] as const)
      await rejects(server.write.submitBatch(args), registry, "InvalidBatch");
  });

  it("lets only the submitter submit; not even the admin", async () => {
    const registry = await deploy();
    for (const account of [stranger, admin])
      await rejects(
        (await as(registry, account)).write.submitBatch([
          random32(),
          random32(),
          1,
          1,
        ]),
        registry,
        "AccessControlUnauthorizedAccount",
      );
  });

  it("lets the admin replace a stolen submitter key", async () => {
    const registry = await deploy();
    await rejects(
      (await as(registry, submitter)).write.grantRole([
        SUBMITTER_ROLE,
        stranger!.account.address,
      ]),
      registry,
      "AccessControlUnauthorizedAccount",
    );
    await registry.write.revokeRole([
      SUBMITTER_ROLE,
      submitter!.account.address,
    ]);
    await rejects(
      (await as(registry, submitter)).write.submitBatch([
        random32(),
        random32(),
        1,
        1,
      ]),
      registry,
      "AccessControlUnauthorizedAccount",
    );
  });

  it("lets one wallet hold both roles and keeps the admin hard to move", async () => {
    // One wallet may hold both roles; the transfer delay still applies.
    const one = await viem.deployContract("FrostBoundRegistry", [
      admin!.account.address,
      admin!.account.address,
      3600,
    ]);
    assert.equal(
      await one.read.hasRole([SUBMITTER_ROLE, admin!.account.address]),
      true,
    );
    await one.write.submitBatch([random32(), random32(), 1, 1]);
    const registry = await deploy(3600);
    assert.equal(
      await registry.read.defaultAdmin(),
      getAddress(admin!.account.address),
    );
    await registry.write.beginDefaultAdminTransfer([stranger!.account.address]);
    await rejects(
      (await as(registry, stranger)).write.acceptDefaultAdminTransfer(),
      registry,
      "AccessControlEnforcedDefaultAdminDelay",
    );
  });

  it("pauses new batches, not verification; only the admin resumes", async () => {
    const registry = await deploy();
    const server = await as(registry, submitter);
    const records = tree(3);
    const id = random32();
    await server.write.submitBatch([id, records.root as Hex, 3, 1]);

    await rejects(
      (await as(registry, stranger)).write.pause(),
      registry,
      "AccessControlUnauthorizedAccount",
    );
    await server.write.pause();
    await rejects(
      server.write.submitBatch([random32(), random32(), 1, 1]),
      registry,
      "EnforcedPause",
    );
    assert.equal(
      await registry.read.verify([
        id,
        records.leafHash(records.at(0)!) as Hex,
        records.getProof(0) as Hex[],
      ]),
      true,
    );
    await rejects(
      server.write.unpause(),
      registry,
      "AccessControlUnauthorizedAccount",
    );
    await registry.write.unpause();
    await server.write.submitBatch([random32(), random32(), 1, 1]);
  });

  it("accepts no POL and has no way to move any", async () => {
    const registry = await deploy();
    await assert.rejects(
      admin!.sendTransaction({ to: registry.address, value: 1n }),
    );
    assert.equal(await client.getBalance({ address: registry.address }), 0n);
    for (const item of registry.abi) {
      const type: string = item.type;
      assert.ok(type !== "fallback" && type !== "receive", type);
      if (item.type === "function") {
        const mutability: string = item.stateMutability;
        assert.notEqual(mutability, "payable", item.name);
      }
    }
  });

  it("verifies proofs from OpenZeppelin trees of many sizes", async () => {
    const registry = await deploy();
    const server = await as(registry, submitter);
    for (const size of [1, 2, 3, 7, 16, randomInt(17, 300), 2048]) {
      const records = tree(size);
      const id = random32();
      await server.write.submitBatch([id, records.root as Hex, size, 1]);
      const index = randomInt(size);
      const leaf = records.leafHash(records.at(index)!) as Hex;
      const proof = records.getProof(index) as Hex[];

      assert.equal(await registry.read.verify([id, leaf, proof]), true);
      assert.equal(await registry.read.verify([id, random32(), proof]), false);
      assert.equal(
        await registry.read.verify([random32(), leaf, proof]),
        false,
      );
      if (proof.length)
        assert.equal(
          await registry.read.verify([
            id,
            leaf,
            [random32(), ...proof.slice(1)],
          ]),
          false,
        );
    }
  });

  it("stays within the gas estimate", async (t) => {
    const registry = await deploy();
    const server = await as(registry, submitter);
    const used = async (hash: Hex) =>
      (await client.waitForTransactionReceipt({ hash })).gasUsed;
    const sizes: bigint[] = [];
    for (const count of [1, 2048])
      sizes.push(
        await used(
          await server.write.submitBatch([random32(), random32(), count, 1]),
        ),
      );
    const { deploymentTransaction } = await viem.sendDeploymentTransaction(
      "FrostBoundRegistry",
      [admin!.account.address, submitter!.account.address, 0],
    );
    const deployGas = await used(deploymentTransaction.hash);
    t.diagnostic(`GAS submitBatch=${sizes.join("/")} deploy=${deployGas}`);
    assert.ok(sizes.every((gas) => gas < 100_000n));
    assert.ok(deployGas < 1_500_000n);
  });
});
