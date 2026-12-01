const fs = require("node:fs");
const path = require("node:path");
const { ethers, artifacts, network } = require("hardhat");

async function deploy() {
  const { chainId } = await ethers.provider.getNetwork();
  if (chainId !== 31337n) throw new Error("This deployment script currently supports local chain 31337 only.");

  const signers = await ethers.getSigners();
  if (signers.length < 4) throw new Error("Start the local node with at least four unlocked accounts.");
  const [client, freelancer, arbitrator, outsider] = signers;
  const factory = await ethers.getContractFactory("TrustEscrow", client);
  const contract = await factory.deploy();
  const receipt = await contract.deploymentTransaction().wait();
  const participants = {
    client: client.address,
    freelancer: freelancer.address,
    arbitrator: arbitrator.address,
    outsider: outsider.address
  };

  const { abi } = await artifacts.readArtifact("TrustEscrow");
  const metadata = {
    contractName: "TrustEscrow",
    address: await contract.getAddress(),
    chainId: Number(chainId),
    network: network.name,
    deploymentTransaction: receipt.hash,
    blockNumber: receipt.blockNumber,
    participants,
    abi
  };
  const directory = path.join(__dirname, "..", "deployments");
  const filename = path.join(directory, `${chainId}.json`);
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(filename, `${JSON.stringify(metadata, null, 2)}\n`);

  console.log(`TrustEscrow: ${metadata.address}`);
  console.log(`Chain: ${chainId}, deployment: ${receipt.hash}`);
  console.table(participants);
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
