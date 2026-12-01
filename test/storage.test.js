const { expect } = require("chai");
const { ethers, network } = require("hardhat");
const { State, setup, createJob, submitJob, nextTimestamp, snapshot } = require("./helpers/escrow");

describe("Saugomų laukų ribos", function () {
  let context;
  const maxAmount = (1n << 96n) - 1n;

  beforeEach(async function () {
    context = await setup();
    await network.provider.send("hardhat_setBalance", [
      context.client.address, ethers.toQuantity(1n << 100n)
    ]);
  });

  it("atmeta įmoką, viršijančią 96 bitų ribą", async function () {
    const { escrow } = context;
    const { id } = await createJob(context);
    const before = await snapshot(context, id);
    await expect(createJob(context, { amount: maxAmount + 1n }))
      .to.be.revertedWithCustomError(escrow, "InvalidAmount");
    expect(await snapshot(context, id)).to.deep.equal(before);
  });

  it("išsaugo ir išmoka didžiausią leistiną įmoką", async function () {
    const { escrow, client, freelancer, arbitrator } = context;
    context.amount = maxAmount;
    const id = await submitJob(context);
    await escrow.connect(client).openDispute(id);
    await escrow.connect(arbitrator).resolveDispute(id, maxAmount - 1n);
    expect((await escrow.getJob(id)).amount).to.equal(maxAmount);
    expect(await escrow.balances(freelancer.address)).to.equal(maxAmount - 1n);
    expect(await escrow.balances(client.address)).to.equal(1n);
    await expect(escrow.connect(freelancer).withdraw())
      .to.changeEtherBalances([escrow, freelancer], [-(maxAmount - 1n), maxAmount - 1n]);
  });

  it("išsaugo visus terminus ir būsenas tiksliomis reikšmėmis", async function () {
    const { escrow, client, freelancer, arbitrator, workHash } = context;
    const now = BigInt((await ethers.provider.getBlock("latest")).timestamp);
    const deadline = now + 365n * 24n * 3600n;
    const reviewPeriod = 30n * 24n * 3600n;
    const { id } = await createJob(context, { deadline, reviewPeriod });
    await escrow.connect(freelancer).acceptJob(id);
    await nextTimestamp(deadline);
    await escrow.connect(freelancer).submitWork(id, workHash);
    await escrow.connect(client).openDispute(id);

    const job = await escrow.getJob(id);
    expect(job.client).to.equal(client.address);
    expect(job.freelancer).to.equal(freelancer.address);
    expect(job.arbitrator).to.equal(arbitrator.address);
    expect(job.amount).to.equal(context.amount);
    expect(job.deliveryDeadline).to.equal(deadline);
    expect(job.reviewPeriod).to.equal(reviewPeriod);
    expect(job.reviewDeadline).to.equal(deadline + reviewPeriod);
    expect(job.disputeDeadline).to.equal(deadline + 1n + 7n * 24n * 3600n);
    expect(job.workHash).to.equal(workHash);
    expect(job.state).to.equal(State.Disputed);
  });
});
