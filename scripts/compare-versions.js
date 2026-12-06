const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync, spawnSync } = require("node:child_process");
const { createHash } = require("node:crypto");

const root = path.join(__dirname, "..");
const modules = path.join(root, "node_modules");
const hash = (value) => createHash("sha256").update(value).digest("hex");

function git(args, options = {}) {
  return execFileSync("git", args, { cwd: root, maxBuffer: 32 * 1024 * 1024, ...options });
}

function revision(ref) {
  return git(["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`], { encoding: "utf8", stdio: "pipe" }).trim();
}

function firstRevision(refs) {
  for (const ref of refs) {
    try {
      return { ref, commit: revision(ref) };
    } catch {
      continue;
    }
  }
  throw new Error(`None of these revisions exist: ${refs.join(", ")}.`);
}

function snapshot(commit, directory) {
  fs.mkdirSync(directory);
  execFileSync("tar", ["-xf", "-", "-C", directory], {
    input: git(["archive", "--format=tar", commit]), maxBuffer: 32 * 1024 * 1024
  });
  fs.symlinkSync(modules, path.join(directory, "node_modules"), "dir");
}

function files(directory, relative) {
  const full = path.join(directory, relative);
  if (!fs.existsSync(full)) return [];
  if (fs.lstatSync(full).isFile()) return [relative];
  return fs.readdirSync(full).sort().flatMap(name => files(directory, path.join(relative, name)));
}

function suite(directory) {
  const names = [...files(directory, "test"), ...files(directory, "contracts/test")].sort();
  const digest = createHash("sha256");
  for (const name of names) {
    digest.update(name.split(path.sep).join("/")).update("\0");
    digest.update(fs.readFileSync(path.join(directory, name))).update("\0");
  }
  return { sha256: digest.digest("hex"), files: names.map(name => name.split(path.sep).join("/")) };
}

function readJson(directory, filename) {
  return JSON.parse(fs.readFileSync(path.join(directory, filename), "utf8"));
}

function lockDependencies(directory) {
  const lock = readJson(directory, "package-lock.json");
  delete lock.version;
  delete lock.packages[""].version;
  return JSON.stringify(lock);
}

function runTests(directory, label, output) {
  const runner = `
    const fs = require("node:fs");
    const hre = require("hardhat");
    hre.config.mocha.reporter = "json";
    hre.config.mocha.reporterOption = { output: ".comparison-tests.json" };
    const chain = hre.config.networks.hardhat;
    fs.writeFileSync(".comparison-settings.json", JSON.stringify({
      compilers: hre.config.solidity.compilers,
      chainId: chain.chainId,
      hardfork: chain.hardfork,
      initialDate: chain.initialDate,
      initialBaseFeePerGas: chain.initialBaseFeePerGas,
      blockGasLimit: chain.blockGasLimit
    }));
    hre.run("test").catch(error => { console.error(error); process.exitCode = 1; });
  `;
  const result = spawnSync(process.execPath, ["-e", runner], {
    cwd: directory,
    encoding: "utf8",
    timeout: 120000,
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, HARDHAT_NETWORK: "hardhat", NO_COLOR: "1", FORCE_COLOR: "0" }
  });
  const normalize = value => String(value || "").split(directory + path.sep).join(`${label}/`);
  const transcript = `${normalize(result.stdout)}\n${normalize(result.stderr)}`;
  fs.writeFileSync(path.join(output, `${label}-tests.txt`), transcript);
  if (result.error) throw result.error;
  const resultsPath = path.join(directory, ".comparison-tests.json");
  if (!fs.existsSync(resultsPath)) throw new Error(`${label}: tests did not produce results; inspect the saved log.`);
  const tests = JSON.parse(normalize(fs.readFileSync(resultsPath, "utf8")));
  fs.writeFileSync(path.join(output, `${label}-tests.json`), `${JSON.stringify(tests, null, 2)}\n`);
  const artifact = readJson(directory, "artifacts/contracts/TrustEscrow.sol/TrustEscrow.json");
  return {
    exitCode: result.status,
    tests: tests.stats.tests,
    passes: tests.stats.passes,
    failures: tests.stats.failures,
    pending: tests.stats.pending,
    sourceHash: hash(fs.readFileSync(path.join(directory, "contracts/TrustEscrow.sol"))),
    deploymentCheckerHash: hash(fs.readFileSync(path.join(directory, "scripts/check-deployment.js"))),
    runtimeBytecodeSha256: hash(Buffer.from(artifact.deployedBytecode.slice(2), "hex")),
    failingTests: tests.failures.map(test => ({ title: test.fullTitle, message: test.err.message })),
    settings: readJson(directory, ".comparison-settings.json")
  };
}

function runGas(directory, label, commit, output) {
  const result = spawnSync(process.execPath, [path.join(modules, "hardhat", "internal", "cli", "cli.js"), "run", "scripts/gas.js"], {
    cwd: directory,
    encoding: "utf8",
    timeout: 120000,
    maxBuffer: 16 * 1024 * 1024,
    env: { ...process.env, SOURCE_COMMIT: commit, NO_COLOR: "1", FORCE_COLOR: "0" }
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${label}: gas analysis failed.\n${result.stderr}`);
  const report = readJson(directory, "reports/latest/gas.json");
  fs.writeFileSync(path.join(output, `${label}-gas.json`), `${JSON.stringify(report, null, 2)}\n`);
  return Object.fromEntries(report.summary.map(row => [row.functionName, Number(row.gasUsed)]));
}

function main() {
  const args = process.argv.slice(2);
  if (args.length > 3) throw new Error("Usage: node scripts/compare-versions.js [baseline] [candidate] [output]");
  const [baselineArg, candidateRef = "HEAD", destination = "reports/latest"] = args;
  const baselineRefs = baselineArg ? [baselineArg] : ["v0.2", "V0.2-Blockchain", "origin/V0.2-Blockchain", "061d110f1532ade4e0ad37c54292c1ea4df3ddbc"];
  if (!fs.existsSync(modules)) throw new Error("Run npm ci before comparing versions.");
  const changed = git(["status", "--porcelain", "--untracked-files=all", "--", "contracts", "test", "scripts",
    "hardhat.config.js", "package.json", "package-lock.json"], { encoding: "utf8" }).trim();
  if (changed) throw new Error("Commit code, tests and tool changes before comparing revisions.");
  const { ref: baselineRef, commit: baselineCommit } = firstRevision(baselineRefs);
  const candidateCommit = revision(candidateRef);
  const output = path.resolve(root, destination);
  const temporary = fs.mkdtempSync(path.join(os.tmpdir(), "escrow-comparison-"));
  fs.mkdirSync(output, { recursive: true });

  try {
    const baseline = path.join(temporary, "baseline");
    const candidate = path.join(temporary, "candidate");
    snapshot(baselineCommit, baseline);
    snapshot(candidateCommit, candidate);

    const configHash = hash(fs.readFileSync(path.join(candidate, "hardhat.config.js")));
    if (hash(fs.readFileSync(path.join(baseline, "hardhat.config.js"))) !== configHash ||
        lockDependencies(baseline) !== lockDependencies(candidate)) {
      throw new Error("Both versions must use the same dependency lock and Hardhat configuration.");
    }
    const dependencies = readJson(candidate, "package.json").devDependencies;
    for (const [name, expected] of Object.entries(dependencies)) {
      const actual = JSON.parse(fs.readFileSync(path.join(modules, name, "package.json"), "utf8")).version;
      if (actual !== expected) throw new Error(`Installed ${name} is ${actual}; expected ${expected}. Run npm ci.`);
    }

    for (const relative of ["test", "contracts/test"]) {
      fs.rmSync(path.join(baseline, relative), { recursive: true, force: true });
      if (fs.existsSync(path.join(candidate, relative))) {
        fs.cpSync(path.join(candidate, relative), path.join(baseline, relative), { recursive: true });
      }
    }
    const testSuite = suite(candidate);
    if (suite(baseline).sha256 !== testSuite.sha256) throw new Error("The test suites differ.");

    console.log(`Baseline: ${baselineRef} (${baselineCommit})`);
    const before = runTests(baseline, "baseline", output);
    console.log(`Candidate: ${candidateRef} (${candidateCommit})`);
    const after = runTests(candidate, "candidate", output);
    if (JSON.stringify(before.settings) !== JSON.stringify(after.settings)) {
      throw new Error("The effective compiler or network settings differ.");
    }

    fs.cpSync(path.join(candidate, "scripts", "gas.js"), path.join(baseline, "scripts", "gas.js"));
    const gasBefore = runGas(baseline, "baseline", baselineCommit, output);
    const gasAfter = runGas(candidate, "candidate", candidateCommit, output);
    const gas = Object.keys(gasAfter).map(functionName => ({
      functionName,
      baseline: gasBefore[functionName] ?? null,
      candidate: gasAfter[functionName],
      change: gasBefore[functionName] === undefined ? null : gasAfter[functionName] - gasBefore[functionName]
    }));
    const report = {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      scope: "Contract, deployment tools and gas; no GUI or public-network test",
      nodeVersion: process.version,
      compiler: require("solc").version(),
      dependencies,
      configSha256: configHash,
      testSuite,
      gasScriptSha256: hash(fs.readFileSync(path.join(candidate, "scripts", "gas.js"))),
      gas,
      baseline: { ref: baselineRef, commit: baselineCommit, ...before },
      candidate: { ref: candidateRef, commit: candidateCommit, ...after }
    };
    fs.writeFileSync(path.join(output, "comparison.json"), `${JSON.stringify(report, null, 2)}\n`);
    console.table([
      { version: baselineRef, passes: before.passes, failures: before.failures, pending: before.pending },
      { version: candidateRef, passes: after.passes, failures: after.failures, pending: after.pending }
    ]);
    console.table(gas);
    console.log(`Comparison saved to ${path.relative(root, output)}/comparison.json.`);
    if (after.exitCode !== 0 || after.failures !== 0 || after.pending !== 0 || after.tests === 0) {
      throw new Error("The candidate version did not pass the complete suite.");
    }
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}

main();
