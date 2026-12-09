const fs = require("node:fs");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { ethers, artifacts } = require("hardhat");

const PROJEKTO_KATALOGAS = path.join(__dirname, "..");

async function tikrintiDiegima(failoKelias) {
  const { chainId } = await ethers.provider.getNetwork();
  if (chainId !== 31337n && chainId !== 11155111n) throw new Error("Unsupported deployment network.");
  if (!failoKelias) {
    failoKelias = path.join(PROJEKTO_KATALOGAS, "deployments", `${chainId}.json`);
  }
  if (!fs.existsSync(failoKelias)) {
    throw new Error(`Missing ${path.relative(PROJEKTO_KATALOGAS, failoKelias)}; deploy the contract first.`);
  }

  const diegimoDuomenys = JSON.parse(fs.readFileSync(failoKelias, "utf8"));
  if (diegimoDuomenys.chainId !== Number(chainId) || diegimoDuomenys.contractName !== "TrustEscrow") {
    throw new Error("Deployment metadata belongs to a different chain or contract.");
  }

  const sutartiesAdresas = ethers.getAddress(diegimoDuomenys.address);
  const idiegtasKodas = await ethers.provider.getCode(sutartiesAdresas);
  if (idiegtasKodas === "0x") throw new Error("No contract at this address; redeploy after resetting the local node.");

  const sutartiesArtefaktas = await artifacts.readArtifact("TrustEscrow");
  const laukiamaKodoMaisa = ethers.keccak256(sutartiesArtefaktas.deployedBytecode);
  const idiegtoKodoMaisa = ethers.keccak256(idiegtasKodas);
  if (idiegtoKodoMaisa !== laukiamaKodoMaisa || diegimoDuomenys.runtimeCodeHash !== laukiamaKodoMaisa) {
    throw new Error("Contract code is outdated; compile, redeploy and refresh the DApp metadata.");
  }
  if (JSON.stringify(diegimoDuomenys.abi) !== JSON.stringify(sutartiesArtefaktas.abi)) {
    throw new Error("The saved ABI differs from the compiled contract.");
  }

  const sutartiesKodas = fs.readFileSync(path.join(PROJEKTO_KATALOGAS, "contracts", "TrustEscrow.sol"));
  const saltinioMaisa = createHash("sha256").update(sutartiesKodas).digest("hex");
  if (diegimoDuomenys.sourceHash !== saltinioMaisa) {
    throw new Error("The saved source hash differs from the current Solidity source.");
  }

  const diegimoKvitas = await ethers.provider.getTransactionReceipt(diegimoDuomenys.deploymentTransaction);
  const kvitasTinka = diegimoKvitas !== null &&
    diegimoKvitas.status === 1 &&
    diegimoKvitas.contractAddress === sutartiesAdresas &&
    diegimoKvitas.blockNumber === diegimoDuomenys.blockNumber &&
    diegimoKvitas.blockHash === diegimoDuomenys.blockHash;
  if (!kvitasTinka) {
    throw new Error("The deployment receipt no longer matches this chain.");
  }

  console.log(`Verified TrustEscrow ${sutartiesAdresas} on chain ${chainId}.`);
  const pakeitimuPastaba = diegimoDuomenys.sourceDirty ? " (modified files)" : "";
  console.log(`Source commit: ${diegimoDuomenys.sourceCommit}${pakeitimuPastaba}`);
  return diegimoDuomenys;
}

if (require.main === module) {
  tikrintiDiegima().catch((klaida) => {
    console.error(klaida.shortMessage || klaida.message);
    process.exitCode = 1;
  });
}

// checkDeployment – v0.2 ir v0.3 pavadinimas, paliktas suderinamumui.
module.exports = { tikrintiDiegima, checkDeployment: tikrintiDiegima };
