const fs = require("node:fs");
const path = require("node:path");
const { ethers, artifacts, network } = require("hardhat");

async function idiegtiSutarti() {
  const { chainId: tinkloId } = await ethers.provider.getNetwork();
  if (tinkloId !== 31337n) {
    throw new Error("Sutartį galima diegti tik vietiniame tinkle (31337).");
  }

  const paskyros = await ethers.getSigners();
  if (paskyros.length < 4) {
    throw new Error("Paleiskite vietinį mazgą su bent keturiomis atrakintomis paskyromis.");
  }

  const [uzsakovas, vykdytojas, arbitras, pasalinis] = paskyros;
  const sutartiesGamykla = await ethers.getContractFactory("TrustEscrow", uzsakovas);
  const sutartis = await sutartiesGamykla.deploy();
  const diegimoTransakcija = sutartis.deploymentTransaction();
  const kvitas = await diegimoTransakcija.wait();
  const { hash: transakcijosMaisas, blockNumber: blokoNumeris } = kvitas;

  const dalyviai = {
    client: uzsakovas.address,
    freelancer: vykdytojas.address,
    arbitrator: arbitras.address,
    outsider: pasalinis.address
  };
  const { abi } = await artifacts.readArtifact("TrustEscrow");
  const diegimoDuomenys = {
    contractName: "TrustEscrow",
    address: await sutartis.getAddress(),
    chainId: Number(tinkloId),
    network: network.name,
    deploymentTransaction: transakcijosMaisas,
    blockNumber: blokoNumeris,
    participants: dalyviai,
    abi
  };

  const katalogas = path.join(__dirname, "..", "deployments");
  const failoKelias = path.join(katalogas, `${tinkloId}.json`);
  fs.mkdirSync(katalogas, { recursive: true });
  fs.writeFileSync(failoKelias, `${JSON.stringify(diegimoDuomenys, null, 2)}\n`);

  console.log(`Sutarties adresas: ${diegimoDuomenys.address}`);
  console.log(`Tinklo ID: ${tinkloId}, diegimo transakcijos maišas: ${transakcijosMaisas}`);
  console.table({
    "Užsakovas": dalyviai.client,
    "Vykdytojas": dalyviai.freelancer,
    "Arbitras": dalyviai.arbitrator,
    "Pašalinis": dalyviai.outsider
  });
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
