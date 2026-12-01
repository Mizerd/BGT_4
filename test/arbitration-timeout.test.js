const { expect } = require("chai");
const { State, setup, createJob, submitJob, nextTimestamp, snapshot } = require("./helpers/escrow");

describe("Arbitro neveikimas", function () {
  let context;
  beforeEach(async function () { context = await setup(); });

  async function disputedJob(amount = context.amount) {
    context.amount = amount;
    const id = await submitJob(context);
    await context.escrow.connect(context.client).openDispute(id);
    const job = await context.escrow.getJob(id);
    return { id, deadline: job.disputeDeadline };
  }

  it("leidžia arbitrui priimti sprendimą paskutinę termino sekundę", async function () {
    const { id, deadline } = await disputedJob(101n);
    await nextTimestamp(deadline);
    await expect(context.escrow.connect(context.arbitrator).resolveDispute(id, 80n))
      .to.emit(context.escrow, "DisputeResolved").withArgs(id, 80n, 21n);
    expect((await context.escrow.getJob(id)).state).to.equal(State.Resolved);
    expect(await context.escrow.balances(context.freelancer.address)).to.equal(80n);
    expect(await context.escrow.balances(context.client.address)).to.equal(21n);
  });

  it("neleidžia taikyti neveikimo taisyklės paskutinę termino sekundę", async function () {
    const { id, deadline } = await disputedJob();
    const before = await snapshot(context, id);
    await nextTimestamp(deadline);
    await expect(context.escrow.connect(context.client).expireDispute(id))
      .to.be.revertedWithCustomError(context.escrow, "DeadlineNotReached");
    expect(await snapshot(context, id)).to.deep.equal(before);
  });

  it("atmeta pavėluotą arbitro sprendimą nepakeisdamas apskaitos", async function () {
    const { id, deadline } = await disputedJob();
    const before = await snapshot(context, id);
    await nextTimestamp(deadline + 1n);
    await expect(context.escrow.connect(context.arbitrator).resolveDispute(id, context.amount))
      .to.be.revertedWithCustomError(context.escrow, "DeadlinePassed");
    expect(await snapshot(context, id)).to.deep.equal(before);
    await context.escrow.connect(context.client).expireDispute(id);
    expect((await context.escrow.getJob(id)).state).to.equal(State.Resolved);
  });

  for (const role of ["client", "freelancer"]) {
    it(`leidžia darbo šaliai ${role} užbaigti ginčą iškart po termino`, async function () {
      const { id, deadline } = await disputedJob(101n);
      await nextTimestamp(deadline + 1n);
      await expect(context.escrow.connect(context[role]).expireDispute(id))
        .to.emit(context.escrow, "DisputeExpired")
        .withArgs(id, context[role].address, 50n, 51n);
      expect((await context.escrow.getJob(id)).state).to.equal(State.Resolved);
      expect(await context.escrow.totalLocked()).to.equal(0n);
      expect(await context.escrow.totalWithdrawable()).to.equal(101n);
    });
  }

  for (const amount of [1n, 100n, 101n]) {
    it(`išsaugo visą ${amount} wei įmoką ją dalydamas ir išmokėdamas`, async function () {
      const { id, deadline } = await disputedJob(amount);
      await nextTimestamp(deadline + 1n);
      await context.escrow.connect(context.client).expireDispute(id);
      const freelancerAmount = amount / 2n;
      const clientAmount = amount - freelancerAmount;
      expect(await context.escrow.balances(context.freelancer.address)).to.equal(freelancerAmount);
      expect(await context.escrow.balances(context.client.address)).to.equal(clientAmount);
      if (freelancerAmount > 0n) {
        await expect(context.escrow.connect(context.freelancer).withdraw())
          .to.changeEtherBalance(context.freelancer, freelancerAmount);
      }
      await expect(context.escrow.connect(context.client).withdraw())
        .to.changeEtherBalance(context.client, clientAmount);
      expect(await context.escrow.totalWithdrawable()).to.equal(0n);
      expect(await context.escrow.totalLocked()).to.equal(0n);
    });
  }

  it("neleidžia pašaliniam asmeniui ar arbitrui iškviesti neveikimo taisyklės", async function () {
    const { id, deadline } = await disputedJob();
    const before = await snapshot(context, id);
    await nextTimestamp(deadline + 1n);
    for (const account of [context.outsider, context.arbitrator]) {
      await expect(context.escrow.connect(account).expireDispute(id))
        .to.be.revertedWithCustomError(context.escrow, "Unauthorized");
      expect(await snapshot(context, id)).to.deep.equal(before);
    }
  });

  it("neleidžia pakartotinai tęsti ar išmokėti užbaigto ginčo", async function () {
    const { id, deadline } = await disputedJob();
    await nextTimestamp(deadline + 1n);
    await context.escrow.connect(context.client).expireDispute(id);
    const before = await snapshot(context, id);
    const attempts = [
      () => context.escrow.connect(context.client).expireDispute(id),
      () => context.escrow.connect(context.arbitrator).resolveDispute(id, 0n),
      () => context.escrow.connect(context.client).approveWork(id),
      () => context.escrow.connect(context.client).cancelJob(id),
      () => context.escrow.connect(context.client).refundExpiredJob(id),
      () => context.escrow.connect(context.freelancer).acceptJob(id),
      () => context.escrow.connect(context.freelancer).submitWork(id, context.workHash),
      () => context.escrow.connect(context.freelancer).claimAfterDeadline(id),
      () => context.escrow.connect(context.client).openDispute(id)
    ];
    for (const attempt of attempts) {
      await expect(attempt()).to.be.revertedWithCustomError(context.escrow, "InvalidState");
      expect(await snapshot(context, id)).to.deep.equal(before);
    }
  });

  it("nepakeičia kito darbo duomenų ar rezervuotų lėšų", async function () {
    const { id, deadline } = await disputedJob(101n);
    const second = await createJob(context, { amount: 300n });
    const secondBefore = Array.from(await context.escrow.getJob(second.id));
    await nextTimestamp(deadline + 1n);
    await context.escrow.connect(context.client).expireDispute(id);
    expect(Array.from(await context.escrow.getJob(second.id))).to.deep.equal(secondBefore);
    expect(await context.escrow.totalLocked()).to.equal(300n);
    expect(await context.escrow.totalWithdrawable()).to.equal(101n);
  });

  it("atmeta neegzistuojantį ginčą", async function () {
    await expect(context.escrow.expireDispute(0n))
      .to.be.revertedWithCustomError(context.escrow, "JobNotFound");
  });

  for (const state of ["Funded", "Completed", "Cancelled"]) {
    it(`nepritaiko neveikimo taisyklės būsenai ${state}`, async function () {
      const id = state === "Completed" ? await submitJob(context) : (await createJob(context)).id;
      if (state === "Completed") await context.escrow.connect(context.client).approveWork(id);
      if (state === "Cancelled") await context.escrow.connect(context.client).cancelJob(id);
      const before = await snapshot(context, id);
      await expect(context.escrow.connect(context.client).expireDispute(id))
        .to.be.revertedWithCustomError(context.escrow, "InvalidState");
      expect(await snapshot(context, id)).to.deep.equal(before);
    });
  }
});
