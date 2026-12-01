const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { ethers, artifacts, network } = require("hardhat");
const { checkDeployment } = require("../scripts/check-deployment");

describe("Diegimo duomenų patikra", function () {
  const filename = path.join(__dirname, "..", "deployments", "31337.json");
  let original;
  let metadata;

  function save(changes = {}) {
    fs.writeFileSync(filename, JSON.stringify({ ...metadata, ...changes }));
  }

  before(function () {
    original = fs.existsSync(filename) ? fs.readFileSync(filename) : undefined;
    fs.mkdirSync(path.dirname(filename), { recursive: true });
  });

  after(function () {
    if (original === undefined) fs.rmSync(filename, { force: true });
    else fs.writeFileSync(filename, original);
  });

  beforeEach(async function () {
    await network.provider.send("hardhat_reset");
    const escrow = await ethers.deployContract("TrustEscrow");
    const receipt = await escrow.deploymentTransaction().wait();
    const artifact = await artifacts.readArtifact("TrustEscrow");
    metadata = {
      contractName: "TrustEscrow",
      address: await escrow.getAddress(),
      chainId: 31337,
      deploymentTransaction: receipt.hash,
      blockNumber: receipt.blockNumber,
      blockHash: receipt.blockHash,
      sourceCommit: "test-fixture",
      sourceDirty: false,
      sourceHash: createHash("sha256")
        .update(fs.readFileSync(path.join(__dirname, "..", "contracts", "TrustEscrow.sol"))).digest("hex"),
      runtimeCodeHash: ethers.keccak256(artifact.deployedBytecode),
      abi: artifact.abi
    };
    save();
  });

  it("priima tikro diegimo kodą, ABI ir kvitą", async function () {
    assert.deepEqual(await checkDeployment(), metadata);
  });

  it("atmeta netinkamą grandinę ir sutarties pavadinimą", async function () {
    for (const changes of [{ chainId: 11155111 }, { contractName: "OtherContract" }]) {
      save(changes);
      await assert.rejects(checkDeployment, /different chain or contract/);
    }
  });

  it("atmeta adresą be sutarties kodo", async function () {
    save({ address: ethers.ZeroAddress });
    await assert.rejects(checkDeployment, /No contract at this address/);
  });

  it("atmeta pakeistą vykdomo kodo maišą", async function () {
    save({ runtimeCodeHash: ethers.ZeroHash });
    await assert.rejects(checkDeployment, /Contract code is outdated/);
  });

  it("atmeta pakeistą ABI", async function () {
    save({ abi: [] });
    await assert.rejects(checkDeployment, /saved ABI differs/);
  });

  it("atmeta pakeistą šaltinio maišą", async function () {
    save({ sourceHash: "0".repeat(64) });
    await assert.rejects(checkDeployment, /saved source hash differs/);
  });

  it("atmeta nežinomą diegimo transakciją", async function () {
    save({ deploymentTransaction: ethers.ZeroHash });
    await assert.rejects(checkDeployment, /receipt no longer matches/);
  });

  it("atmeta pakeistą diegimo bloką", async function () {
    for (const changes of [{ blockHash: ethers.ZeroHash }, { blockNumber: metadata.blockNumber + 1 }]) {
      save(changes);
      await assert.rejects(checkDeployment, /receipt no longer matches/);
    }
  });

  it("atmeta grandinėje pakeistą kodą", async function () {
    await network.provider.send("hardhat_setCode", [metadata.address, "0x60006000f3"]);
    await assert.rejects(checkDeployment, /Contract code is outdated/);
  });

  it("po mazgo perkūrimo reikalauja naujo diegimo", async function () {
    await network.provider.send("hardhat_reset");
    await assert.rejects(checkDeployment, /No contract at this address/);
  });
});
