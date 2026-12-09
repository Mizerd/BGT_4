const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { ethers, artifacts, network } = require("hardhat");

const funkcijuAprasai = {
  createJob: "Sukuria darbą, įrašo dalyvius, sumą ir terminus.",
  acceptJob: "Pakeičia darbo būseną į InProgress.",
  submitWork: "Įrašo rezultato hash, peržiūros terminą ir būseną.",
  approveWork: "Atlaisvina įmoką ir priskiria vykdytojo balansui.",
  cancelJob: "Atšaukia darbą ir priskiria grąžą užsakovui.",
  refundClient: "Vykdytojas atsisako darbo ir priskiria grąžą užsakovui.",
  refundExpiredJob: "Atšaukia pavėluotą darbą ir priskiria grąžą.",
  claimAfterDeadline: "Užbaigia neperžiūrėtą darbą ir priskiria atlygį.",
  openDispute: "Pakeičia būseną ir įrašo ginčo terminą.",
  resolveDispute: "Užbaigia ginčą ir padalija įmoką dviem balansams.",
  expireDispute: "Užbaigia neatsakytą ginčą ir padalija įmoką pusiau.",
  withdraw: "Sumažina balansą ir perveda ETH gavėjui."
};

const BUSENA_UZBAIGTAS = 3n;
const BUSENA_ATSAUKTAS = 4n;
const BUSENA_ISSPRESTAS = 6n;
const DARBO_PAVADINIMAS = "Paslaugos testas";

function vykdytiGitKomanda(argumentai, projektoKatalogas) {
  return execFileSync("git", argumentai, { cwd: projektoKatalogas, encoding: "utf8", stdio: "pipe" }).trim();
}

// Laikinoje kopijoje be Git commit gaunamas iš SOURCE_COMMIT.
function gautiSaltinioVersija(projektoKatalogas) {
  if (process.env.SOURCE_COMMIT) {
    return { commit: process.env.SOURCE_COMMIT, dirty: false };
  }
  try {
    const commit = vykdytiGitKomanda(["rev-parse", "HEAD"], projektoKatalogas);
    const pakeitimai = vykdytiGitKomanda(["status", "--porcelain"], projektoKatalogas);
    return { commit, dirty: pakeitimai.length > 0 };
  } catch {
    return { commit: "unknown", dirty: true };
  }
}

function gautiFailoHash(failoKelias) {
  return createHash("sha256").update(fs.readFileSync(failoKelias)).digest("hex");
}

function parengtiJson(reiksme) {
  return JSON.stringify(reiksme, function (_, laukas) {
    if (typeof laukas === "bigint") return laukas.toString();
    return laukas;
  }, 2);
}

async function vykdytiGasAnalize() {
  if (network.name !== "hardhat") {
    throw new Error("Gas analysis requires the isolated hardhat network; omit --network.");
  }
  const { chainId } = await ethers.provider.getNetwork();
  if (chainId !== 31337n) throw new Error("Gas analysis requires local chain 31337.");

  const projektoKatalogas = path.join(__dirname, "..");
  const [uzsakovas, vykdytojas, arbitras] = await ethers.getSigners();
  const transakcijosMokesciai = {
    maxFeePerGas: ethers.parseUnits("3", "gwei"),
    maxPriorityFeePerGas: ethers.parseUnits("1", "gwei")
  };

  // Fiksuotas bloko laikas, kad rezultatai kartotųsi.
  const pradinisBlokas = await ethers.provider.getBlock(0);
  let kitoBlokoLaikas = pradinisBlokas.timestamp + 1;
  await network.provider.send("evm_setNextBlockTimestamp", [kitoBlokoLaikas]);
  kitoBlokoLaikas++;

  const sutartiesGamykla = await ethers.getContractFactory("TrustEscrow", uzsakovas);
  const sutartis = await sutartiesGamykla.deploy(transakcijosMokesciai);
  const diegimoKvitas = await sutartis.deploymentTransaction().wait();
  assert.equal(diegimoKvitas.status, 1);
  const sutartiesAdresas = await sutartis.getAddress();
  const sutartiesArtefaktas = await artifacts.readArtifact("TrustEscrow");
  const kompiliavimoDuomenys = await artifacts.getBuildInfo("contracts/TrustEscrow.sol:TrustEscrow");
  const idiegtasKodas = await ethers.provider.getCode(sutartiesAdresas);
  assert.equal(idiegtasKodas, sutartiesArtefaktas.deployedBytecode);

  const transakcijos = [];
  const scenarijai = [];
  const imoka = ethers.parseEther("0.01");
  const perziurosLaikotarpis = 3600;
  const pateikimoTrukme = 86400;

  async function tikrintiApskaita() {
    const uzrakintosLesos = await sutartis.totalLocked();
    const atsiimamosLesos = await sutartis.totalWithdrawable();
    const sutartiesLikutis = await ethers.provider.getBalance(sutartiesAdresas);
    const uzsakovoKreditas = await sutartis.balances(uzsakovas.address);
    const vykdytojoKreditas = await sutartis.balances(vykdytojas.address);
    const arbitroKreditas = await sutartis.balances(arbitras.address);
    assert.equal(sutartiesLikutis, uzrakintosLesos + atsiimamosLesos);
    assert.equal(atsiimamosLesos, uzsakovoKreditas + vykdytojoKreditas + arbitroKreditas);
    return {
      contractBalanceWei: sutartiesLikutis,
      totalLockedWei: uzrakintosLesos,
      totalWithdrawableWei: atsiimamosLesos
    };
  }

  async function vykdytiTransakcija(scenarijus, funkcija, siuntejas, argumentai = [], verte = 0n) {
    await network.provider.send("evm_setNextBlockTimestamp", [kitoBlokoLaikas]);
    kitoBlokoLaikas++;
    const transakcija = await sutartis.connect(siuntejas)[funkcija](...argumentai, { ...transakcijosMokesciai, value: verte });
    const kvitas = await transakcija.wait();
    assert.equal(kvitas.status, 1);

    const rpcKvitas = await network.provider.send("eth_getTransactionReceipt", [kvitas.hash]);
    assert.equal(rpcKvitas.status, "0x1");
    const gasUsed = BigInt(rpcKvitas.gasUsed);
    const effectiveGasPrice = BigInt(rpcKvitas.effectiveGasPrice);
    assert.equal(gasUsed, kvitas.gasUsed);
    assert.equal(effectiveGasPrice, kvitas.gasPrice);
    const blokas = await ethers.provider.getBlock(kvitas.blockNumber);
    assert.equal(blokas.timestamp, kitoBlokoLaikas - 1);

    transakcijos.push({
      scenario: scenarijus,
      functionName: funkcija,
      arguments: argumentai,
      from: siuntejas.address,
      transactionHash: kvitas.hash,
      blockNumber: kvitas.blockNumber,
      blockTimestamp: blokas.timestamp,
      gasUsed,
      effectiveGasPriceWei: effectiveGasPrice,
      feeWei: gasUsed * effectiveGasPrice,
      valueWei: transakcija.value,
      input: transakcija.data,
      stateChanges: funkcijuAprasai[funkcija],
      accountingAfter: await tikrintiApskaita(),
      receipt: rpcKvitas
    });
  }

  async function patvirtintiDarba(scenarijus, darboId, rezultatoHash) {
    await vykdytiTransakcija(scenarijus, "acceptJob", vykdytojas, [darboId]);
    await vykdytiTransakcija(scenarijus, "submitWork", vykdytojas, [darboId, rezultatoHash]);
    await vykdytiTransakcija(scenarijus, "approveWork", uzsakovas, [darboId]);
    return { uzsakovoDalis: 0n, vykdytojoDalis: imoka, galutineBusena: BUSENA_UZBAIGTAS };
  }

  async function atsauktiDarba(scenarijus, darboId) {
    await vykdytiTransakcija(scenarijus, "cancelJob", uzsakovas, [darboId]);
    return { uzsakovoDalis: imoka, vykdytojoDalis: 0n, galutineBusena: BUSENA_ATSAUKTAS };
  }

  async function issprestiGinca(scenarijus, darboId, rezultatoHash) {
    await vykdytiTransakcija(scenarijus, "acceptJob", vykdytojas, [darboId]);
    await vykdytiTransakcija(scenarijus, "submitWork", vykdytojas, [darboId, rezultatoHash]);
    await vykdytiTransakcija(scenarijus, "openDispute", uzsakovas, [darboId]);
    const vykdytojoDalis = ethers.parseEther("0.006");
    await vykdytiTransakcija(scenarijus, "resolveDispute", arbitras, [darboId, vykdytojoDalis]);
    return { uzsakovoDalis: imoka - vykdytojoDalis, vykdytojoDalis, galutineBusena: BUSENA_ISSPRESTAS };
  }

  async function grazintiVeluojancioDarboImoka(scenarijus, darboId, pateikimoTerminas) {
    await vykdytiTransakcija(scenarijus, "acceptJob", vykdytojas, [darboId]);
    kitoBlokoLaikas = pateikimoTerminas + 1;
    await vykdytiTransakcija(scenarijus, "refundExpiredJob", uzsakovas, [darboId]);
    return { uzsakovoDalis: imoka, vykdytojoDalis: 0n, galutineBusena: BUSENA_ATSAUKTAS };
  }

  async function gautiAtlygiPoPerziuros(scenarijus, darboId, rezultatoHash) {
    await vykdytiTransakcija(scenarijus, "acceptJob", vykdytojas, [darboId]);
    await vykdytiTransakcija(scenarijus, "submitWork", vykdytojas, [darboId, rezultatoHash]);
    const darbas = await sutartis.getJob(darboId);
    kitoBlokoLaikas = Number(darbas.reviewDeadline) + 1;
    await vykdytiTransakcija(scenarijus, "claimAfterDeadline", vykdytojas, [darboId]);
    return { uzsakovoDalis: 0n, vykdytojoDalis: imoka, galutineBusena: BUSENA_UZBAIGTAS };
  }

  async function uzbaigtiNeatsakytaGinca(scenarijus, darboId, rezultatoHash) {
    await vykdytiTransakcija(scenarijus, "acceptJob", vykdytojas, [darboId]);
    await vykdytiTransakcija(scenarijus, "submitWork", vykdytojas, [darboId, rezultatoHash]);
    await vykdytiTransakcija(scenarijus, "openDispute", uzsakovas, [darboId]);
    const darbas = await sutartis.getJob(darboId);
    kitoBlokoLaikas = Number(darbas.disputeDeadline) + 1;
    await vykdytiTransakcija(scenarijus, "expireDispute", vykdytojas, [darboId]);
    const vykdytojoDalis = imoka / 2n;
    return { uzsakovoDalis: imoka - vykdytojoDalis, vykdytojoDalis, galutineBusena: BUSENA_ISSPRESTAS };
  }

  async function grazintiImokaVykdytojui(scenarijus, darboId) {
    await vykdytiTransakcija(scenarijus, "acceptJob", vykdytojas, [darboId]);
    await vykdytiTransakcija(scenarijus, "refundClient", vykdytojas, [darboId]);
    return { uzsakovoDalis: imoka, vykdytojoDalis: 0n, galutineBusena: BUSENA_ATSAUKTAS };
  }

  async function vykdytiScenariju(scenarijus, darboId, rezultatoHash, pateikimoTerminas) {
    if (scenarijus === "success") return patvirtintiDarba(scenarijus, darboId, rezultatoHash);
    if (scenarijus === "cancellation") return atsauktiDarba(scenarijus, darboId);
    if (scenarijus === "arbitration") return issprestiGinca(scenarijus, darboId, rezultatoHash);
    if (scenarijus === "delivery-timeout") return grazintiVeluojancioDarboImoka(scenarijus, darboId, pateikimoTerminas);
    if (scenarijus === "review-timeout") return gautiAtlygiPoPerziuros(scenarijus, darboId, rezultatoHash);
    if (scenarijus === "arbitration-timeout") return uzbaigtiNeatsakytaGinca(scenarijus, darboId, rezultatoHash);
    if (scenarijus === "freelancer-refund") return grazintiImokaVykdytojui(scenarijus, darboId);
    throw new Error(`Nežinomas scenarijus: ${scenarijus}`);
  }

  async function atsiimtiLesas(scenarijus) {
    for (const dalyvis of [uzsakovas, vykdytojas]) {
      const kreditas = await sutartis.balances(dalyvis.address);
      if (kreditas === 0n) continue;
      const likutisPries = await ethers.provider.getBalance(dalyvis.address);
      await vykdytiTransakcija(scenarijus, "withdraw", dalyvis);
      const likutisPo = await ethers.provider.getBalance(dalyvis.address);
      const mokestis = transakcijos[transakcijos.length - 1].feeWei;
      assert.equal(likutisPo - likutisPries + mokestis, kreditas);
    }
  }

  // v0.2 neturi refundClient.
  const palaikomosFunkcijos = Object.keys(funkcijuAprasai).filter(function (funkcija) {
    return sutartis.interface.getFunction(funkcija) !== null;
  });
  const scenarijuPavadinimai = ["success", "cancellation", "arbitration", "delivery-timeout", "review-timeout", "arbitration-timeout"];
  if (palaikomosFunkcijos.includes("refundClient")) scenarijuPavadinimai.push("freelancer-refund");

  for (const scenarijus of scenarijuPavadinimai) {
    const darboId = await sutartis.jobCount();
    const pateikimoTerminas = kitoBlokoLaikas + pateikimoTrukme;
    const rezultatoHash = ethers.id(`${scenarijus}-result`);
    await vykdytiTransakcija(scenarijus, "createJob", uzsakovas,
      [vykdytojas.address, arbitras.address, DARBO_PAVADINIMAS, pateikimoTerminas, perziurosLaikotarpis], imoka);

    const rezultatas = await vykdytiScenariju(scenarijus, darboId, rezultatoHash, pateikimoTerminas);
    assert.equal((await sutartis.getJob(darboId)).state, rezultatas.galutineBusena);
    assert.equal(await sutartis.balances(uzsakovas.address), rezultatas.uzsakovoDalis);
    assert.equal(await sutartis.balances(vykdytojas.address), rezultatas.vykdytojoDalis);
    await atsiimtiLesas(scenarijus);
    assert.equal((await tikrintiApskaita()).contractBalanceWei, 0n);

    scenarijai.push({
      scenario: scenarijus,
      jobId: darboId,
      title: DARBO_PAVADINIMAS,
      amountWei: imoka,
      deliveryDeadline: pateikimoTerminas,
      reviewPeriod: perziurosLaikotarpis,
      workHash: rezultatoHash,
      finalState: rezultatas.galutineBusena,
      clientShareWei: rezultatas.uzsakovoDalis,
      freelancerShareWei: rezultatas.vykdytojoDalis
    });
  }

  const santrauka = [];
  for (const funkcija of palaikomosFunkcijos) {
    const eilutes = transakcijos.filter(function (eilute) { return eilute.functionName === funkcija; });
    assert.ok(eilutes.length > 0);
    let maziausias = eilutes[0].gasUsed;
    let didziausias = eilutes[0].gasUsed;
    for (const eilute of eilutes) {
      if (eilute.gasUsed < maziausias) maziausias = eilute.gasUsed;
      if (eilute.gasUsed > didziausias) didziausias = eilute.gasUsed;
    }
    santrauka.push({
      functionName: funkcija,
      stateChanges: funkcijuAprasai[funkcija],
      samples: eilutes.length,
      gasUsed: eilutes[0].gasUsed,
      minGasUsed: maziausias,
      maxGasUsed: didziausias,
      transactionHash: eilutes[0].transactionHash
    });
  }

  async function gautiBusenosKopija() {
    return {
      blockNumber: await network.provider.send("eth_blockNumber"),
      clientNonce: await network.provider.send("eth_getTransactionCount", [uzsakovas.address, "latest"]),
      clientBalanceWei: BigInt(await network.provider.send("eth_getBalance", [uzsakovas.address, "latest"])),
      job: (await sutartis.getJob(0)).toObject(),
      accounting: await tikrintiApskaita()
    };
  }

  // eth_call būsenos nekeičia.
  const busenaPriesKvietima = await gautiBusenosKopija();
  const kvietimoUzklausa = {
    method: "eth_call",
    params: [{
      from: uzsakovas.address,
      to: sutartiesAdresas,
      data: sutartis.interface.encodeFunctionData("getJob", [0])
    }, "latest"]
  };
  const kvietimoRezultatas = await network.provider.send(kvietimoUzklausa.method, kvietimoUzklausa.params);
  const nuskaitytasDarbas = sutartis.interface.decodeFunctionResult("getJob", kvietimoRezultatas)[0].toObject();
  const busenaPoKvietimo = await gautiBusenosKopija();
  assert.deepEqual(busenaPoKvietimo, busenaPriesKvietima);
  assert.deepEqual(nuskaitytasDarbas, busenaPriesKvietima.job);

  const saltinioVersija = gautiSaltinioVersija(projektoKatalogas);
  const kompiliatoriausNustatymai = kompiliavimoDuomenys.input.settings;
  const ataskaita = {
    sourceCommit: saltinioVersija.commit,
    sourceDirty: saltinioVersija.dirty,
    sourceHash: gautiFailoHash(path.join(projektoKatalogas, "contracts", "TrustEscrow.sol")),
    scriptHash: gautiFailoHash(__filename),
    network: network.name,
    chainId: Number(chainId),
    contractAddress: sutartiesAdresas,
    initialTimestamp: pradinisBlokas.timestamp,
    runtimeCodeHash: ethers.keccak256(idiegtasKodas),
    compiler: {
      version: kompiliavimoDuomenys.solcLongVersion,
      optimizer: kompiliatoriausNustatymai.optimizer,
      evmVersion: kompiliatoriausNustatymai.evmVersion
    },
    tools: { node: process.version, hardhat: require("hardhat/package.json").version, ethers: ethers.version },
    participants: { client: uzsakovas.address, freelancer: vykdytojas.address, arbitrator: arbitras.address },
    transactionFees: {
      maxFeePerGasWei: transakcijosMokesciai.maxFeePerGas,
      maxPriorityFeePerGasWei: transakcijosMokesciai.maxPriorityFeePerGas
    },
    deploymentReceipt: await network.provider.send("eth_getTransactionReceipt", [diegimoKvitas.hash]),
    scenarios: scenarijai,
    summary: santrauka,
    transactions: transakcijos,
    ethCall: {
      request: kvietimoUzklausa,
      result: kvietimoRezultatas,
      decoded: nuskaitytasDarbas,
      before: busenaPriesKvietima,
      after: busenaPoKvietimo,
      transactionCreated: false
    },
    finalAccounting: await tikrintiApskaita()
  };

  const rezultatuKatalogas = path.join(projektoKatalogas, "reports", "latest");
  fs.mkdirSync(rezultatuKatalogas, { recursive: true });
  fs.writeFileSync(path.join(rezultatuKatalogas, "gas.json"), `${parengtiJson(ataskaita)}\n`);

  const pirmasKvietimas = transakcijos[0];
  const optimizatorius = kompiliatoriausNustatymai.optimizer.enabled ? kompiliatoriausNustatymai.optimizer.runs : "off";
  const eilutes = [
    "# Vietinio gas matavimo rezultatai",
    "",
    `Kodo commit: \`${ataskaita.sourceCommit}\`. Tinklas: Hardhat, chain ID ${chainId}.`,
    `Solidity ${kompiliavimoDuomenys.solcLongVersion}, optimizer ${optimizatorius}, EVM ${kompiliatoriausNustatymai.evmVersion}.`,
    "",
    "Pirmas kiekvienos funkcijos patvirtintas kvietimas; visi kvitai ir pakartotinių kvietimų ribos pateikti gas.json.",
    "",
    "| Funkcija | Pakeičiami duomenys | gasUsed |",
    "|---|---|---:|"
  ];
  for (const eilute of santrauka) {
    eilutes.push(`| \`${eilute.functionName}\` | ${eilute.stateChanges} | ${eilute.gasUsed} |`);
  }
  eilutes.push(
    "",
    `Pirmojo createJob mokestis: ${pirmasKvietimas.gasUsed} × ${pirmasKvietimas.effectiveGasPriceWei} wei = ${pirmasKvietimas.feeWei} wei (${ethers.formatEther(pirmasKvietimas.feeWei)} ETH).`,
    `Atskirai į sutartį pervesta ${pirmasKvietimas.valueWei} wei (${ethers.formatEther(pirmasKvietimas.valueWei)} ETH).`,
    "",
    `eth_call → getJob(0): būsena ${nuskaitytasDarbas.state}, pradinė įmoka ${nuskaitytasDarbas.amount} wei.`,
    "Prieš ir po kvietimo sutampa blokas, paskyros nonce, piniginės balansas, darbo duomenys ir apskaita.",
    "Kvietimas nesukūrė transakcijos ir nepaėmė tinklo transakcijos mokesčio; skaičiavimą atliko vietinis mazgas.",
    ""
  );
  fs.writeFileSync(path.join(rezultatuKatalogas, "gas.md"), eilutes.join("\n"));

  const BUSENOS = ["Funded", "InProgress", "Submitted", "Completed", "Cancelled", "Disputed", "Resolved"];
  const eth = (wei) => `${ethers.formatEther(wei).replace(/\.0$/, "")} ETH`;
  const eilute = (pavadinimas, reiksme) => console.log(`  ${pavadinimas.padEnd(20)}${reiksme}`);

  console.log("gas matavimas");
  eilute("Tinklas", network.name);
  eilute("Chain ID", chainId);
  eilute("Source commit", `${ataskaita.sourceCommit}${ataskaita.sourceDirty ? " (su neįrašytais pakeitimais)" : ""}`);
  eilute("Scenarijai", scenarijai.length);
  eilute("Transakcijos", transakcijos.length);

  console.log("\ngasUsed – pirmojo kiekvienos funkcijos kvietimo kvito reikšmė, ne vidurkis ir ne gas limit.");
  console.log("min ir max – visų tos funkcijos kvietimų (samples) ribos.\n");
  console.log(`  ${"Funkcija".padEnd(20)}${"gasUsed".padStart(8)}${"samples".padStart(9)}${"min".padStart(8)}${"max".padStart(8)}  Pakeičiami duomenys`);
  for (const funkcija of santrauka) {
    console.log(`  ${funkcija.functionName.padEnd(20)}${String(funkcija.gasUsed).padStart(8)}${String(funkcija.samples).padStart(9)}` +
      `${String(funkcija.minGasUsed).padStart(8)}${String(funkcija.maxGasUsed).padStart(8)}  ${funkcija.stateChanges}`);
  }

  console.log(`\nPirmojo createJob mokestis (tx ${pirmasKvietimas.transactionHash})`);
  eilute("gasUsed", pirmasKvietimas.gasUsed);
  eilute("effectiveGasPrice", `${pirmasKvietimas.effectiveGasPriceWei} wei (${ethers.formatUnits(pirmasKvietimas.effectiveGasPriceWei, "gwei")} gwei)`);
  eilute("Mokestis", `${pirmasKvietimas.gasUsed} × ${pirmasKvietimas.effectiveGasPriceWei} wei = ${pirmasKvietimas.feeWei} wei (${eth(pirmasKvietimas.feeWei)})`);
  eilute("Įmoka (value)", `${eth(pirmasKvietimas.valueWei)} – pervesta į sutartį, tai ne mokestis`);

  const kvietimoDarboId = sutartis.interface.decodeFunctionData("getJob", kvietimoUzklausa.params[0].data)[0];
  console.log(`\neth_call: getJob(${kvietimoDarboId})`);
  eilute("Atsakymas", `darbas #${kvietimoDarboId}, state ${BUSENOS[Number(nuskaitytasDarbas.state)]}, amount ${eth(nuskaitytasDarbas.amount)}`);
  const palyginimas = [
    ["Blokas", BigInt(busenaPriesKvietima.blockNumber), BigInt(busenaPoKvietimo.blockNumber)],
    ["Užsakovo nonce", BigInt(busenaPriesKvietima.clientNonce), BigInt(busenaPoKvietimo.clientNonce)],
    ["Užsakovo balansas", eth(busenaPriesKvietima.clientBalanceWei), eth(busenaPoKvietimo.clientBalanceWei)],
    [`Darbo #${kvietimoDarboId} state`, BUSENOS[Number(busenaPriesKvietima.job.state)], BUSENOS[Number(busenaPoKvietimo.job.state)]],
    ["totalLocked", eth(busenaPriesKvietima.accounting.totalLockedWei), eth(busenaPoKvietimo.accounting.totalLockedWei)],
    ["totalWithdrawable", eth(busenaPriesKvietima.accounting.totalWithdrawableWei), eth(busenaPoKvietimo.accounting.totalWithdrawableWei)],
    ["Sutarties likutis", eth(busenaPriesKvietima.accounting.contractBalanceWei), eth(busenaPoKvietimo.accounting.contractBalanceWei)]
  ];
  console.log(`  ${"".padEnd(20)}${"Prieš".padEnd(30)}Po`);
  for (const [pavadinimas, pries, po] of palyginimas) {
    console.log(`  ${pavadinimas.padEnd(20)}${String(pries).padEnd(30)}${po}`);
  }
  const nonceNepakito = busenaPoKvietimo.clientNonce === busenaPriesKvietima.clientNonce;
  const balansasNepakito = busenaPoKvietimo.clientBalanceWei === busenaPriesKvietima.clientBalanceWei;
  eilute("Transakcija", nonceNepakito ? "nesukurta (nonce nepakito)" : "sukurta");
  eilute("Tinklo mokestis", balansasNepakito ? "nesumokėtas (balansas nepakito)" : "sumokėtas");

  console.log("\nVisi kvitai: reports/latest/gas.json, santrauka: reports/latest/gas.md");
}

vykdytiGasAnalize().catch(function (klaida) {
  console.error(klaida.shortMessage || klaida.message);
  process.exitCode = 1;
});
