const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createHash } = require("node:crypto");
const { ethers, artifacts, network } = require("hardhat");

const changes = {
  createJob: "Sukuria darbą, įrašo dalyvius, sumą ir terminus.",
  acceptJob: "Pakeičia darbo būseną į InProgress.",
  submitWork: "Įrašo rezultato maišą, peržiūros terminą ir būseną.",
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

function source(root) {
  if (process.env.SOURCE_COMMIT) return { commit: process.env.SOURCE_COMMIT, dirty: false };
  try {
    const run = (args) => execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: "pipe" }).trim();
    return { commit: run(["rev-parse", "HEAD"]), dirty: run(["status", "--porcelain"]).length > 0 };
  } catch {
    return { commit: "unknown", dirty: true };
  }
}

function sha256(filename) {
  return createHash("sha256").update(fs.readFileSync(filename)).digest("hex");
}

function json(value) {
  return JSON.stringify(value, (_, item) => typeof item === "bigint" ? item.toString() : item, 2);
}

async function main() {
  if (network.name !== "hardhat") {
    throw new Error("Gas analysis requires the isolated hardhat network; omit --network.");
  }
  const { chainId } = await ethers.provider.getNetwork();
  if (chainId !== 31337n) throw new Error("Gas analysis requires local chain 31337.");

  const root = path.join(__dirname, "..");
  const [client, freelancer, arbitrator] = await ethers.getSigners();
  const fees = { maxFeePerGas: ethers.parseUnits("3", "gwei"), maxPriorityFeePerGas: ethers.parseUnits("1", "gwei") };
  const genesis = await ethers.provider.getBlock(0);
  let nextTimestamp = genesis.timestamp + 1;
  await network.provider.send("evm_setNextBlockTimestamp", [nextTimestamp++]);
  const factory = await ethers.getContractFactory("TrustEscrow", client);
  const contract = await factory.deploy(fees);
  const deployment = await contract.deploymentTransaction().wait();
  assert.equal(deployment.status, 1);
  const address = await contract.getAddress();
  const artifact = await artifacts.readArtifact("TrustEscrow");
  const build = await artifacts.getBuildInfo("contracts/TrustEscrow.sol:TrustEscrow");
  const runtimeCode = await ethers.provider.getCode(address);
  assert.equal(runtimeCode, artifact.deployedBytecode);

  const transactions = [];
  const scenarios = [];
  const amount = ethers.parseEther("0.01");
  const reviewPeriod = 3600;
  const deliveryPeriod = 86400;

  async function accounting() {
    const locked = await contract.totalLocked();
    const available = await contract.totalWithdrawable();
    const actual = await ethers.provider.getBalance(address);
    const clientCredit = await contract.balances(client.address);
    const freelancerCredit = await contract.balances(freelancer.address);
    const arbitratorCredit = await contract.balances(arbitrator.address);
    assert.equal(actual, locked + available);
    assert.equal(available, clientCredit + freelancerCredit + arbitratorCredit);
    return { contractBalanceWei: actual, totalLockedWei: locked, totalWithdrawableWei: available };
  }

  async function action(scenario, functionName, signer, args = [], value = 0n) {
    await network.provider.send("evm_setNextBlockTimestamp", [nextTimestamp++]);
    const tx = await contract.connect(signer)[functionName](...args, { ...fees, value });
    const receipt = await tx.wait();
    assert.equal(receipt.status, 1);
    const rawReceipt = await network.provider.send("eth_getTransactionReceipt", [receipt.hash]);
    assert.equal(rawReceipt.status, "0x1");
    const gasUsed = BigInt(rawReceipt.gasUsed);
    const effectiveGasPrice = BigInt(rawReceipt.effectiveGasPrice);
    assert.equal(gasUsed, receipt.gasUsed);
    assert.equal(effectiveGasPrice, receipt.gasPrice);
    const block = await ethers.provider.getBlock(receipt.blockNumber);
    assert.equal(block.timestamp, nextTimestamp - 1);
    transactions.push({
      scenario, functionName, arguments: args, from: signer.address,
      transactionHash: receipt.hash, blockNumber: receipt.blockNumber, blockTimestamp: block.timestamp,
      gasUsed, effectiveGasPriceWei: effectiveGasPrice, feeWei: gasUsed * effectiveGasPrice,
      valueWei: tx.value, input: tx.data, stateChanges: changes[functionName],
      accountingAfter: await accounting(), receipt: rawReceipt
    });
  }

  const supported = Object.keys(changes).filter((name) => contract.interface.getFunction(name));
  const scenarioNames = ["success", "cancellation", "arbitration", "delivery-timeout", "review-timeout", "arbitration-timeout"];
  if (supported.includes("refundClient")) scenarioNames.push("freelancer-refund");

  for (const scenario of scenarioNames) {
    const jobId = await contract.jobCount();
    const deliveryDeadline = nextTimestamp + deliveryPeriod;
    const workHash = ethers.id(`${scenario}-result`);
    await action(scenario, "createJob", client, [freelancer.address, arbitrator.address, "Paslaugos testas", deliveryDeadline, reviewPeriod], amount);
    let clientShare = 0n;
    let freelancerShare = amount;
    let finalState = 3n;

    if (scenario === "cancellation") {
      await action(scenario, "cancelJob", client, [jobId]);
      clientShare = amount;
      freelancerShare = 0n;
      finalState = 4n;
    } else {
      await action(scenario, "acceptJob", freelancer, [jobId]);
      if (scenario === "delivery-timeout") {
        nextTimestamp = deliveryDeadline + 1;
        await action(scenario, "refundExpiredJob", client, [jobId]);
        clientShare = amount;
        freelancerShare = 0n;
        finalState = 4n;
      } else if (scenario === "freelancer-refund") {
        await action(scenario, "refundClient", freelancer, [jobId]);
        clientShare = amount;
        freelancerShare = 0n;
        finalState = 4n;
      } else {
        await action(scenario, "submitWork", freelancer, [jobId, workHash]);
        if (scenario === "success") {
          await action(scenario, "approveWork", client, [jobId]);
        } else if (scenario === "review-timeout") {
          nextTimestamp = Number((await contract.getJob(jobId)).reviewDeadline) + 1;
          await action(scenario, "claimAfterDeadline", freelancer, [jobId]);
        } else {
          await action(scenario, "openDispute", client, [jobId]);
          finalState = 6n;
          if (scenario === "arbitration") {
            freelancerShare = ethers.parseEther("0.006");
            clientShare = amount - freelancerShare;
            await action(scenario, "resolveDispute", arbitrator, [jobId, freelancerShare]);
          } else {
            freelancerShare = amount / 2n;
            clientShare = amount - freelancerShare;
            nextTimestamp = Number((await contract.getJob(jobId)).disputeDeadline) + 1;
            await action(scenario, "expireDispute", freelancer, [jobId]);
          }
        }
      }
    }

    assert.equal((await contract.getJob(jobId)).state, finalState);
    assert.equal(await contract.balances(client.address), clientShare);
    assert.equal(await contract.balances(freelancer.address), freelancerShare);
    for (const signer of [client, freelancer]) {
      const credit = await contract.balances(signer.address);
      if (credit === 0n) continue;
      const before = await ethers.provider.getBalance(signer.address);
      await action(scenario, "withdraw", signer);
      const after = await ethers.provider.getBalance(signer.address);
      assert.equal(after - before + transactions.at(-1).feeWei, credit);
    }
    assert.equal((await accounting()).contractBalanceWei, 0n);
    scenarios.push({ scenario, jobId, title: "Paslaugos testas", amountWei: amount, deliveryDeadline, reviewPeriod, workHash, finalState, clientShareWei: clientShare, freelancerShareWei: freelancerShare });
  }

  const summary = supported.map((functionName) => {
    const rows = transactions.filter((row) => row.functionName === functionName);
    assert.ok(rows.length > 0);
    const values = rows.map((row) => row.gasUsed);
    return {
      functionName, stateChanges: changes[functionName], samples: rows.length,
      gasUsed: rows[0].gasUsed,
      minGasUsed: values.reduce((a, b) => a < b ? a : b),
      maxGasUsed: values.reduce((a, b) => a > b ? a : b),
      transactionHash: rows[0].transactionHash
    };
  });

  async function readSnapshot() {
    return {
      blockNumber: await network.provider.send("eth_blockNumber"),
      clientNonce: await network.provider.send("eth_getTransactionCount", [client.address, "latest"]),
      clientBalanceWei: BigInt(await network.provider.send("eth_getBalance", [client.address, "latest"])),
      job: (await contract.getJob(0)).toObject(),
      accounting: await accounting()
    };
  }
  const beforeCall = await readSnapshot();
  const callRequest = {
    method: "eth_call",
    params: [{ from: client.address, to: address, data: contract.interface.encodeFunctionData("getJob", [0]) }, "latest"]
  };
  const callResult = await network.provider.send(callRequest.method, callRequest.params);
  const decoded = contract.interface.decodeFunctionResult("getJob", callResult)[0].toObject();
  const afterCall = await readSnapshot();
  assert.deepEqual(afterCall, beforeCall);
  assert.deepEqual(decoded, beforeCall.job);

  const report = {
    sourceCommit: source(root).commit,
    sourceDirty: source(root).dirty,
    sourceHash: sha256(path.join(root, "contracts", "TrustEscrow.sol")),
    scriptHash: sha256(__filename),
    network: network.name, chainId: Number(chainId), contractAddress: address,
    initialTimestamp: genesis.timestamp, runtimeCodeHash: ethers.keccak256(runtimeCode),
    compiler: { version: build.solcLongVersion, optimizer: build.input.settings.optimizer, evmVersion: build.input.settings.evmVersion },
    tools: { node: process.version, hardhat: require("hardhat/package.json").version, ethers: ethers.version },
    participants: { client: client.address, freelancer: freelancer.address, arbitrator: arbitrator.address },
    transactionFees: { maxFeePerGasWei: fees.maxFeePerGas, maxPriorityFeePerGasWei: fees.maxPriorityFeePerGas },
    deploymentReceipt: await network.provider.send("eth_getTransactionReceipt", [deployment.hash]),
    scenarios, summary, transactions,
    ethCall: { request: callRequest, result: callResult, decoded, before: beforeCall, after: afterCall, transactionCreated: false },
    finalAccounting: await accounting()
  };

  const output = path.join(root, "reports", "latest");
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, "gas.json"), `${json(report)}\n`);
  const example = transactions[0];
  const markdown = [
    "# Vietinio gas matavimo rezultatai",
    "",
    `Kodo commit: \`${report.sourceCommit}\`. Tinklas: Hardhat, chain ID ${chainId}.`,
    `Solidity ${build.solcLongVersion}, optimizer ${build.input.settings.optimizer.enabled ? build.input.settings.optimizer.runs : "off"}, EVM ${build.input.settings.evmVersion}.`,
    "",
    "Pirmas kiekvienos funkcijos patvirtintas kvietimas; visi kvitai ir pakartotinių kvietimų ribos pateikti gas.json.",
    "",
    "| Funkcija | Pakeičiami duomenys | gasUsed |",
    "|---|---|---:|",
    ...summary.map((row) => `| \`${row.functionName}\` | ${row.stateChanges} | ${row.gasUsed} |`),
    "",
    `Pirmojo createJob mokestis: ${example.gasUsed} × ${example.effectiveGasPriceWei} wei = ${example.feeWei} wei (${ethers.formatEther(example.feeWei)} ETH).`,
    `Atskirai į sutartį pervesta ${example.valueWei} wei (${ethers.formatEther(example.valueWei)} ETH).`,
    "",
    `eth_call → getJob(0): būsena ${decoded.state}, pradinė įmoka ${decoded.amount} wei.`,
    `Prieš ir po kvietimo sutampa blokas, paskyros nonce, piniginės balansas, darbo duomenys ir apskaita.`,
    "Kvietimas nesukūrė transakcijos ir nepaėmė tinklo transakcijos mokesčio; skaičiavimą atliko vietinis mazgas.",
    ""
  ].join("\n");
  fs.writeFileSync(path.join(output, "gas.md"), markdown);
  console.table(summary.map(({ functionName, gasUsed, samples }) => ({ functionName, gasUsed: gasUsed.toString(), samples })));
  console.log(`${transactions.length} confirmed transactions; reports/latest/gas.json`);
  console.log("eth_call returned job 0; state, balance, block and nonce remained unchanged.");
}

main().catch((error) => {
  console.error(error.shortMessage || error.message);
  process.exitCode = 1;
});
