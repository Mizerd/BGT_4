const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { ethers, artifacts, network } = require("hardhat");

const PROJEKTO_KATALOGAS = path.join(__dirname, "..");
const DIEGIMU_KATALOGAS = path.join(PROJEKTO_KATALOGAS, "deployments");

function vykdytiGitKomanda(argumentai, projektoKatalogas) {
  return execFileSync("git", argumentai, { cwd: projektoKatalogas, encoding: "utf8", stdio: "pipe" }).trim();
}

function gautiSaltinioDuomenis(projektoKatalogas) {
  const sutartiesKodas = fs.readFileSync(path.join(projektoKatalogas, "contracts", "TrustEscrow.sol"));
  const sourceHash = createHash("sha256").update(sutartiesKodas).digest("hex");

  let sourceCommit;
  let pakeistiFailai;
  try {
    sourceCommit = vykdytiGitKomanda(["rev-parse", "HEAD"], projektoKatalogas);
    pakeistiFailai = vykdytiGitKomanda(["status", "--porcelain", "--untracked-files=no"], projektoKatalogas);
  } catch {
    // ZIP kopijoje nėra Git istorijos.
    return { sourceCommit: "unknown", sourceDirty: true, sourceHash };
  }
  return { sourceCommit, sourceDirty: pakeistiFailai.length > 0, sourceHash };
}

function spausdintiEilute(pavadinimas, reiksme) {
  console.log(`  ${pavadinimas.padEnd(20)}${reiksme}`);
}

function issaugotiDiegimoDuomenis(diegimuKatalogas, diegimoDuomenys) {
  const failoKelias = path.join(diegimuKatalogas, `${diegimoDuomenys.chainId}.json`);
  fs.mkdirSync(diegimuKatalogas, { recursive: true });
  fs.writeFileSync(failoKelias, `${JSON.stringify(diegimoDuomenys, null, 2)}\n`);
  return failoKelias;
}

// Diegimo duomenys įrašomi tik nurodžius katalogą.
async function idiegtiSutarti(diegimuKatalogas) {
  const arSepolia = network.name === "sepolia";
  if (arSepolia && (!process.env.SEPOLIA_RPC_URL || !process.env.SEPOLIA_PRIVATE_KEY)) {
    throw new Error("Prieš diegimą .env faile nurodykite SEPOLIA_RPC_URL ir SEPOLIA_PRIVATE_KEY.");
  }

  const { chainId: tinkloId } = await ethers.provider.getNetwork();
  const laukiamasTinkloId = arSepolia ? 11155111n : 31337n;
  if (tinkloId !== laukiamasTinkloId) {
    throw new Error(`Laukta tinklo ${laukiamasTinkloId}, gautas ${tinkloId}.`);
  }

  const saltinis = gautiSaltinioDuomenis(PROJEKTO_KATALOGAS);
  if (arSepolia && (saltinis.sourceCommit === "unknown" || saltinis.sourceDirty)) {
    throw new Error("Viešam diegimui reikia Git kopijos be neįrašytų pakeitimų: įrašykite juos su git commit.");
  }
  if (saltinis.sourceCommit === "unknown") {
    console.log("Projektas ne Git kopijoje: sourceCommit bus \"unknown\", sourceDirty – true.");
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

  const { abi, deployedBytecode } = await artifacts.readArtifact("TrustEscrow");
  const sutartiesGamykla = await ethers.getContractFactory("TrustEscrow", uzsakovas);
  const sutartis = await sutartiesGamykla.deploy();
  const diegimoTransakcija = sutartis.deploymentTransaction();
  const kvitas = await diegimoTransakcija.wait(arSepolia ? 2 : 1);
  const { hash: transakcijosHash, blockNumber: blokoNumeris, blockHash: blokoHash } = kvitas;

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
    deploymentTransaction: transakcijosHash,
    blockNumber: blokoNumeris,
    blockHash: blokoHash,
    ...saltinis,
    runtimeCodeHash: ethers.keccak256(idiegtasKodas),
    participants: dalyviai,
    abi
  };

  const arIssaugoti = Boolean(diegimuKatalogas);
  console.log(arIssaugoti ? "Sutarties diegimas (išsaugomas)" : "Sutarties diegimas (laikinas, demonstracijai)");
  spausdintiEilute("Tinklas", network.name);
  spausdintiEilute("Chain ID", tinkloId);
  spausdintiEilute("Sutarties adresas", sutartiesAdresas);
  spausdintiEilute("Transaction hash", transakcijosHash);
  spausdintiEilute("Blokas", blokoNumeris);
  spausdintiEilute("gasUsed", kvitas.gasUsed);
  if (arSepolia) {
    spausdintiEilute("Diegėjas", uzsakovas.address);
    spausdintiEilute("Etherscan", `https://sepolia.etherscan.io/address/${sutartiesAdresas}`);
  } else {
    console.log("Dalyviai:");
    spausdintiEilute("Užsakovas", dalyviai.client);
    spausdintiEilute("Vykdytojas", dalyviai.freelancer);
    spausdintiEilute("Arbitras", dalyviai.arbitrator);
    spausdintiEilute("Pašalinis", dalyviai.outsider);
  }

  if (arIssaugoti) {
    const failoKelias = issaugotiDiegimoDuomenis(diegimuKatalogas, diegimoDuomenys);
    console.log(`Adresas ir ABI įrašyti į ${path.relative(PROJEKTO_KATALOGAS, failoKelias)}; sąsaja naudos šią sutartį.`);
  } else {
    console.log("Laikinas diegimas: deployments/ failai nepakeisti, sąsaja šios sutarties nenaudoja.");
  }
  console.log("");
  return { sutartis, dalyviai, kvitas, paskyros, diegimoDuomenys };
}

if (require.main === module) {
  idiegtiSutarti(DIEGIMU_KATALOGAS).catch((klaida) => {
    console.error(`Diegimo klaida: ${klaida.shortMessage || klaida.message}`);
    process.exitCode = 1;
  });
}

module.exports = { idiegtiSutarti, gautiSaltinioDuomenis, DIEGIMU_KATALOGAS };
