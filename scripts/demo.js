const assert = require("node:assert/strict");
const { ethers, network } = require("hardhat");
const { idiegtiSutarti } = require("./deploy");

const BUSENOS = ["Funded", "InProgress", "Submitted", "Completed", "Cancelled", "Disputed", "Resolved"];

function eth(wei) {
  return `${ethers.formatEther(wei).replace(/\.0$/, "")} ETH`;
}

function busenosPavadinimas(busena) {
  return busena === null ? "nėra" : BUSENOS[Number(busena)];
}

async function gautiBusena(sutartis, darboId) {
  if (darboId === null || darboId >= await sutartis.jobCount()) return null;
  return (await sutartis.getJob(darboId)).state;
}

async function gautiApskaita(demo) {
  const { sutartis, dalyviai } = demo;
  return {
    totalLocked: await sutartis.totalLocked(),
    totalWithdrawable: await sutartis.totalWithdrawable(),
    uzsakovoKreditas: await sutartis.balances(dalyviai.uzsakovas.address),
    vykdytojoKreditas: await sutartis.balances(dalyviai.vykdytojas.address)
  };
}

function spausdintiPokyti(pavadinimas, pries, po, paaiskinimas = "") {
  if (pries === po) return;
  console.log(`      ${pavadinimas}: ${eth(pries)} → ${eth(po)}${paaiskinimas}`);
}

function pradetiScenariju(demo, pavadinimas) {
  demo.scenarijausPradzia = demo.transakcijos.length;
  console.log(`\n${pavadinimas}`);
}

function spausdintiTransakcijuHash(demo) {
  console.log("  Transaction hash:");
  for (const [indeksas, transakcija] of demo.transakcijos.entries()) {
    if (indeksas < demo.scenarijausPradzia) continue;
    console.log(`    tx ${String(indeksas + 1).padEnd(3)}${transakcija.funkcija.padEnd(14)}${transakcija.hash}`);
  }
}

// Įvykdo transakciją ir parodo darbo state bei lėšų pokyčius, nuskaitytus iš sutarties.
async function vykdytiVeiksma(demo, siuntejas, funkcija, darboId, argumentai = [], verte = 0n) {
  const { sutartis } = demo;
  const busenaPries = await gautiBusena(sutartis, darboId);
  const apskaitaPries = await gautiApskaita(demo);
  const piniginePries = await ethers.provider.getBalance(siuntejas.address);

  const transakcija = await sutartis.connect(siuntejas)[funkcija](...argumentai, { value: verte });
  const kvitas = await transakcija.wait();
  assert.equal(kvitas.status, 1);
  demo.transakcijos.push({ funkcija, hash: kvitas.hash });

  const veikiamoDarboId = funkcija === "createJob" ? (await sutartis.jobCount()) - 1n : darboId;
  const busenaPo = await gautiBusena(sutartis, veikiamoDarboId);
  const apskaitaPo = await gautiApskaita(demo);
  const piniginePo = await ethers.provider.getBalance(siuntejas.address);

  const darbas = veikiamoDarboId === null ? "" : `, darbas #${veikiamoDarboId}`;
  console.log(`  ${demo.vardai[siuntejas.address]} → ${funkcija}${darbas}  [tx ${demo.transakcijos.length}]`);
  if (busenaPo !== busenaPries) {
    console.log(`      state: ${busenosPavadinimas(busenaPries)} → ${busenosPavadinimas(busenaPo)}`);
  }
  if (verte > 0n) console.log(`      įnešta į sutartį: ${eth(verte)}`);
  spausdintiPokyti("totalLocked", apskaitaPries.totalLocked, apskaitaPo.totalLocked);
  spausdintiPokyti("totalWithdrawable", apskaitaPries.totalWithdrawable, apskaitaPo.totalWithdrawable);
  const kreditoPastaba = funkcija === "withdraw" ? "" : " (priskirtas kreditas, dar ne piniginėje)";
  spausdintiPokyti("balances[Užsakovas]", apskaitaPries.uzsakovoKreditas, apskaitaPo.uzsakovoKreditas, kreditoPastaba);
  spausdintiPokyti("balances[Vykdytojas]", apskaitaPries.vykdytojoKreditas, apskaitaPo.vykdytojoKreditas, kreditoPastaba);

  let pervesta = 0n;
  if (funkcija === "withdraw") {
    pervesta = piniginePo - piniginePries + kvitas.fee;
    console.log(`      į piniginę pervesta: ${eth(pervesta)} (gas mokestis ${eth(kvitas.fee)} sumokėtas atskirai)`);
  }
  return { kvitas, pervesta };
}

async function tikrintiNeleistinaPriemima(demo, pirmoDarboId, imoka) {
  const { sutartis, dalyviai: { pasalinis } } = demo;
  const busenaPries = Array.from(await sutartis.getJob(pirmoDarboId));
  console.log(`  Pašalinis → acceptJob, darbas #${pirmoDarboId}`);
  await assert.rejects(async function () {
    const transakcija = await sutartis.connect(pasalinis).acceptJob(pirmoDarboId, { gasLimit: 200000 });
    await transakcija.wait();
  }, /Unauthorized/);

  const busenaPo = Array.from(await sutartis.getJob(pirmoDarboId));
  assert.deepEqual(busenaPo, busenaPries);
  assert.equal(await sutartis.totalLocked(), imoka);
  assert.equal(await sutartis.totalWithdrawable(), 0n);
  console.log("      atmesta: sutartis grąžino klaidą Unauthorized, nes darbą priimti gali tik Vykdytojas");
  console.log(`      state liko ${busenosPavadinimas(busenaPo[10])}, totalLocked liko ${eth(imoka)}, totalWithdrawable liko ${eth(0n)}`);
}

async function demonstruotiDarboApmokejima(demo, pirmoDarboId, imoka) {
  const { sutartis, dalyviai: { uzsakovas, vykdytojas } } = demo;
  await vykdytiVeiksma(demo, vykdytojas, "acceptJob", pirmoDarboId, [pirmoDarboId]);
  const rezultatoHash = ethers.id("demo-result-v1");
  await vykdytiVeiksma(demo, vykdytojas, "submitWork", pirmoDarboId, [pirmoDarboId, rezultatoHash]);
  console.log(`      rezultato hash: ${rezultatoHash}`);
  await vykdytiVeiksma(demo, uzsakovas, "approveWork", pirmoDarboId, [pirmoDarboId]);

  const darbas = await sutartis.getJob(pirmoDarboId);
  assert.equal(darbas.state, 3n);
  assert.equal(await sutartis.balances(vykdytojas.address), imoka);
  assert.equal(await sutartis.totalLocked(), 0n);

  const { pervesta: gautasAtlygis } = await vykdytiVeiksma(demo, vykdytojas, "withdraw", null);
  assert.equal(gautasAtlygis, imoka);
  assert.equal(await sutartis.balances(vykdytojas.address), 0n);
  return gautasAtlygis;
}

async function demonstruotiImokosGrazinima(demo, pateikimoTerminas, perziurosLaikotarpis, imoka) {
  const { sutartis, dalyviai: { uzsakovas, vykdytojas, arbitras } } = demo;
  const antroDarboId = await sutartis.jobCount();
  await vykdytiVeiksma(demo, uzsakovas, "createJob", null, [
    vykdytojas.address, arbitras.address, "Dokumentacijos peržiūra", pateikimoTerminas, perziurosLaikotarpis
  ], imoka);
  await vykdytiVeiksma(demo, uzsakovas, "cancelJob", antroDarboId, [antroDarboId]);

  const antrasDarbas = await sutartis.getJob(antroDarboId);
  assert.equal(antrasDarbas.state, 4n);
  assert.equal(await sutartis.balances(uzsakovas.address), imoka);

  const trecioDarboId = await sutartis.jobCount();
  await vykdytiVeiksma(demo, uzsakovas, "createJob", null, [
    vykdytojas.address, arbitras.address, "Logotipo eskizai", pateikimoTerminas, perziurosLaikotarpis
  ], imoka);
  await vykdytiVeiksma(demo, vykdytojas, "acceptJob", trecioDarboId, [trecioDarboId]);
  await vykdytiVeiksma(demo, vykdytojas, "refundClient", trecioDarboId, [trecioDarboId]);

  const treciasDarbas = await sutartis.getJob(trecioDarboId);
  assert.equal(treciasDarbas.state, 4n);
  const laukiamaGraza = imoka * 2n;
  assert.equal(await sutartis.balances(uzsakovas.address), laukiamaGraza);

  const { pervesta: grazintaImoka } = await vykdytiVeiksma(demo, uzsakovas, "withdraw", null);
  assert.equal(grazintaImoka, laukiamaGraza);
  return grazintaImoka;
}

async function vykdytiDemonstracija() {
  if (!["hardhat", "localhost"].includes(network.name)) {
    throw new Error("Demonstraciją galima vykdyti tik vietiniame tinkle.");
  }
  // Be katalogo, kad demonstracija neperrašytų diegimo failo.
  const { sutartis, paskyros } = await idiegtiSutarti();
  const [uzsakovas, vykdytojas, arbitras, pasalinis] = paskyros;
  const demo = {
    sutartis,
    dalyviai: { uzsakovas, vykdytojas, arbitras, pasalinis },
    vardai: {
      [uzsakovas.address]: "Užsakovas",
      [vykdytojas.address]: "Vykdytojas",
      [arbitras.address]: "Arbitras",
      [pasalinis.address]: "Pašalinis"
    },
    transakcijos: [],
    scenarijausPradzia: 0
  };
  const imoka = ethers.parseEther("0.01");
  const blokas = await ethers.provider.getBlock("latest");
  const pateikimoTerminas = blokas.timestamp + 86400;
  const perziurosLaikotarpis = 3600;

  pradetiScenariju(demo, "1. Neleistinas veiksmas atmetamas");
  const pirmoDarboId = await sutartis.jobCount();
  await vykdytiVeiksma(demo, uzsakovas, "createJob", null, [
    vykdytojas.address, arbitras.address, "Svetainės maketas", pateikimoTerminas, perziurosLaikotarpis
  ], imoka);
  await tikrintiNeleistinaPriemima(demo, pirmoDarboId, imoka);
  spausdintiTransakcijuHash(demo);

  pradetiScenariju(demo, "2. Darbas atliktas ir apmokėtas");
  const gautasAtlygis = await demonstruotiDarboApmokejima(demo, pirmoDarboId, imoka);
  spausdintiTransakcijuHash(demo);

  pradetiScenariju(demo, "3. Įmokos grąžinamos Užsakovui");
  const grazintaImoka = await demonstruotiImokosGrazinima(demo, pateikimoTerminas, perziurosLaikotarpis, imoka);
  spausdintiTransakcijuHash(demo);

  assert.equal(await sutartis.totalLocked(), 0n);
  assert.equal(await sutartis.totalWithdrawable(), 0n);
  const sutartiesAdresas = await sutartis.getAddress();
  const sutartiesLikutis = await ethers.provider.getBalance(sutartiesAdresas);
  assert.equal(sutartiesLikutis, 0n);

  let isvisoIneta = 0n;
  const busenuSkaicius = {};
  for (let darboId = 0n; darboId < await sutartis.jobCount(); darboId++) {
    const darbas = await sutartis.getJob(darboId);
    isvisoIneta += darbas.amount;
    const pavadinimas = busenosPavadinimas(darbas.state);
    busenuSkaicius[pavadinimas] = (busenuSkaicius[pavadinimas] || 0) + 1;
  }
  const likoUzrakinta = await sutartis.totalLocked();
  const likoAtsiimti = await sutartis.totalWithdrawable();
  assert.equal(isvisoIneta, gautasAtlygis + grazintaImoka + likoUzrakinta + likoAtsiimti);

  console.log("\nSantrauka");
  const darbuBusenos = Object.entries(busenuSkaicius).map(([busena, kiekis]) => `${busena} ${kiekis}`).join(", ");
  console.log(`  Darbai: ${darbuBusenos}`);
  const sumos = [
    ["Įnešta iš viso", isvisoIneta],
    ["Išmokėta Vykdytojui", gautasAtlygis],
    ["Grąžinta Užsakovui", grazintaImoka],
    ["Liko užrakinta (totalLocked)", likoUzrakinta],
    ["Liko atsiimti (totalWithdrawable)", likoAtsiimti],
    ["Sutarties likutis", sutartiesLikutis]
  ];
  for (const [pavadinimas, wei] of sumos) {
    console.log(`  ${pavadinimas.padEnd(36)}${eth(wei).padStart(10)}   ${wei} wei`);
  }
  console.log("  Išmokėtos ir grąžintos sumos – tikri pervedimai į pinigines (withdraw), ne tik priskirti kreditai.");
}

if (require.main === module) {
  vykdytiDemonstracija().catch((klaida) => {
    console.error(`Demonstracijos klaida: ${klaida.shortMessage || klaida.message}`);
    process.exitCode = 1;
  });
}

module.exports = { vykdytiDemonstracija };
