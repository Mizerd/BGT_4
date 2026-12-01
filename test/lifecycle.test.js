const { expect } = require("chai");
const { ethers } = require("hardhat");
const { State, setup, createJob, submitJob, snapshot } = require("./helpers/escrow");

describe("Paslaugos eiga", function () {
  let context;
  beforeEach(async function () { context = await setup(); });

  it("išsaugo dalyvius, terminus ir visą įmoką", async function () {
    const { escrow, client, freelancer, arbitrator, amount, deadline, reviewPeriod, title } = context;
    const { id, transaction } = await createJob(context);
    const job = await escrow.getJob(id);

    expect(id).to.equal(0n);
    expect(await escrow.jobCount()).to.equal(1n);
    expect(job.client).to.equal(client.address);
    expect(job.freelancer).to.equal(freelancer.address);
    expect(job.arbitrator).to.equal(arbitrator.address);
    expect(job.title).to.equal(title);
    expect(job.amount).to.equal(amount);
    expect(job.deliveryDeadline).to.equal(deadline);
    expect(job.reviewPeriod).to.equal(reviewPeriod);
    expect(job.reviewDeadline).to.equal(0n);
    expect(job.workHash).to.equal(ethers.ZeroHash);
    expect(job.state).to.equal(State.Funded);
    expect(await escrow.totalLocked()).to.equal(amount);
    expect(await escrow.totalWithdrawable()).to.equal(0n);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(amount);
    await expect(transaction).to.emit(escrow, "JobCreated").withArgs(
      id, client.address, freelancer.address, arbitrator.address,
      amount, deadline, reviewPeriod, title
    );
  });

  it("patvirtina darbą ir perveda tik atsiimant lėšas", async function () {
    const { escrow, client, freelancer, amount, workHash, reviewPeriod } = context;
    const { id } = await createJob(context);
    await expect(escrow.connect(freelancer).acceptJob(id))
      .to.emit(escrow, "JobAccepted").withArgs(id, freelancer.address);
    expect((await escrow.getJob(id)).state).to.equal(State.InProgress);

    const submission = await escrow.connect(freelancer).submitWork(id, workHash);
    const receipt = await submission.wait();
    const block = await ethers.provider.getBlock(receipt.blockNumber);
    const reviewDeadline = BigInt(block.timestamp) + reviewPeriod;
    await expect(submission).to.emit(escrow, "WorkSubmitted")
      .withArgs(id, freelancer.address, workHash, reviewDeadline);
    expect((await escrow.getJob(id)).state).to.equal(State.Submitted);

    await expect(escrow.connect(client).approveWork(id))
      .to.emit(escrow, "JobCompleted").withArgs(id, freelancer.address, amount);
    expect((await escrow.getJob(id)).state).to.equal(State.Completed);
    expect(await escrow.totalLocked()).to.equal(0n);
    expect(await escrow.totalWithdrawable()).to.equal(amount);
    expect(await escrow.balances(freelancer.address)).to.equal(amount);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(amount);

    await expect(escrow.connect(freelancer).withdraw())
      .to.changeEtherBalances([escrow, freelancer], [-amount, amount]);
    expect(await escrow.balances(freelancer.address)).to.equal(0n);
    expect(await escrow.totalWithdrawable()).to.equal(0n);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(0n);
  });

  it("neišmoka to paties atlygio du kartus", async function () {
    const { escrow, client, freelancer, amount } = context;
    const id = await submitJob(context);
    await escrow.connect(client).approveWork(id);
    await expect(escrow.connect(freelancer).withdraw())
      .to.emit(escrow, "Withdrawal").withArgs(freelancer.address, amount);
    const before = await snapshot(context, id);
    await expect(escrow.connect(freelancer).withdraw())
      .to.be.revertedWithCustomError(escrow, "NothingToWithdraw");
    expect(await snapshot(context, id)).to.deep.equal(before);
  });

  it("atskirai saugo kelių užsakymų lėšas", async function () {
    const { escrow, client, amount } = context;
    const first = await createJob(context);
    const second = await createJob(context, { title: "Antra paslauga", amount: amount * 2n });
    const untouched = await escrow.getJob(second.id);
    await escrow.connect(client).cancelJob(first.id);

    expect(first.id).to.equal(0n);
    expect(second.id).to.equal(1n);
    expect(await escrow.getJob(second.id)).to.deep.equal(untouched);
    expect(await escrow.totalLocked()).to.equal(amount * 2n);
    expect(await escrow.totalWithdrawable()).to.equal(amount);
    expect(await escrow.balances(client.address)).to.equal(amount);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(amount * 3n);
  });
});
