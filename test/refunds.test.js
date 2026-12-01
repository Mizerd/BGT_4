const { expect } = require("chai");
const { ethers } = require("hardhat");
const { State, setup, createJob, submitJob, nextTimestamp, snapshot } = require("./helpers/escrow");

describe("Vykdytojo grąžinimas", function () {
  let context;
  beforeEach(async function () { context = await setup(); });

  async function refundWithCredit(id) {
    const { escrow, client, freelancer, amount } = context;
    await expect(escrow.connect(freelancer).refundClient(id))
      .to.emit(escrow, "ClientRefunded").withArgs(id, freelancer.address, amount);
    expect((await escrow.getJob(id)).state).to.equal(State.Cancelled);
    expect(await escrow.balances(client.address)).to.equal(amount);
    expect(await escrow.balances(freelancer.address)).to.equal(0n);
    expect(await escrow.totalLocked()).to.equal(0n);
    expect(await escrow.totalWithdrawable()).to.equal(amount);
  }

  it("leidžia vykdytojui atsisakyti dar nepriimto darbo", async function () {
    const { id } = await createJob(context);
    await refundWithCredit(id);
  });

  it("grąžina priimto darbo įmoką nelaukiant darbo termino", async function () {
    const { escrow, client, freelancer, amount } = context;
    const { id } = await createJob(context);
    await escrow.connect(freelancer).acceptJob(id);
    await refundWithCredit(id);
    await expect(escrow.connect(client).withdraw())
      .to.changeEtherBalances([escrow, client], [-amount, amount]);
  });

  it("leidžia grąžinti įmoką po pateikimo ir ginčo metu", async function () {
    const submitted = await submitJob(context);
    await refundWithCredit(submitted);

    context = await setup();
    const disputed = await submitJob(context);
    await context.escrow.connect(context.client).openDispute(disputed);
    await refundWithCredit(disputed);
  });

  it("leidžia grąžinti įmoką ir pasibaigus terminams", async function () {
    const { escrow, client } = context;
    const id = await submitJob(context);
    await escrow.connect(client).openDispute(id);
    const { disputeDeadline } = await escrow.getJob(id);
    await nextTimestamp(disputeDeadline + 1n);
    await refundWithCredit(id);
  });

  it("grąžinimą gali inicijuoti tik to darbo vykdytojas", async function () {
    const { escrow, client, arbitrator, outsider } = context;
    const id = await submitJob(context);
    for (const account of [client, arbitrator, outsider]) {
      const before = await snapshot(context, id);
      await expect(escrow.connect(account).refundClient(id))
        .to.be.revertedWithCustomError(escrow, "Unauthorized");
      expect(await snapshot(context, id)).to.deep.equal(before);
    }
  });

  for (const finalState of ["Completed", "Cancelled", "Resolved"]) {
    it(`būsena ${finalState} nebeleidžia grąžinti įmokos`, async function () {
      const { escrow, client, freelancer, arbitrator, amount } = context;
      const id = await submitJob(context);
      if (finalState === "Completed") await escrow.connect(client).approveWork(id);
      if (finalState === "Cancelled") await escrow.connect(freelancer).refundClient(id);
      if (finalState === "Resolved") {
        await escrow.connect(client).openDispute(id);
        await escrow.connect(arbitrator).resolveDispute(id, amount);
      }
      const before = await snapshot(context, id);
      await expect(escrow.connect(freelancer).refundClient(id))
        .to.be.revertedWithCustomError(escrow, "InvalidState");
      expect(await snapshot(context, id)).to.deep.equal(before);
    });
  }

  it("po grąžinimo arbitras ir vykdytojas nebegali perskirstyti įmokos", async function () {
    const { escrow, client, freelancer, arbitrator, amount } = context;
    const id = await submitJob(context);
    await escrow.connect(client).openDispute(id);
    await escrow.connect(freelancer).refundClient(id);
    const before = await snapshot(context, id);
    await expect(escrow.connect(arbitrator).resolveDispute(id, amount))
      .to.be.revertedWithCustomError(escrow, "InvalidState");
    await expect(escrow.connect(freelancer).claimAfterDeadline(id))
      .to.be.revertedWithCustomError(escrow, "InvalidState");
    expect(await snapshot(context, id)).to.deep.equal(before);
  });

  it("nepaliečia kito to paties vykdytojo darbo", async function () {
    const { escrow, client, freelancer, amount } = context;
    const first = await createJob(context);
    const second = await createJob(context, { title: "Antra paslauga", amount: amount * 2n });
    await escrow.connect(freelancer).acceptJob(second.id);
    const untouched = await escrow.getJob(second.id);
    await escrow.connect(freelancer).refundClient(first.id);
    expect(await escrow.getJob(second.id)).to.deep.equal(untouched);
    expect(await escrow.totalLocked()).to.equal(amount * 2n);
    expect(await escrow.balances(client.address)).to.equal(amount);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(amount * 3n);
  });
});
