const { expect } = require("chai");
const { State, setup, createJob, nextTimestamp, snapshot } = require("./helpers/escrow");

describe("Atšaukimas ir grąžinimas", function () {
  let context;
  beforeEach(async function () { context = await setup(); });

  it("grąžina nepriimto užsakymo įmoką užsakovui", async function () {
    const { escrow, client, amount } = context;
    const { id } = await createJob(context);
    await expect(escrow.connect(client).cancelJob(id))
      .to.emit(escrow, "JobCancelled").withArgs(id, client.address, amount);
    expect((await escrow.getJob(id)).state).to.equal(State.Cancelled);
    expect(await escrow.totalLocked()).to.equal(0n);
    expect(await escrow.totalWithdrawable()).to.equal(amount);
    expect(await escrow.balances(client.address)).to.equal(amount);
    await expect(escrow.connect(client).withdraw())
      .to.changeEtherBalances([escrow, client], [-amount, amount]);
  });

  it("neleidžia atšaukti jau priimto užsakymo", async function () {
    const { escrow, client, freelancer } = context;
    const { id } = await createJob(context);
    await escrow.connect(freelancer).acceptJob(id);
    const before = await snapshot(context, id);
    await expect(escrow.connect(client).cancelJob(id))
      .to.be.revertedWithCustomError(escrow, "InvalidState");
    expect(await snapshot(context, id)).to.deep.equal(before);
  });

  it("grąžina lėšas praleidus darbo pateikimo terminą", async function () {
    const { escrow, client, freelancer, amount, deadline } = context;
    const { id } = await createJob(context);
    await escrow.connect(freelancer).acceptJob(id);
    await nextTimestamp(deadline + 1n);
    await expect(escrow.connect(client).refundExpiredJob(id))
      .to.emit(escrow, "JobCancelled").withArgs(id, client.address, amount);
    expect((await escrow.getJob(id)).state).to.equal(State.Cancelled);
    expect(await escrow.totalLocked()).to.equal(0n);
    expect(await escrow.totalWithdrawable()).to.equal(amount);
    expect(await escrow.balances(client.address)).to.equal(amount);
    expect(await escrow.balances(freelancer.address)).to.equal(0n);
  });

  it("negrąžina lėšų kol darbo terminas dar galioja", async function () {
    const { escrow, client, freelancer, deadline } = context;
    const { id } = await createJob(context);
    await escrow.connect(freelancer).acceptJob(id);
    const before = await snapshot(context, id);
    await nextTimestamp(deadline);
    await expect(escrow.connect(client).refundExpiredJob(id))
      .to.be.revertedWithCustomError(escrow, "DeadlineNotReached");
    expect(await snapshot(context, id)).to.deep.equal(before);
  });
});
