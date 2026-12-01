const { expect } = require("chai");
const { ethers } = require("hardhat");
const { State, setup, createJob, submitJob, nextTimestamp, snapshot } = require("./helpers/escrow");

describe("Veiksmų tvarka", function () {
  let context;
  beforeEach(async function () { context = await setup(); });

  async function rejectWithoutChanges(id, action) {
    const before = await snapshot(context, id);
    await expect(action()).to.be.revertedWithCustomError(context.escrow, "InvalidState");
    expect(await snapshot(context, id)).to.deep.equal(before);
  }

  it("neleidžia priimti darbo antrą kartą", async function () {
    const { escrow, freelancer } = context;
    const { id } = await createJob(context);
    await escrow.connect(freelancer).acceptJob(id);
    await rejectWithoutChanges(id, () => escrow.connect(freelancer).acceptJob(id));
  });

  it("neleidžia pateikti darbo prieš priėmimą", async function () {
    const { escrow, freelancer, workHash } = context;
    const { id } = await createJob(context);
    await rejectWithoutChanges(id, () => escrow.connect(freelancer).submitWork(id, workHash));
  });

  it("neleidžia pakeisti jau pateikto darbo maišos", async function () {
    const { escrow, freelancer } = context;
    const id = await submitJob(context);
    const replacement = ethers.keccak256(ethers.toUtf8Bytes("Kitas rezultatas"));
    await rejectWithoutChanges(id, () => escrow.connect(freelancer).submitWork(id, replacement));
  });

  it("neleidžia patvirtinti dar nepateikto rezultato", async function () {
    const { escrow, client, freelancer } = context;
    const { id } = await createJob(context);
    await rejectWithoutChanges(id, () => escrow.connect(client).approveWork(id));
    await escrow.connect(freelancer).acceptJob(id);
    await rejectWithoutChanges(id, () => escrow.connect(client).approveWork(id));
  });

  it("neleidžia pradėti ginčo prieš pateikiant rezultatą", async function () {
    const { escrow, client, freelancer } = context;
    const { id } = await createJob(context);
    await rejectWithoutChanges(id, () => escrow.connect(client).openDispute(id));
    await escrow.connect(freelancer).acceptJob(id);
    await rejectWithoutChanges(id, () => escrow.connect(freelancer).openDispute(id));
  });

  it("neleidžia arbitrui skirstyti neginčijamo darbo lėšų", async function () {
    const { escrow, arbitrator, amount } = context;
    const id = await submitJob(context);
    await rejectWithoutChanges(id, () => escrow.connect(arbitrator).resolveDispute(id, amount));
  });

  it("neleidžia pareikalauti atlygio nepateikus rezultato", async function () {
    const { escrow, freelancer } = context;
    const { id } = await createJob(context);
    await escrow.connect(freelancer).acceptJob(id);
    await rejectWithoutChanges(id, () => escrow.connect(freelancer).claimAfterDeadline(id));
  });

  it("nepriimto darbo grąžinimui reikia atšaukimo", async function () {
    const { escrow, client, deadline } = context;
    const { id } = await createJob(context);
    await nextTimestamp(deadline + 1n);
    await rejectWithoutChanges(id, () => escrow.connect(client).refundExpiredJob(id));
    await escrow.connect(client).cancelJob(id);
    expect((await escrow.getJob(id)).state).to.equal(State.Cancelled);
  });

  it("neleidžia grąžinti įmokos kaip pavėluotos po savalaikio pateikimo", async function () {
    const { escrow, client, deadline } = context;
    const id = await submitJob(context);
    await nextTimestamp(deadline + 1n);
    await rejectWithoutChanges(id, () => escrow.connect(client).refundExpiredJob(id));
  });

  for (const finalState of ["Completed", "Cancelled", "Resolved"]) {
    it(`būsena ${finalState} nebeleidžia keisti darbo ar perskirstyti įmokos`, async function () {
      const { escrow, client, freelancer, arbitrator, amount, workHash } = context;
      const { id } = await createJob(context);
      if (finalState === "Cancelled") {
        await escrow.connect(client).cancelJob(id);
      } else {
        await escrow.connect(freelancer).acceptJob(id);
        await escrow.connect(freelancer).submitWork(id, workHash);
        if (finalState === "Completed") {
          await escrow.connect(client).approveWork(id);
        } else {
          await escrow.connect(client).openDispute(id);
          await escrow.connect(arbitrator).resolveDispute(id, amount / 2n);
        }
      }
      expect((await escrow.getJob(id)).state).to.equal(State[finalState]);
      const actions = [
        () => escrow.connect(freelancer).acceptJob(id),
        () => escrow.connect(freelancer).submitWork(id, workHash),
        () => escrow.connect(client).approveWork(id),
        () => escrow.connect(client).cancelJob(id),
        () => escrow.connect(client).refundExpiredJob(id),
        () => escrow.connect(freelancer).claimAfterDeadline(id),
        () => escrow.connect(client).openDispute(id),
        () => escrow.connect(arbitrator).resolveDispute(id, 0n)
      ];
      for (const action of actions) await rejectWithoutChanges(id, action);
    });
  }
});
