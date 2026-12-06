const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { ethers, artifacts, network } = require("hardhat");

function gautiSaltinioDuomenis() {
  const projektoKatalogas = path.join(__dirname, "..");
  const sourceCommit = execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: projektoKatalogas, encoding: "utf8"
  }).trim();
  const pakeistiFailai = execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], {
    cwd: projektoKatalogas, encoding: "utf8"
  }).trim();
  const sutartiesKodas = fs.readFileSync(path.join(projektoKatalogas, "contracts", "TrustEscrow.sol"));
  const sourceHash = createHash("sha256").update(sutartiesKodas).digest("hex");
  return { sourceCommit, sourceDirty: pakeistiFailai.length > 0, sourceHash };
}

async function idiegtiSutarti() {
  const arSepolia = network.name === "sepolia";
  if (arSepolia && (!process.env.SEPOLIA_RPC_URL || !process.env.SEPOLIA_PRIVATE_KEY)) {
    throw new Error("Prieš diegimą .env faile nurodykite SEPOLIA_RPC_URL ir SEPOLIA_PRIVATE_KEY.");
  }

  const { chainId: tinkloId } = await ethers.provider.getNetwork();
  const laukiamasTinkloId = arSepolia ? 11155111n : 31337n;
  if (tinkloId !== laukiamasTinkloId) {
    throw new Error(`Laukta tinklo ${laukiamasTinkloId}, gautas ${tinkloId}.`);
  }

  const paskyros = await ethers.getSigners();
  if (arSepolia && paskyros.length < 1) {
    throw new Error("Diegimui reikia paskyros.");
  }
  if (!arSepolia && paskyros.length < 4) {
    throw new Error("Paleiskite vietinį mazgą su bent keturiomis atrakintomis paskyromis.");
  }

  const [uzsakovas, vykdytojas, arbitras, pasalinis] = paskyros;
  if (arSepolia && await ethers.provider.getBalance(uzsakovas.address) === 0n) {
    throw new Error("Diegimo paskyrai reikia Sepolia testinių ETH.");
  }

  const saltinis = gautiSaltinioDuomenis();
  const { abi, deployedBytecode } = await artifacts.readArtifact("TrustEscrow");
  const sutartiesGamykla = await ethers.getContractFactory("TrustEscrow", uzsakovas);
  const sutartis = await sutartiesGamykla.deploy();
  const diegimoTransakcija = sutartis.deploymentTransaction();
  const kvitas = await diegimoTransakcija.wait(arSepolia ? 2 : 1);
  const { hash: transakcijosMaisas, blockNumber: blokoNumeris, blockHash: blokoMaisas } = kvitas;

  const sutartiesAdresas = await sutartis.getAddress();
  const idiegtasKodas = await ethers.provider.getCode(sutartiesAdresas);
  if (idiegtasKodas !== deployedBytecode) {
    throw new Error("Įdiegtas kodas skiriasi nuo sukompiliuotos sutarties.");
  }

  let dalyviai = {};
  if (!arSepolia) {
    dalyviai = {
      client: uzsakovas.address,
      freelancer: vykdytojas.address,
      arbitrator: arbitras.address,
      outsider: pasalinis.address
    };
  }
  const diegimoDuomenys = {
    contractName: "TrustEscrow",
    address: sutartiesAdresas,
    chainId: Number(tinkloId),
    network: network.name,
    deployer: uzsakovas.address,
    deploymentTransaction: transakcijosMaisas,
    blockNumber: blokoNumeris,
    blockHash: blokoMaisas,
    ...saltinis,
    runtimeCodeHash: ethers.keccak256(idiegtasKodas),
    participants: dalyviai,
    abi
  };

  const katalogas = path.join(__dirname, "..", "deployments");
  const failoKelias = path.join(katalogas, `${tinkloId}.json`);
  fs.mkdirSync(katalogas, { recursive: true });
  fs.writeFileSync(failoKelias, `${JSON.stringify(diegimoDuomenys, null, 2)}\n`);

  console.log(`Sutarties adresas: ${sutartiesAdresas}`);
  console.log(`Tinklo ID: ${tinkloId}, diegimo transakcijos maišas: ${transakcijosMaisas}`);
  if (arSepolia) {
    console.log(`Naršyklėje: https://sepolia.etherscan.io/address/${sutartiesAdresas}`);
  } else {
    console.table({
      "Užsakovas": dalyviai.client,
      "Vykdytojas": dalyviai.freelancer,
      "Arbitras": dalyviai.arbitrator,
      "Pašalinis": dalyviai.outsider
    });
  }
  console.log(`Sutarties adresas ir ABI įrašyti į deployments/${tinkloId}.json`);
  return { sutartis, dalyviai, kvitas, paskyros, diegimoDuomenys };
}

if (require.main === module) {
  idiegtiSutarti().catch((klaida) => {
    console.error(`Diegimo klaida: ${klaida.shortMessage || klaida.message}`);
    process.exitCode = 1;
  });
}

module.exports = { idiegtiSutarti };
