const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { ethers, artifacts } = require("hardhat");

async function checkDeployment() {
  const { chainId } = await ethers.provider.getNetwork();
  if (chainId !== 31337n && chainId !== 11155111n) throw new Error("Unsupported deployment network.");
  const filename = path.join(__dirname, "..", "deployments", `${chainId}.json`);
  if (!fs.existsSync(filename)) throw new Error(`Missing deployments/${chainId}.json; deploy the contract first.`);
  const metadata = JSON.parse(fs.readFileSync(filename, "utf8"));
  if (metadata.chainId !== Number(chainId) || metadata.contractName !== "TrustEscrow") {
    throw new Error("Deployment metadata belongs to a different chain or contract.");
  }
  const address = ethers.getAddress(metadata.address);
  const code = await ethers.provider.getCode(address);
  if (code === "0x") throw new Error("No contract at this address; redeploy after resetting the local node.");
  const artifact = await artifacts.readArtifact("TrustEscrow");
  const expectedHash = ethers.keccak256(artifact.deployedBytecode);
  if (ethers.keccak256(code) !== expectedHash || metadata.runtimeCodeHash !== expectedHash) {
    throw new Error("Contract code is outdated; compile, redeploy and refresh the DApp metadata.");
  }
  if (JSON.stringify(metadata.abi) !== JSON.stringify(artifact.abi)) {
    throw new Error("The saved ABI differs from the compiled contract.");
  }
  const sourceHash = createHash("sha256")
    .update(fs.readFileSync(path.join(__dirname, "..", "contracts", "TrustEscrow.sol"))).digest("hex");
  if (metadata.sourceHash !== sourceHash) {
    throw new Error("The saved source hash differs from the current Solidity source.");
  }
  const receipt = await ethers.provider.getTransactionReceipt(metadata.deploymentTransaction);
  if (!receipt || receipt.status !== 1 || receipt.contractAddress !== address ||
      receipt.blockNumber !== metadata.blockNumber || receipt.blockHash !== metadata.blockHash) {
    throw new Error("The deployment receipt no longer matches this chain.");
  }
  console.log(`Verified TrustEscrow ${address} on chain ${chainId}.`);
  console.log(`Source commit: ${metadata.sourceCommit}${metadata.sourceDirty ? " (modified files)" : ""}`);
  return metadata;
}

if (require.main === module) {
  checkDeployment().catch((error) => {
    console.error(error.shortMessage || error.message);
    process.exitCode = 1;
  });
}

module.exports = { checkDeployment };
