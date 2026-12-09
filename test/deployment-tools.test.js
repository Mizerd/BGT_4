const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createHash } = require("node:crypto");
const { ethers, artifacts, network } = require("hardhat");
const diegimoPatikra = require("../scripts/check-deployment");
const diegimas = require("../scripts/deploy");
const { paruostiBandymoDuomenis, sukurtiDarba } = require("./helpers/escrow");

const PROJEKTO_KATALOGAS = path.join(__dirname, "..");
const VIETINIS_DIEGIMO_FAILAS = path.join(PROJEKTO_KATALOGAS, "deployments", "31337.json");
// v0.2 patikra visada skaito deployments/31337.json.
const arSenaPatikra = diegimoPatikra.tikrintiDiegima === undefined;

function gautiSaltinioHash() {
  const sutartiesKodas = fs.readFileSync(path.join(PROJEKTO_KATALOGAS, "contracts", "TrustEscrow.sol"));
  return createHash("sha256").update(sutartiesKodas).digest("hex");
}

function nuskaitytiFaila(failoKelias) {
  if (!fs.existsSync(failoKelias)) return undefined;
  return fs.readFileSync(failoKelias);
}

function atkurtiFaila(failoKelias, turinys) {
  if (turinys === undefined) fs.rmSync(failoKelias, { force: true });
  else fs.writeFileSync(failoKelias, turinys);
}

async function vykdytiTyliai(veiksmas) {
  const { log, table } = console;
  console.log = function () {};
  console.table = function () {};
  try {
    return await veiksmas();
  } finally {
    console.log = log;
    console.table = table;
  }
}

describe("Diegimo duomenų patikra", function () {
  let laikinasKatalogas;
  let failoKelias;
  let pradinisTurinys;
  let diegimoDuomenys;

  function issaugotiDiegimoDuomenis(pakeitimai = {}) {
    fs.writeFileSync(failoKelias, JSON.stringify({ ...diegimoDuomenys, ...pakeitimai }));
  }

  function tikrintiDiegima() {
    if (arSenaPatikra) return diegimoPatikra.checkDeployment();
    return diegimoPatikra.tikrintiDiegima(failoKelias);
  }

  before(function () {
    laikinasKatalogas = fs.mkdtempSync(path.join(os.tmpdir(), "trustescrow-patikra-"));
    failoKelias = path.join(laikinasKatalogas, "31337.json");
    if (arSenaPatikra) {
      failoKelias = VIETINIS_DIEGIMO_FAILAS;
      pradinisTurinys = nuskaitytiFaila(failoKelias);
      fs.mkdirSync(path.dirname(failoKelias), { recursive: true });
    }
  });

  after(function () {
    if (arSenaPatikra) atkurtiFaila(failoKelias, pradinisTurinys);
    fs.rmSync(laikinasKatalogas, { recursive: true, force: true });
  });

  beforeEach(async function () {
    await network.provider.send("hardhat_reset");
    const sutartis = await ethers.deployContract("TrustEscrow");
    const kvitas = await sutartis.deploymentTransaction().wait();
    const sutartiesArtefaktas = await artifacts.readArtifact("TrustEscrow");
    diegimoDuomenys = {
      contractName: "TrustEscrow",
      address: await sutartis.getAddress(),
      chainId: 31337,
      deploymentTransaction: kvitas.hash,
      blockNumber: kvitas.blockNumber,
      blockHash: kvitas.blockHash,
      sourceCommit: "test-fixture",
      sourceDirty: false,
      sourceHash: gautiSaltinioHash(),
      runtimeCodeHash: ethers.keccak256(sutartiesArtefaktas.deployedBytecode),
      abi: sutartiesArtefaktas.abi
    };
    issaugotiDiegimoDuomenis();
  });

  it("priima tikro diegimo kodą, ABI ir kvitą", async function () {
    assert.deepEqual(await tikrintiDiegima(), diegimoDuomenys);
  });

  it("atmeta netinkamą grandinę ir sutarties pavadinimą", async function () {
    for (const pakeitimai of [{ chainId: 11155111 }, { contractName: "OtherContract" }]) {
      issaugotiDiegimoDuomenis(pakeitimai);
      await assert.rejects(tikrintiDiegima, /different chain or contract/);
    }
  });

  it("atmeta adresą be sutarties kodo", async function () {
    issaugotiDiegimoDuomenis({ address: ethers.ZeroAddress });
    await assert.rejects(tikrintiDiegima, /No contract at this address/);
  });

  it("atmeta pakeistą vykdomo kodo hash", async function () {
    issaugotiDiegimoDuomenis({ runtimeCodeHash: ethers.ZeroHash });
    await assert.rejects(tikrintiDiegima, /Contract code is outdated/);
  });

  it("atmeta pakeistą ABI", async function () {
    issaugotiDiegimoDuomenis({ abi: [] });
    await assert.rejects(tikrintiDiegima, /saved ABI differs/);
  });

  it("atmeta pakeistą šaltinio hash", async function () {
    issaugotiDiegimoDuomenis({ sourceHash: "0".repeat(64) });
    await assert.rejects(tikrintiDiegima, /saved source hash differs/);
  });

  it("atmeta nežinomą diegimo transakciją", async function () {
    issaugotiDiegimoDuomenis({ deploymentTransaction: ethers.ZeroHash });
    await assert.rejects(tikrintiDiegima, /receipt no longer matches/);
  });

  it("atmeta pakeistą diegimo bloką", async function () {
    for (const pakeitimai of [{ blockHash: ethers.ZeroHash }, { blockNumber: diegimoDuomenys.blockNumber + 1 }]) {
      issaugotiDiegimoDuomenis(pakeitimai);
      await assert.rejects(tikrintiDiegima, /receipt no longer matches/);
    }
  });

  it("atmeta grandinėje pakeistą kodą", async function () {
    await network.provider.send("hardhat_setCode", [diegimoDuomenys.address, "0x60006000f3"]);
    await assert.rejects(tikrintiDiegima, /Contract code is outdated/);
  });

  it("po mazgo perkūrimo reikalauja naujo diegimo", async function () {
    await network.provider.send("hardhat_reset");
    await assert.rejects(tikrintiDiegima, /No contract at this address/);
  });
});

describe("Diegimo duomenų išsaugojimas", function () {
  let laikinasKatalogas;
  let pradinisTurinys;
  let sukurtasPavyzdys = false;

  before(function () {
    laikinasKatalogas = fs.mkdtempSync(path.join(os.tmpdir(), "trustescrow-diegimas-"));
    pradinisTurinys = nuskaitytiFaila(VIETINIS_DIEGIMO_FAILAS);
    if (pradinisTurinys === undefined) {
      // Trūkstamas failas sukuriamas ir po testų pašalinamas.
      fs.mkdirSync(path.dirname(VIETINIS_DIEGIMO_FAILAS), { recursive: true });
      fs.writeFileSync(VIETINIS_DIEGIMO_FAILAS, "{\"contractName\":\"TrustEscrow\",\"pavyzdys\":true}\n");
      sukurtasPavyzdys = true;
    }
  });

  after(function () {
    if (sukurtasPavyzdys) fs.rmSync(VIETINIS_DIEGIMO_FAILAS, { force: true });
    else atkurtiFaila(VIETINIS_DIEGIMO_FAILAS, pradinisTurinys);
    fs.rmSync(laikinasKatalogas, { recursive: true, force: true });
  });

  beforeEach(async function () {
    await network.provider.send("hardhat_reset");
  });

  it("demonstracija neperrašo išsaugotų vietinių diegimo duomenų", async function () {
    const turinysPries = nuskaitytiFaila(VIETINIS_DIEGIMO_FAILAS);
    if (diegimas.idiegtiSutarti) {
      const { vykdytiDemonstracija } = require("../scripts/demo");
      await vykdytiTyliai(vykdytiDemonstracija);
    } else {
      // v0.2 deploy() visada įrašydavo failą.
      await vykdytiTyliai(diegimas.deploy);
    }
    assert.deepEqual(nuskaitytiFaila(VIETINIS_DIEGIMO_FAILAS), turinysPries);
  });

  it("išsaugo diegimo duomenis tik nurodytame kataloge", async function () {
    const turinysPries = nuskaitytiFaila(VIETINIS_DIEGIMO_FAILAS);
    const { diegimoDuomenys } = await vykdytiTyliai(function () {
      return diegimas.idiegtiSutarti(laikinasKatalogas);
    });
    const failoKelias = path.join(laikinasKatalogas, "31337.json");
    const issaugotiDuomenys = JSON.parse(fs.readFileSync(failoKelias, "utf8"));

    assert.deepEqual(Object.keys(issaugotiDuomenys), [
      "contractName", "address", "chainId", "network", "deployer", "deploymentTransaction",
      "blockNumber", "blockHash", "sourceCommit", "sourceDirty", "sourceHash",
      "runtimeCodeHash", "participants", "abi"
    ]);
    assert.deepEqual(issaugotiDuomenys, JSON.parse(JSON.stringify(diegimoDuomenys)));
    assert.equal(issaugotiDuomenys.sourceHash, gautiSaltinioHash());
    assert.deepEqual(await vykdytiTyliai(function () {
      return diegimoPatikra.tikrintiDiegima(failoKelias);
    }), issaugotiDuomenys);
    assert.deepEqual(nuskaitytiFaila(VIETINIS_DIEGIMO_FAILAS), turinysPries);
  });

  it("ne Git kopijoje versiją pažymi kaip nežinomą", function () {
    const zipKatalogas = path.join(laikinasKatalogas, "zip-kopija");
    fs.mkdirSync(path.join(zipKatalogas, "contracts"), { recursive: true });
    fs.copyFileSync(
      path.join(PROJEKTO_KATALOGAS, "contracts", "TrustEscrow.sol"),
      path.join(zipKatalogas, "contracts", "TrustEscrow.sol")
    );
    assert.deepEqual(diegimas.gautiSaltinioDuomenis(zipKatalogas), {
      sourceCommit: "unknown",
      sourceDirty: true,
      sourceHash: gautiSaltinioHash()
    });
  });
});

describe("Sepolia įrodymų lentelė", function () {
  let irodymai;

  before(function () {
    // Skriptas pridėtas v0.3, todėl įkeliamas tik šiems testams.
    irodymai = require("../scripts/sepolia-evidence");
  });

  it("aprašo penkis DApp veiksmus su siuntėjais ir įvykiais", async function () {
    const duomenys = await paruostiBandymoDuomenis();
    const { sutartis, uzsakovas, vykdytojas, rezultatoHash } = duomenys;
    const diegimas = { address: await sutartis.getAddress(), abi: sutartis.interface.fragments };

    const { darboId, transakcija } = await sukurtiDarba(duomenys);
    const transakcijos = [transakcija];
    transakcijos.push(await sutartis.connect(vykdytojas).acceptJob(darboId));
    transakcijos.push(await sutartis.connect(vykdytojas).submitWork(darboId, rezultatoHash));
    transakcijos.push(await sutartis.connect(uzsakovas).approveWork(darboId));
    transakcijos.push(await sutartis.connect(vykdytojas).withdraw());

    const eilutes = [];
    for (const tx of transakcijos) {
      eilutes.push(await irodymai.aprasytiTransakcija(ethers.provider, tx.hash, diegimas));
    }
    assert.deepEqual(eilutes.map((eilute) => eilute.funkcija),
      ["createJob", "acceptJob", "submitWork", "approveWork", "withdraw"]);
    assert.deepEqual(eilutes.map((eilute) => eilute.siuntejas),
      [uzsakovas.address, vykdytojas.address, vykdytojas.address, uzsakovas.address, vykdytojas.address]);
    assert.deepEqual(eilutes.map((eilute) => eilute.ivykiai.join(", ")),
      ["JobCreated #0", "JobAccepted #0", "WorkSubmitted #0", "JobCompleted #0", "Withdrawal"]);
    assert.equal(irodymai.sudarytiLentele(eilutes).split("\n").length, 7);
  });

  it("atmeta transakciją, nesiųstą į sutartį", async function () {
    const { sutartis, uzsakovas, vykdytojas } = await paruostiBandymoDuomenis();
    const diegimas = { address: await sutartis.getAddress(), abi: sutartis.interface.fragments };
    const pervedimas = await uzsakovas.sendTransaction({ to: vykdytojas.address, value: 1n });
    await pervedimas.wait();
    await assert.rejects(irodymai.aprasytiTransakcija(ethers.provider, pervedimas.hash, diegimas),
      /was not sent to/);
  });
});
