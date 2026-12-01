const { ethers, network } = require("hardhat");

const State = {
  Funded: 0n,
  InProgress: 1n,
  Submitted: 2n,
  Completed: 3n,
  Cancelled: 4n,
  Disputed: 5n,
  Resolved: 6n
};

async function setup() {
  await network.provider.send("hardhat_reset");
  const [client, freelancer, arbitrator, outsider] = await ethers.getSigners();
  const escrow = await ethers.deployContract("TrustEscrow");
  await escrow.waitForDeployment();
  const now = BigInt((await ethers.provider.getBlock("latest")).timestamp);
  return {
    escrow, client, freelancer, arbitrator, outsider,
    amount: ethers.parseEther("0.5"),
    deadline: now + 3600n,
    reviewPeriod: 300n,
    title: "Dizaino paslauga",
    workHash: ethers.keccak256(ethers.toUtf8Bytes("Pateiktas darbo rezultatas"))
  };
}

async function createJob(context, changes = {}) {
  const values = { ...context, ...changes };
  const id = await context.escrow.jobCount();
  const transaction = await context.escrow.connect(values.client).createJob(
    values.freelancer.address,
    values.arbitrator.address,
    values.title,
    values.deadline,
    values.reviewPeriod,
    { value: values.amount }
  );
  await transaction.wait();
  return { id, transaction };
}

async function submitJob(context) {
  const { id } = await createJob(context);
  await context.escrow.connect(context.freelancer).acceptJob(id);
  await context.escrow.connect(context.freelancer).submitWork(id, context.workHash);
  return id;
}

async function nextTimestamp(timestamp) {
  await network.provider.send("evm_setNextBlockTimestamp", [Number(timestamp)]);
}

async function snapshot(context, id) {
  const { escrow, client, freelancer, arbitrator, outsider } = context;
  return {
    job: Array.from(await escrow.getJob(id)),
    count: await escrow.jobCount(),
    locked: await escrow.totalLocked(),
    withdrawable: await escrow.totalWithdrawable(),
    contractBalance: await ethers.provider.getBalance(await escrow.getAddress()),
    balances: await Promise.all([client, freelancer, arbitrator, outsider].map(
      account => escrow.balances(account.address)
    ))
  };
}

module.exports = { State, setup, createJob, submitJob, nextTimestamp, snapshot };
