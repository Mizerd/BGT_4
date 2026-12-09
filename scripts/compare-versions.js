const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");

const projektoKatalogas = path.join(__dirname, "..");
const moduliuKatalogas = path.join(projektoKatalogas, "node_modules");
const BAZINES_VERSIJOS = ["v0.2", "V0.2-Blockchain", "origin/V0.2-Blockchain", "061d110f1532ade4e0ad37c54292c1ea4df3ddbc"];

function gautiMaisa(turinys) {
  return createHash("sha256").update(turinys).digest("hex");
}

function vykdytiGitKomanda(argumentai, parinktys = {}) {
  return execFileSync("git", argumentai, { cwd: projektoKatalogas, maxBuffer: 32 * 1024 * 1024, ...parinktys });
}

function gautiCommitId(nuoroda) {
  const argumentai = ["rev-parse", "--verify", "--end-of-options", `${nuoroda}^{commit}`];
  return vykdytiGitKomanda(argumentai, { encoding: "utf8", stdio: "pipe" }).trim();
}

function rastiBazineVersija(nuorodos) {
  for (const nuoroda of nuorodos) {
    try {
      return { ref: nuoroda, commit: gautiCommitId(nuoroda) };
    } catch {
      continue;
    }
  }
  throw new Error(`None of these revisions exist: ${nuorodos.join(", ")}.`);
}

function isskleistiVersija(commitId, katalogas) {
  fs.mkdirSync(katalogas);
  const archyvas = vykdytiGitKomanda(["archive", "--format=tar", commitId]);
  execFileSync("tar", ["-xf", "-", "-C", katalogas], { input: archyvas, maxBuffer: 32 * 1024 * 1024 });
  fs.symlinkSync(moduliuKatalogas, path.join(katalogas, "node_modules"), "dir");
}

function surinktiFailus(katalogas, santykinisKelias) {
  const pilnasKelias = path.join(katalogas, santykinisKelias);
  if (!fs.existsSync(pilnasKelias)) return [];
  if (fs.lstatSync(pilnasKelias).isFile()) return [santykinisKelias];

  const failai = [];
  for (const pavadinimas of fs.readdirSync(pilnasKelias).sort()) {
    failai.push(...surinktiFailus(katalogas, path.join(santykinisKelias, pavadinimas)));
  }
  return failai;
}

function gautiTestuRinkini(katalogas) {
  const failai = [...surinktiFailus(katalogas, "test"), ...surinktiFailus(katalogas, "contracts/test")].sort();
  const maisa = createHash("sha256");
  for (const failas of failai) {
    maisa.update(failas.split(path.sep).join("/")).update("\0");
    maisa.update(fs.readFileSync(path.join(katalogas, failas))).update("\0");
  }
  return { sha256: maisa.digest("hex"), files: failai.map(failas => failas.split(path.sep).join("/")) };
}

function skaitytiJson(katalogas, failoPavadinimas) {
  return JSON.parse(fs.readFileSync(path.join(katalogas, failoPavadinimas), "utf8"));
}

function gautiPriklausomybes(katalogas) {
  const uzraktas = skaitytiJson(katalogas, "package-lock.json");
  delete uzraktas.version;
  delete uzraktas.packages[""].version;
  return JSON.stringify(uzraktas);
}

// Lyginami faktiški Hardhat nustatymai, ne konfigūracijos failo tekstas:
// failai gali skirtis formatavimu ar pavadinimais, o kompiliavimas ir tinklas – ne.
function gautiEfektyviusNustatymus(katalogas) {
  const skaitymoKodas = `
    const hre = require("hardhat");
    const tinklas = hre.config.networks.hardhat;
    console.log(JSON.stringify({
      compilers: hre.config.solidity.compilers,
      chainId: tinklas.chainId,
      hardfork: tinklas.hardfork,
      initialDate: tinklas.initialDate,
      initialBaseFeePerGas: tinklas.initialBaseFeePerGas,
      blockGasLimit: tinklas.blockGasLimit,
      gas: tinklas.gas,
      gasPrice: tinklas.gasPrice,
      accounts: tinklas.accounts,
      mining: tinklas.mining
    }));
  `;
  const rezultatas = spawnSync(process.execPath, ["-e", skaitymoKodas], {
    cwd: katalogas,
    encoding: "utf8",
    timeout: 60000,
    env: { ...process.env, HARDHAT_NETWORK: "hardhat" }
  });
  if (rezultatas.error) throw rezultatas.error;
  if (rezultatas.status !== 0) throw new Error(`Cannot read Hardhat settings.\n${rezultatas.stderr}`);
  return JSON.parse(rezultatas.stdout.trim().split("\n").pop());
}

function vykdytiTestus(katalogas, zyme, rezultatuKatalogas) {
  const paleidimoKodas = `
    const hre = require("hardhat");
    hre.config.mocha.reporter = "json";
    hre.config.mocha.reporterOption = { output: ".comparison-tests.json" };
    hre.run("test").catch(klaida => { console.error(klaida); process.exitCode = 1; });
  `;
  const rezultatas = spawnSync(process.execPath, ["-e", paleidimoKodas], {
    cwd: katalogas,
    encoding: "utf8",
    timeout: 180000,
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, HARDHAT_NETWORK: "hardhat", NO_COLOR: "1", FORCE_COLOR: "0" }
  });

  // Laikino katalogo kelias pakeičiamas žyme, kad ataskaitos nepriklausytų nuo kompiuterio.
  function sutvarkytiKelius(tekstas) {
    return String(tekstas || "").split(katalogas + path.sep).join(`${zyme}/`);
  }
  const zurnalas = `${sutvarkytiKelius(rezultatas.stdout)}\n${sutvarkytiKelius(rezultatas.stderr)}`;
  fs.writeFileSync(path.join(rezultatuKatalogas, `${zyme}-tests.txt`), zurnalas);
  if (rezultatas.error) throw rezultatas.error;

  const testuRezultatuFailas = path.join(katalogas, ".comparison-tests.json");
  if (!fs.existsSync(testuRezultatuFailas)) {
    throw new Error(`${zyme}: tests did not produce results; inspect the saved log.`);
  }
  const testai = JSON.parse(sutvarkytiKelius(fs.readFileSync(testuRezultatuFailas, "utf8")));
  fs.writeFileSync(path.join(rezultatuKatalogas, `${zyme}-tests.json`), `${JSON.stringify(testai, null, 2)}\n`);

  const sutartiesArtefaktas = skaitytiJson(katalogas, "artifacts/contracts/TrustEscrow.sol/TrustEscrow.json");
  const vykdomasKodas = Buffer.from(sutartiesArtefaktas.deployedBytecode.slice(2), "hex");
  const nepavykeTestai = [];
  for (const testas of testai.failures) {
    nepavykeTestai.push({ title: testas.fullTitle, file: testas.file, message: testas.err.message });
  }
  return {
    exitCode: rezultatas.status,
    tests: testai.stats.tests,
    passes: testai.stats.passes,
    failures: testai.stats.failures,
    pending: testai.stats.pending,
    sourceHash: gautiMaisa(fs.readFileSync(path.join(katalogas, "contracts/TrustEscrow.sol"))),
    deploymentCheckerHash: gautiMaisa(fs.readFileSync(path.join(katalogas, "scripts/check-deployment.js"))),
    runtimeBytecodeSha256: gautiMaisa(vykdomasKodas),
    failingTests: nepavykeTestai
  };
}

function matuotiGas(katalogas, zyme, commitId, rezultatuKatalogas) {
  const hardhatCli = path.join(moduliuKatalogas, "hardhat", "internal", "cli", "cli.js");
  const rezultatas = spawnSync(process.execPath, [hardhatCli, "run", "scripts/gas.js"], {
    cwd: katalogas,
    encoding: "utf8",
    timeout: 120000,
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, SOURCE_COMMIT: commitId, NO_COLOR: "1", FORCE_COLOR: "0" }
  });
  if (rezultatas.error) throw rezultatas.error;
  if (rezultatas.status !== 0) throw new Error(`${zyme}: gas analysis failed.\n${rezultatas.stderr}`);

  const ataskaita = skaitytiJson(katalogas, "reports/latest/gas.json");
  fs.writeFileSync(path.join(rezultatuKatalogas, `${zyme}-gas.json`), `${JSON.stringify(ataskaita, null, 2)}\n`);
  const gasPagalFunkcija = {};
  for (const eilute of ataskaita.summary) {
    gasPagalFunkcija[eilute.functionName] = Number(eilute.gasUsed);
  }
  return gasPagalFunkcija;
}

function palygintiVersijas() {
  const argumentai = process.argv.slice(2);
  if (argumentai.length > 3) {
    throw new Error("Usage: node scripts/compare-versions.js [baseline] [candidate] [output]");
  }
  const [bazineNuoroda, naujaNuoroda = "HEAD", rezultatuAplankas = "reports/latest"] = argumentai;
  const bazinesNuorodos = bazineNuoroda ? [bazineNuoroda] : BAZINES_VERSIJOS;
  if (!fs.existsSync(moduliuKatalogas)) throw new Error("Run npm ci before comparing versions.");

  const tikrinamiKeliai = ["contracts", "test", "scripts", "hardhat.config.js", "package.json", "package-lock.json"];
  const pakeitimai = vykdytiGitKomanda(["status", "--porcelain", "--untracked-files=all", "--", ...tikrinamiKeliai],
    { encoding: "utf8" }).trim();
  if (pakeitimai) throw new Error("Commit code, tests and tool changes before comparing revisions.");

  const { ref: ankstesnesNuoroda, commit: ankstesnisCommit } = rastiBazineVersija(bazinesNuorodos);
  const naujasCommit = gautiCommitId(naujaNuoroda);
  const rezultatuKatalogas = path.resolve(projektoKatalogas, rezultatuAplankas);
  const laikinasKatalogas = fs.mkdtempSync(path.join(os.tmpdir(), "escrow-comparison-"));
  fs.mkdirSync(rezultatuKatalogas, { recursive: true });

  try {
    const ankstesneVersija = path.join(laikinasKatalogas, "baseline");
    const naujaVersija = path.join(laikinasKatalogas, "candidate");
    isskleistiVersija(ankstesnisCommit, ankstesneVersija);
    isskleistiVersija(naujasCommit, naujaVersija);

    if (gautiPriklausomybes(ankstesneVersija) !== gautiPriklausomybes(naujaVersija)) {
      throw new Error("Both versions must use the same dependency lock.");
    }
    const priklausomybes = skaitytiJson(naujaVersija, "package.json").devDependencies;
    for (const [paketas, laukiamaVersija] of Object.entries(priklausomybes)) {
      const idiegtaVersija = skaitytiJson(path.join(moduliuKatalogas, paketas), "package.json").version;
      if (idiegtaVersija !== laukiamaVersija) {
        throw new Error(`Installed ${paketas} is ${idiegtaVersija}; expected ${laukiamaVersija}. Run npm ci.`);
      }
    }

    // Abi versijos tikrinamos tuo pačiu naujos versijos testų rinkiniu.
    for (const santykinisKelias of ["test", "contracts/test"]) {
      fs.rmSync(path.join(ankstesneVersija, santykinisKelias), { recursive: true, force: true });
      if (fs.existsSync(path.join(naujaVersija, santykinisKelias))) {
        fs.cpSync(path.join(naujaVersija, santykinisKelias), path.join(ankstesneVersija, santykinisKelias), { recursive: true });
      }
    }
    const testuRinkinys = gautiTestuRinkini(naujaVersija);
    if (gautiTestuRinkini(ankstesneVersija).sha256 !== testuRinkinys.sha256) throw new Error("The test suites differ.");

    const ankstesniNustatymai = gautiEfektyviusNustatymus(ankstesneVersija);
    const naujiNustatymai = gautiEfektyviusNustatymus(naujaVersija);
    if (JSON.stringify(ankstesniNustatymai) !== JSON.stringify(naujiNustatymai)) {
      throw new Error("The effective compiler or network settings differ.");
    }

    console.log(`Baseline: ${ankstesnesNuoroda} (${ankstesnisCommit})`);
    const ankstesniRezultatai = vykdytiTestus(ankstesneVersija, "baseline", rezultatuKatalogas);
    console.log(`Candidate: ${naujaNuoroda} (${naujasCommit})`);
    const naujiRezultatai = vykdytiTestus(naujaVersija, "candidate", rezultatuKatalogas);

    fs.cpSync(path.join(naujaVersija, "scripts", "gas.js"), path.join(ankstesneVersija, "scripts", "gas.js"));
    const ankstesnisGas = matuotiGas(ankstesneVersija, "baseline", ankstesnisCommit, rezultatuKatalogas);
    const naujasGas = matuotiGas(naujaVersija, "candidate", naujasCommit, rezultatuKatalogas);
    const gasPalyginimas = [];
    for (const funkcija of Object.keys(naujasGas)) {
      const pries = ankstesnisGas[funkcija];
      gasPalyginimas.push({
        functionName: funkcija,
        baseline: pries === undefined ? null : pries,
        candidate: naujasGas[funkcija],
        change: pries === undefined ? null : naujasGas[funkcija] - pries
      });
    }

    const ataskaita = {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      scope: "Contract, deployment tools and gas; no GUI or public-network test",
      nodeVersion: process.version,
      compiler: require("solc").version(),
      dependencies: priklausomybes,
      configSha256: gautiMaisa(fs.readFileSync(path.join(naujaVersija, "hardhat.config.js"))),
      testSuite: testuRinkinys,
      gasScriptSha256: gautiMaisa(fs.readFileSync(path.join(naujaVersija, "scripts", "gas.js"))),
      gas: gasPalyginimas,
      baseline: { ref: ankstesnesNuoroda, commit: ankstesnisCommit, ...ankstesniRezultatai, settings: ankstesniNustatymai },
      candidate: { ref: naujaNuoroda, commit: naujasCommit, ...naujiRezultatai, settings: naujiNustatymai }
    };
    fs.writeFileSync(path.join(rezultatuKatalogas, "comparison.json"), `${JSON.stringify(ataskaita, null, 2)}\n`);

    console.table([
      { version: ankstesnesNuoroda, passes: ankstesniRezultatai.passes, failures: ankstesniRezultatai.failures, pending: ankstesniRezultatai.pending },
      { version: naujaNuoroda, passes: naujiRezultatai.passes, failures: naujiRezultatai.failures, pending: naujiRezultatai.pending }
    ]);
    console.table(gasPalyginimas);
    console.log(`Comparison saved to ${path.relative(projektoKatalogas, rezultatuKatalogas)}/comparison.json.`);

    const naujaVersijaPraejo = naujiRezultatai.exitCode === 0 && naujiRezultatai.failures === 0 &&
      naujiRezultatai.pending === 0 && naujiRezultatai.tests > 0;
    if (!naujaVersijaPraejo) throw new Error("The candidate version did not pass the complete suite.");
  } finally {
    fs.rmSync(laikinasKatalogas, { recursive: true, force: true });
  }
}

palygintiVersijas();
