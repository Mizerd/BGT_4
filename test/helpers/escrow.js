const { ethers, network } = require("hardhat");

const Busena = {
  Finansuotas: 0n,
  Vykdomas: 1n,
  Pateiktas: 2n,
  Uzbaigtas: 3n,
  Atsauktas: 4n,
  Gincijamas: 5n,
  Issprestas: 6n
};

async function paruostiBandymoDuomenis() {
  await network.provider.send("hardhat_reset");
  const [uzsakovas, vykdytojas, arbitras, pasalinis] = await ethers.getSigners();
  const sutartis = await ethers.deployContract("TrustEscrow");
  await sutartis.waitForDeployment();

  const blokas = await ethers.provider.getBlock("latest");
  const dabartinisLaikas = BigInt(blokas.timestamp);
  return {
    sutartis, uzsakovas, vykdytojas, arbitras, pasalinis,
    imoka: ethers.parseEther("0.5"),
    pateikimoTerminas: dabartinisLaikas + 3600n,
    perziurosLaikotarpis: 300n,
    pavadinimas: "Dizaino paslauga",
    rezultatoMaisas: ethers.keccak256(ethers.toUtf8Bytes("Pateiktas darbo rezultatas"))
  };
}

async function sukurtiDarba(bandymoDuomenys, pakeitimai = {}) {
  const { sutartis } = bandymoDuomenys;
  const duomenys = { ...bandymoDuomenys, ...pakeitimai };
  const darboId = await sutartis.jobCount();
  const transakcija = await sutartis.connect(duomenys.uzsakovas).createJob(
    duomenys.vykdytojas.address,
    duomenys.arbitras.address,
    duomenys.pavadinimas,
    duomenys.pateikimoTerminas,
    duomenys.perziurosLaikotarpis,
    { value: duomenys.imoka }
  );
  await transakcija.wait();
  return { darboId, transakcija };
}

async function sukurtiIrPateiktiDarba(bandymoDuomenys) {
  const { sutartis, vykdytojas, rezultatoMaisas } = bandymoDuomenys;
  const { darboId } = await sukurtiDarba(bandymoDuomenys);
  await sutartis.connect(vykdytojas).acceptJob(darboId);
  await sutartis.connect(vykdytojas).submitWork(darboId, rezultatoMaisas);
  return darboId;
}

async function nustatytiKitoBlokoLaika(laikas) {
  await network.provider.send("evm_setNextBlockTimestamp", [Number(laikas)]);
}

async function gautiBusenosKopija(bandymoDuomenys, darboId) {
  const { sutartis, uzsakovas, vykdytojas, arbitras, pasalinis } = bandymoDuomenys;
  const darbas = Array.from(await sutartis.getJob(darboId));
  const darbuSkaicius = await sutartis.jobCount();
  const uzrakintosLesos = await sutartis.totalLocked();
  const atsiimamosLesos = await sutartis.totalWithdrawable();
  const sutartiesAdresas = await sutartis.getAddress();
  const sutartiesLikutis = await ethers.provider.getBalance(sutartiesAdresas);
  const dalyviuLikuciai = [];

  for (const paskyra of [uzsakovas, vykdytojas, arbitras, pasalinis]) {
    const likutis = await sutartis.balances(paskyra.address);
    dalyviuLikuciai.push(likutis);
  }

  return { darbas, darbuSkaicius, uzrakintosLesos, atsiimamosLesos, sutartiesLikutis, dalyviuLikuciai };
}

module.exports = {
  Busena,
  paruostiBandymoDuomenis,
  sukurtiDarba,
  sukurtiIrPateiktiDarba,
  nustatytiKitoBlokoLaika,
  gautiBusenosKopija
};
