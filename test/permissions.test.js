const { expect } = require("chai");
const { ethers } = require("hardhat");
const { setup, createJob, submitJob, snapshot } = require("./helpers/escrow");

describe("Dalyvių teisės", function () {
  let context;
  beforeEach(async function () { context = await setup(); });

  async function rejectWithoutChanges(id, action, error = "Unauthorized") {
    const before = await snapshot(context, id);
    await expect(action()).to.be.revertedWithCustomError(context.escrow, error);
    expect(await snapshot(context, id)).to.deep.equal(before);
  }

  it("reikalauja skirtingų nenulinių dalyvių adresų", async function () {
    const { escrow, client, freelancer, arbitrator, amount, deadline, reviewPeriod, title } = context;
    for (const [worker, judge] of [
      [ethers.ZeroAddress, arbitrator.address],
      [freelancer.address, ethers.ZeroAddress],
      [client.address, arbitrator.address],
      [freelancer.address, client.address],
      [freelancer.address, freelancer.address]
    ]) {
      await expect(escrow.connect(client).createJob(
        worker, judge, title, deadline, reviewPeriod, { value: amount }
      )).to.be.revertedWithCustomError(escrow, "InvalidParticipants");
    }
    expect(await escrow.jobCount()).to.equal(0n);
    expect(await escrow.totalLocked()).to.equal(0n);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(0n);
  });

  it("pašalinis asmuo negali priimti darbo", async function () {
    const { escrow, outsider } = context;
    const { id } = await createJob(context);
    await rejectWithoutChanges(id, () => escrow.connect(outsider).acceptJob(id));
  });

  it("pašalinis asmuo negali pateikti darbo", async function () {
    const { escrow, freelancer, outsider, workHash } = context;
    const { id } = await createJob(context);
    await escrow.connect(freelancer).acceptJob(id);
    await rejectWithoutChanges(id, () => escrow.connect(outsider).submitWork(id, workHash));
  });

  it("pašalinis asmuo negali patvirtinti atlygio", async function () {
    const { escrow, outsider } = context;
    const id = await submitJob(context);
    await rejectWithoutChanges(id, () => escrow.connect(outsider).approveWork(id));
  });

  it("ginčą gali išspręsti tik paskirtas arbitras", async function () {
    const { escrow, client, freelancer, outsider, amount } = context;
    const id = await submitJob(context);
    await escrow.connect(client).openDispute(id);
    for (const account of [client, freelancer, outsider]) {
      await rejectWithoutChanges(id, () => escrow.connect(account).resolveDispute(id, amount));
    }
  });

  it("pašalinis asmuo negali atsiimti kito dalyvio atlygio", async function () {
    const { escrow, client, outsider } = context;
    const id = await submitJob(context);
    await escrow.connect(client).approveWork(id);
    await rejectWithoutChanges(id, () => escrow.connect(outsider).withdraw(), "NothingToWithdraw");
  });
});
