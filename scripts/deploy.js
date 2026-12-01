const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { ethers, artifacts, network } = require("hardhat");

async function deploy() {
  const isSepolia = network.name === "sepolia";
  if (isSepolia && (!process.env.SEPOLIA_RPC_URL || !process.env.SEPOLIA_PRIVATE_KEY)) {
    throw new Error("Set SEPOLIA_RPC_URL and SEPOLIA_PRIVATE_KEY in .env before deploying.");
  }
  const { chainId } = await ethers.provider.getNetwork();
  const expectedChain = isSepolia ? 11155111n : 31337n;
  if (chainId !== expectedChain) throw new Error(`Expected chain ${expectedChain}, received ${chainId}.`);

  const signers = await ethers.getSigners();
  if (signers.length < (isSepolia ? 1 : 4)) {
    throw new Error(isSepolia ? "A deployment account is required." : "Start the local node with four unlocked accounts.");
  }
  const [client, freelancer, arbitrator, outsider] = signers;
  if (isSepolia && await ethers.provider.getBalance(client.address) === 0n) {
    throw new Error("The deployment account needs Sepolia test ETH.");
  }
  const projectRoot = path.join(__dirname, "..");
  const sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], { cwd: projectRoot, encoding: "utf8" }).trim();
  const sourceDirty = execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], {
    cwd: projectRoot, encoding: "utf8"
  }).trim().length > 0;
  const sourceHash = createHash("sha256")
    .update(fs.readFileSync(path.join(projectRoot, "contracts", "TrustEscrow.sol"))).digest("hex");
  const { abi, deployedBytecode } = await artifacts.readArtifact("TrustEscrow");
  const factory = await ethers.getContractFactory("TrustEscrow", client);
  const contract = await factory.deploy();
  const receipt = await contract.deploymentTransaction().wait(isSepolia ? 2 : 1);
  const participants = isSepolia ? {} : {
    client: client.address,
    freelancer: freelancer.address,
    arbitrator: arbitrator.address,
    outsider: outsider.address
  };

  const runtimeCode = await ethers.provider.getCode(await contract.getAddress());
  if (runtimeCode !== deployedBytecode) throw new Error("Deployed code differs from the compiled contract.");
  const metadata = {
    contractName: "TrustEscrow",
    address: await contract.getAddress(),
    chainId: Number(chainId),
    network: network.name,
    deployer: client.address,
    deploymentTransaction: receipt.hash,
    blockNumber: receipt.blockNumber,
    blockHash: receipt.blockHash,
    sourceCommit,
    sourceDirty,
    sourceHash,
    runtimeCodeHash: ethers.keccak256(runtimeCode),
    participants,
    abi
  };
  const directory = path.join(__dirname, "..", "deployments");
  const filename = path.join(directory, `${chainId}.json`);
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(filename, `${JSON.stringify(metadata, null, 2)}\n`);

  console.log(`TrustEscrow: ${metadata.address}`);
  console.log(`Chain: ${chainId}, deployment: ${receipt.hash}`);
  if (!isSepolia) console.table(participants);
  if (isSepolia) console.log(`Explorer: https://sepolia.etherscan.io/address/${metadata.address}`);
  console.log(`Address and ABI: deployments/${chainId}.json`);
  return { contract, participants, receipt, signers, metadata };
}

if (require.main === module) {
  deploy().catch((error) => {
    console.error(error.shortMessage || error.message);
    process.exitCode = 1;
  });
}

module.exports = { deploy };
