const { expect } = require("chai");
const { State, setup, createJob, submitJob, nextTimestamp, snapshot } = require("./helpers/escrow");

describe("Terminų ribos", function () {
  let context;
  beforeEach(async function () { context = await setup(); });

  it("leidžia priimti darbą paskutinę termino sekundę", async function () {
    const { escrow, freelancer, deadline } = context;
    const { id } = await createJob(context);
    await nextTimestamp(deadline);
    await escrow.connect(freelancer).acceptJob(id);
    expect((await escrow.getJob(id)).state).to.equal(State.InProgress);
  });

  it("neleidžia priimti darbo po termino", async function () {
    const { escrow, freelancer, deadline } = context;
    const { id } = await createJob(context);
    const before = await snapshot(context, id);
    await nextTimestamp(deadline + 1n);
    await expect(escrow.connect(freelancer).acceptJob(id))
      .to.be.revertedWithCustomError(escrow, "DeadlinePassed");
    expect(await snapshot(context, id)).to.deep.equal(before);
  });

  it("leidžia pateikti darbą paskutinę termino sekundę", async function () {
    const { escrow, freelancer, deadline, reviewPeriod, workHash } = context;
    const { id } = await createJob(context);
    await escrow.connect(freelancer).acceptJob(id);
    await nextTimestamp(deadline);
    await escrow.connect(freelancer).submitWork(id, workHash);
    const job = await escrow.getJob(id);
    expect(job.state).to.equal(State.Submitted);
    expect(job.workHash).to.equal(workHash);
    expect(job.reviewDeadline).to.equal(deadline + reviewPeriod);
  });

  it("atmeta pavėluotą darbą nepakeisdamas įmokos", async function () {
    const { escrow, freelancer, deadline, workHash } = context;
    const { id } = await createJob(context);
    await escrow.connect(freelancer).acceptJob(id);
    const before = await snapshot(context, id);
    await nextTimestamp(deadline + 1n);
    await expect(escrow.connect(freelancer).submitWork(id, workHash))
      .to.be.revertedWithCustomError(escrow, "DeadlinePassed");
    expect(await snapshot(context, id)).to.deep.equal(before);
  });

  it("leidžia vykdytojui gauti atlygį tik pasibaigus peržiūrai", async function () {
    const { escrow, freelancer, amount } = context;
    const id = await submitJob(context);
    const { reviewDeadline } = await escrow.getJob(id);
    const before = await snapshot(context, id);
    await nextTimestamp(reviewDeadline);
    await expect(escrow.connect(freelancer).claimAfterDeadline(id))
      .to.be.revertedWithCustomError(escrow, "DeadlineNotReached");
    expect(await snapshot(context, id)).to.deep.equal(before);

    await nextTimestamp(reviewDeadline + 1n);
    await expect(escrow.connect(freelancer).claimAfterDeadline(id))
      .to.emit(escrow, "JobCompleted").withArgs(id, freelancer.address, amount);
    expect((await escrow.getJob(id)).state).to.equal(State.Completed);
    expect(await escrow.balances(freelancer.address)).to.equal(amount);
    expect(await escrow.totalLocked()).to.equal(0n);
    expect(await escrow.totalWithdrawable()).to.equal(amount);
  });

  it("leidžia pradėti ginčą paskutinę peržiūros sekundę", async function () {
    const { escrow, client } = context;
    const id = await submitJob(context);
    const { reviewDeadline } = await escrow.getJob(id);
    await nextTimestamp(reviewDeadline);
    await escrow.connect(client).openDispute(id);
    expect((await escrow.getJob(id)).state).to.equal(State.Disputed);
  });

  it("neleidžia pradėti ginčo pasibaigus peržiūrai", async function () {
    const { escrow, client } = context;
    const id = await submitJob(context);
    const { reviewDeadline } = await escrow.getJob(id);
    const before = await snapshot(context, id);
    await nextTimestamp(reviewDeadline + 1n);
    await expect(escrow.connect(client).openDispute(id))
      .to.be.revertedWithCustomError(escrow, "DeadlinePassed");
    expect(await snapshot(context, id)).to.deep.equal(before);
  });
});
