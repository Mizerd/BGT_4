const { expect } = require("chai");
const { ethers } = require("hardhat");
const { State, setup, submitJob, snapshot } = require("./helpers/escrow");

describe("Ginčų sprendimas", function () {
  let context;
  beforeEach(async function () { context = await setup(); });

  it("leidžia vykdytojui pradėti ginčą ir išsaugo įmoką", async function () {
    const { escrow, freelancer, amount } = context;
    const id = await submitJob(context);
    const transaction = await escrow.connect(freelancer).openDispute(id);
    const receipt = await transaction.wait();
    const block = await ethers.provider.getBlock(receipt.blockNumber);
    const disputeDeadline = BigInt(block.timestamp) + 7n * 24n * 3600n;
    await expect(transaction).to.emit(escrow, "DisputeOpened")
      .withArgs(id, freelancer.address, disputeDeadline);
    expect((await escrow.getJob(id)).state).to.equal(State.Disputed);
    expect((await escrow.getJob(id)).disputeDeadline).to.equal(disputeDeadline);
    expect(await escrow.totalLocked()).to.equal(amount);
    expect(await escrow.totalWithdrawable()).to.equal(0n);
  });

  it("padalija įmoką pagal arbitro sprendimą", async function () {
    const { escrow, client, freelancer, arbitrator, amount } = context;
    const id = await submitJob(context);
    await escrow.connect(client).openDispute(id);
    const freelancerAmount = ethers.parseEther("0.3");
    const clientAmount = amount - freelancerAmount;
    await expect(escrow.connect(arbitrator).resolveDispute(id, freelancerAmount))
      .to.emit(escrow, "DisputeResolved").withArgs(id, freelancerAmount, clientAmount);
    expect((await escrow.getJob(id)).state).to.equal(State.Resolved);
    expect(await escrow.balances(freelancer.address)).to.equal(freelancerAmount);
    expect(await escrow.balances(client.address)).to.equal(clientAmount);
    expect(await escrow.balances(arbitrator.address)).to.equal(0n);
    expect(await escrow.totalLocked()).to.equal(0n);
    expect(await escrow.totalWithdrawable()).to.equal(amount);

    await expect(escrow.connect(freelancer).withdraw())
      .to.changeEtherBalances([escrow, freelancer], [-freelancerAmount, freelancerAmount]);
    await expect(escrow.connect(client).withdraw())
      .to.changeEtherBalances([escrow, client], [-clientAmount, clientAmount]);
    expect(await escrow.totalWithdrawable()).to.equal(0n);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(0n);
  });

  it("neleidžia paskirstyti daugiau nei saugoma įmoka", async function () {
    const { escrow, client, arbitrator, amount } = context;
    const id = await submitJob(context);
    await escrow.connect(client).openDispute(id);
    const before = await snapshot(context, id);
    await expect(escrow.connect(arbitrator).resolveDispute(id, amount + 1n))
      .to.be.revertedWithCustomError(escrow, "InvalidAllocation");
    expect(await snapshot(context, id)).to.deep.equal(before);
  });

  it("užbaigto ginčo lėšos nepaskirstomos pakartotinai", async function () {
    const { escrow, client, arbitrator, amount } = context;
    const id = await submitJob(context);
    await escrow.connect(client).openDispute(id);
    await escrow.connect(arbitrator).resolveDispute(id, amount);
    const before = await snapshot(context, id);
    await expect(escrow.connect(arbitrator).resolveDispute(id, 0n))
      .to.be.revertedWithCustomError(escrow, "InvalidState");
    await expect(escrow.connect(client).approveWork(id))
      .to.be.revertedWithCustomError(escrow, "InvalidState");
    expect(await snapshot(context, id)).to.deep.equal(before);
  });
});
