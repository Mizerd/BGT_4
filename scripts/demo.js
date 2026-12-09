const assert = require("node:assert/strict");
const { ethers, network } = require("hardhat");
const { idiegtiSutarti } = require("./deploy");

async function patvirtintiTransakcija(pavadinimas, transakcijosUzklausa) {
  const transakcija = await transakcijosUzklausa;
  const kvitas = await transakcija.wait();
  assert.equal(kvitas.status, 1);
  console.log(`${pavadinimas}: ${kvitas.hash}`);
  return kvitas;
}

async function tikrintiNeleistinaPriemima(sutartis, pasalinis, pirmoDarboId, imoka) {
  const busenaPries = Array.from(await sutartis.getJob(pirmoDarboId));
  await assert.rejects(async function () {
    const transakcija = await sutartis.connect(pasalinis).acceptJob(pirmoDarboId, { gasLimit: 200000 });
    await transakcija.wait();
  }, /Unauthorized/);

  const busenaPo = Array.from(await sutartis.getJob(pirmoDarboId));
  assert.deepEqual(busenaPo, busenaPries);
  assert.equal(await sutartis.totalLocked(), imoka);
  assert.equal(await sutartis.totalWithdrawable(), 0n);
  console.log("Pašalinio dalyvio bandymas priimti darbą atmestas. Darbo būsena ir apskaita nepasikeitė.");
}

async function demonstruotiDarboApmokejima(sutartis, vykdytojas, pirmoDarboId, imoka) {
  await patvirtintiTransakcija("Darbas priimtas", sutartis.connect(vykdytojas).acceptJob(pirmoDarboId));
  const rezultatoMaisas = ethers.id("demo-result-v1");
  await patvirtintiTransakcija("Darbas pateiktas", sutartis.connect(vykdytojas).submitWork(
    pirmoDarboId, rezultatoMaisas
  ));
  await patvirtintiTransakcija("Darbas patvirtintas", sutartis.approveWork(pirmoDarboId));

  const darbas = await sutartis.getJob(pirmoDarboId);
  assert.equal(darbas.state, 3n);
  assert.equal(await sutartis.balances(vykdytojas.address), imoka);
  assert.equal(await sutartis.totalLocked(), 0n);

  const likutisPries = await ethers.provider.getBalance(vykdytojas.address);
  const kvitas = await patvirtintiTransakcija("Atlygis atsiimtas", sutartis.connect(vykdytojas).withdraw());
  const likutisPo = await ethers.provider.getBalance(vykdytojas.address);
  const gautasAtlygis = likutisPo - likutisPries + kvitas.fee;
  assert.equal(gautasAtlygis, imoka);
  assert.equal(await sutartis.balances(vykdytojas.address), 0n);
  return gautasAtlygis;
}

async function demonstruotiImokosGrazinima(sutartis, dalyviai, pateikimoTerminas, perziurosLaikotarpis, imoka) {
  const { uzsakovas, vykdytojas, arbitras } = dalyviai;
  const antroDarboId = await sutartis.jobCount();
  await patvirtintiTransakcija("Antras darbas sukurtas", sutartis.createJob(
    vykdytojas.address, arbitras.address, "Dokumentacijos peržiūra",
    pateikimoTerminas, perziurosLaikotarpis, { value: imoka }
  ));
  await patvirtintiTransakcija("Antras darbas atšauktas", sutartis.cancelJob(antroDarboId));

  const antrasDarbas = await sutartis.getJob(antroDarboId);
  assert.equal(antrasDarbas.state, 4n);
  assert.equal(await sutartis.balances(uzsakovas.address), imoka);

  const trecioDarboId = await sutartis.jobCount();
  await patvirtintiTransakcija("Trečias darbas sukurtas", sutartis.createJob(
    vykdytojas.address, arbitras.address, "Logotipo eskizai",
    pateikimoTerminas, perziurosLaikotarpis, { value: imoka }
  ));
  await patvirtintiTransakcija("Trečias darbas priimtas", sutartis.connect(vykdytojas).acceptJob(trecioDarboId));
  await patvirtintiTransakcija("Vykdytojas grąžino įmoką", sutartis.connect(vykdytojas).refundClient(trecioDarboId));

  const treciasDarbas = await sutartis.getJob(trecioDarboId);
  assert.equal(treciasDarbas.state, 4n);
  const laukiamaGraza = imoka * 2n;
  assert.equal(await sutartis.balances(uzsakovas.address), laukiamaGraza);

  const likutisPries = await ethers.provider.getBalance(uzsakovas.address);
  const kvitas = await patvirtintiTransakcija("Grąžintos įmokos atsiimtos", sutartis.withdraw());
  const likutisPo = await ethers.provider.getBalance(uzsakovas.address);
  const grazintaImoka = likutisPo - likutisPries + kvitas.fee;
  assert.equal(grazintaImoka, laukiamaGraza);
  return grazintaImoka;
}

async function vykdytiDemonstracija() {
  if (!["hardhat", "localhost"].includes(network.name)) {
    throw new Error("Demonstraciją galima vykdyti tik vietiniame tinkle.");
  }
  // Katalogas nenurodomas: demonstracija neperrašo sąsajos naudojamų diegimo duomenų.
  const { sutartis, paskyros } = await idiegtiSutarti();
  const [uzsakovas, vykdytojas, arbitras, pasalinis] = paskyros;
  const imoka = ethers.parseEther("0.01");
  const blokas = await ethers.provider.getBlock("latest");
  const pateikimoTerminas = blokas.timestamp + 86400;
  const perziurosLaikotarpis = 3600;

  const pirmoDarboId = await sutartis.jobCount();
  await patvirtintiTransakcija("Pirmas darbas sukurtas", sutartis.createJob(
    vykdytojas.address, arbitras.address, "Svetainės maketas",
    pateikimoTerminas, perziurosLaikotarpis, { value: imoka }
  ));
  await tikrintiNeleistinaPriemima(sutartis, pasalinis, pirmoDarboId, imoka);
  const gautasAtlygis = await demonstruotiDarboApmokejima(sutartis, vykdytojas, pirmoDarboId, imoka);
  const grazintaImoka = await demonstruotiImokosGrazinima(
    sutartis, { uzsakovas, vykdytojas, arbitras }, pateikimoTerminas, perziurosLaikotarpis, imoka
  );

  assert.equal(await sutartis.totalLocked(), 0n);
  assert.equal(await sutartis.totalWithdrawable(), 0n);
  const sutartiesAdresas = await sutartis.getAddress();
  const sutartiesLikutis = await ethers.provider.getBalance(sutartiesAdresas);
  assert.equal(sutartiesLikutis, 0n);

  console.table({
    "Užbaigta darbų": 1,
    "Atšaukta darbų": 2,
    "Vykdytojo atlygis (wei)": gautasAtlygis.toString(),
    "Užsakovui grąžinta įmoka (wei)": grazintaImoka.toString(),
    "Sutarties likutis (wei)": sutartiesLikutis.toString()
  });
}

if (require.main === module) {
  vykdytiDemonstracija().catch((klaida) => {
    console.error(`Demonstracijos klaida: ${klaida.shortMessage || klaida.message}`);
    process.exitCode = 1;
  });
}

module.exports = { vykdytiDemonstracija };
