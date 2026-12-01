const { expect } = require("chai");
const { ethers } = require("hardhat");
const { setup, createJob, nextTimestamp, snapshot } = require("./helpers/escrow");

describe("Įvesties ribos", function () {
  let context;
  beforeEach(async function () { context = await setup(); });

  async function rejectCreation(changes, error) {
    const { id } = await createJob(context);
    const before = await snapshot(context, id);
    await expect(createJob(context, changes)).to.be.revertedWithCustomError(context.escrow, error);
    expect(await snapshot(context, id)).to.deep.equal(before);
  }

  it("atmeta nulinę įmoką nepakeisdamas esamų darbų", async function () {
    await rejectCreation({ amount: 0n }, "InvalidAmount");
  });

  it("priima vieno wei įmoką be apvalinimo", async function () {
    const { id } = await createJob(context, { amount: 1n });
    expect((await context.escrow.getJob(id)).amount).to.equal(1n);
    expect(await context.escrow.totalLocked()).to.equal(1n);
  });

  it("atmeta tuščią pavadinimą", async function () {
    await rejectCreation({ title: "" }, "InvalidTitle");
  });

  it("priima tiksliai 120 UTF-8 baitų pavadinimą", async function () {
    const title = "ž".repeat(60);
    expect(ethers.toUtf8Bytes(title).length).to.equal(120);
    const { id } = await createJob(context, { title });
    expect((await context.escrow.getJob(id)).title).to.equal(title);
  });

  it("atmeta per ilgą UTF-8 tekstą net kai simbolių mažiau nei 120", async function () {
    await rejectCreation({ title: "ž".repeat(61) }, "InvalidTitle");
  });

  it("atmeta 121 vieno baito simbolį", async function () {
    await rejectCreation({ title: "a".repeat(121) }, "InvalidTitle");
  });

  it("nepriima termino, lygaus sukūrimo bloko laikui", async function () {
    const timestamp = BigInt((await ethers.provider.getBlock("latest")).timestamp) + 10n;
    await nextTimestamp(timestamp);
    await expect(createJob(context, { deadline: timestamp }))
      .to.be.revertedWithCustomError(context.escrow, "InvalidDeadline");
    expect(await context.escrow.jobCount()).to.equal(0n);
    expect(await context.escrow.totalLocked()).to.equal(0n);
  });

  it("nepriima jau praėjusio termino", async function () {
    await rejectCreation({ deadline: 1n }, "InvalidDeadline");
  });

  it("priima tiksliai 365 dienų terminą", async function () {
    const timestamp = BigInt((await ethers.provider.getBlock("latest")).timestamp) + 10n;
    const deadline = timestamp + 365n * 24n * 3600n;
    await nextTimestamp(timestamp);
    const { id } = await createJob(context, { deadline });
    expect((await context.escrow.getJob(id)).deliveryDeadline).to.equal(deadline);
  });

  it("atmeta ilgesnį nei 365 dienų terminą", async function () {
    const timestamp = BigInt((await ethers.provider.getBlock("latest")).timestamp) + 10n;
    await nextTimestamp(timestamp);
    await expect(createJob(context, { deadline: timestamp + 365n * 24n * 3600n + 1n }))
      .to.be.revertedWithCustomError(context.escrow, "InvalidDeadline");
    expect(await context.escrow.jobCount()).to.equal(0n);
    expect(await context.escrow.totalLocked()).to.equal(0n);
  });

  it("atmeta nulinį ir ilgesnį nei 30 dienų peržiūros laiką", async function () {
    const { id } = await createJob(context);
    const before = await snapshot(context, id);
    for (const reviewPeriod of [0n, 30n * 24n * 3600n + 1n]) {
      await expect(createJob(context, { reviewPeriod }))
        .to.be.revertedWithCustomError(context.escrow, "InvalidReviewPeriod");
      expect(await snapshot(context, id)).to.deep.equal(before);
    }
  });

  it("priima abi peržiūros laikotarpio ribas", async function () {
    for (const reviewPeriod of [1n, 30n * 24n * 3600n]) {
      const { id } = await createJob(context, { reviewPeriod });
      expect((await context.escrow.getJob(id)).reviewPeriod).to.equal(reviewPeriod);
    }
  });

  it("nepriima nulinės darbo maišos", async function () {
    const { escrow, freelancer } = context;
    const { id } = await createJob(context);
    await escrow.connect(freelancer).acceptJob(id);
    const before = await snapshot(context, id);
    await expect(escrow.connect(freelancer).submitWork(id, ethers.ZeroHash))
      .to.be.revertedWithCustomError(escrow, "InvalidWorkHash");
    expect(await snapshot(context, id)).to.deep.equal(before);
  });

  it("neegzistuojantys darbai nesukuria numatytųjų teisių ar likučių", async function () {
    const { escrow, client, freelancer, arbitrator, workHash } = context;
    const { id } = await createJob(context);
    const before = await snapshot(context, id);
    for (const missing of [1n, ethers.MaxUint256]) {
      const actions = [
        () => escrow.getJob(missing),
        () => escrow.connect(freelancer).acceptJob(missing),
        () => escrow.connect(freelancer).submitWork(missing, workHash),
        () => escrow.connect(client).approveWork(missing),
        () => escrow.connect(client).cancelJob(missing),
        () => escrow.connect(client).refundExpiredJob(missing),
        () => escrow.connect(freelancer).claimAfterDeadline(missing),
        () => escrow.connect(client).openDispute(missing),
        () => escrow.connect(arbitrator).resolveDispute(missing, 0n)
      ];
      for (const action of actions) {
        await expect(action()).to.be.revertedWithCustomError(escrow, "JobNotFound");
        expect(await snapshot(context, id)).to.deep.equal(before);
      }
    }
  });
});
