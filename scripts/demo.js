const assert = require("node:assert/strict");
const { ethers, network } = require("hardhat");
const { deploy } = require("./deploy");

async function confirmed(label, transaction) {
  const receipt = await (await transaction).wait();
  assert.equal(receipt.status, 1);
  console.log(`${label}: ${receipt.hash}`);
  return receipt;
}

async function main() {
  if (!["hardhat", "localhost"].includes(network.name)) {
    throw new Error("The demonstration only supports local networks.");
  }
  const { contract, signers } = await deploy();
  const [client, freelancer, arbitrator, outsider] = signers;
  const amount = ethers.parseEther("0.01");
  const { timestamp } = await ethers.provider.getBlock("latest");

  await confirmed("Create job", contract.createJob(
    freelancer.address, arbitrator.address, "Svetainės maketas", timestamp + 86400, 3600,
    { value: amount }
  ));
  const before = Array.from(await contract.getJob(0));
  await assert.rejects(async () => {
    await (await contract.connect(outsider).acceptJob(0, { gasLimit: 200000 })).wait();
  }, /Unauthorized/);
  assert.deepEqual(Array.from(await contract.getJob(0)), before);
  assert.equal(await contract.totalLocked(), amount);
  assert.equal(await contract.totalWithdrawable(), 0n);
  console.log("Unauthorized acceptance rejected; job and accounting unchanged.");

  await confirmed("Accept job", contract.connect(freelancer).acceptJob(0));
  await confirmed("Submit work", contract.connect(freelancer).submitWork(0, ethers.id("demo-result-v1")));
  await confirmed("Approve work", contract.approveWork(0));
  assert.equal((await contract.getJob(0)).state, 3n);
  assert.equal(await contract.balances(freelancer.address), amount);
  assert.equal(await contract.totalLocked(), 0n);

  const freelancerBefore = await ethers.provider.getBalance(freelancer.address);
  const payment = await confirmed("Withdraw payment", contract.connect(freelancer).withdraw());
  const freelancerAfter = await ethers.provider.getBalance(freelancer.address);
  assert.equal(freelancerAfter - freelancerBefore + payment.fee, amount);
  assert.equal(await contract.balances(freelancer.address), 0n);

  await confirmed("Create second job", contract.createJob(
    freelancer.address, arbitrator.address, "Dokumentacijos peržiūra", timestamp + 86400, 3600,
    { value: amount }
  ));
  await confirmed("Cancel second job", contract.cancelJob(1));
  assert.equal((await contract.getJob(1)).state, 4n);
  assert.equal(await contract.balances(client.address), amount);

  await confirmed("Create third job", contract.createJob(
    freelancer.address, arbitrator.address, "Logotipo eskizai", timestamp + 86400, 3600,
    { value: amount }
  ));
  await confirmed("Accept third job", contract.connect(freelancer).acceptJob(2));
  await confirmed("Freelancer refunds client", contract.connect(freelancer).refundClient(2));
  assert.equal((await contract.getJob(2)).state, 4n);
  assert.equal(await contract.balances(client.address), amount * 2n);

  const clientBefore = await ethers.provider.getBalance(client.address);
  const refund = await confirmed("Withdraw refund", contract.withdraw());
  const clientAfter = await ethers.provider.getBalance(client.address);
  assert.equal(clientAfter - clientBefore + refund.fee, amount * 2n);
  assert.equal(await contract.totalLocked(), 0n);
  assert.equal(await contract.totalWithdrawable(), 0n);
  assert.equal(await ethers.provider.getBalance(await contract.getAddress()), 0n);

  console.table({
    completedJobs: 1,
    cancelledJobs: 2,
    freelancerPaymentWei: amount.toString(),
    clientRefundWei: (amount * 2n).toString(),
    remainingContractWei: "0"
  });
}

main().catch((error) => {
  console.error(error.shortMessage || error.message);
  process.exitCode = 1;
});
