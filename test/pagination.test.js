const { expect } = require("chai");
const { ethers } = require("hardhat");
const { State, setup, createJob, snapshot } = require("./helpers/escrow");

describe("Darbų skaitymas puslapiais", function () {
  let context;
  beforeEach(async function () { context = await setup(); });

  it("grąžina tuščią puslapį kai darbų dar nėra", async function () {
    expect(await context.escrow.getJobs(0n, 1n)).to.have.length(0);
    expect(await context.escrow.getJobs(0n, 50n)).to.have.length(0);
  });

  it("atmeta netinkamą puslapio dydį net tuščiame sąraše", async function () {
    for (const limit of [0n, 51n, ethers.MaxUint256]) {
      await expect(context.escrow.getJobs(0n, limit))
        .to.be.revertedWithCustomError(context.escrow, "InvalidPageSize");
    }
  });

  it("grąžina tuščią rezultatą nuo sąrašo pabaigos arba didžiausio offset", async function () {
    await createJob(context);
    await createJob(context);
    for (const offset of [2n, 3n, ethers.MaxUint256]) {
      expect(await context.escrow.getJobs(offset, 50n)).to.have.length(0);
    }
  });

  it("leidžia skaityti po vieną darbą išsaugant visus jo laukus", async function () {
    await createJob(context, { title: "Pirmas darbas", amount: 10n });
    await createJob(context, { title: "Antras darbas", amount: 20n });
    for (const id of [0n, 1n]) {
      const page = await context.escrow.getJobs(id, 1n);
      expect(page).to.have.length(1);
      expect(Array.from(page[0])).to.deep.equal(Array.from(await context.escrow.getJob(id)));
    }
  });

  it("grąžina 50 įrašų ir trumpesnį paskutinį puslapį be praleidimų", async function () {
    for (let id = 0; id < 52; id++) {
      await createJob(context, { title: `Darbas ${id}`, amount: BigInt(id + 1) });
    }
    const first = await context.escrow.getJobs(0n, 50n);
    const last = await context.escrow.getJobs(50n, 50n);
    expect(first).to.have.length(50);
    expect(last).to.have.length(2);
    for (const [index, job] of [...first, ...last].entries()) {
      expect(job.title).to.equal(`Darbas ${index}`);
      expect(job.amount).to.equal(BigInt(index + 1));
    }
    expect(await context.escrow.getJobs(52n, 50n)).to.have.length(0);
  });

  it("rodo dabartinę būseną ir pateikto darbo maišą", async function () {
    await createJob(context);
    const { id } = await createJob(context);
    await context.escrow.connect(context.freelancer).acceptJob(id);
    await context.escrow.connect(context.freelancer).submitWork(id, context.workHash);
    const page = await context.escrow.getJobs(0n, 50n);
    expect(page[0].state).to.equal(State.Funded);
    expect(page[1].state).to.equal(State.Submitted);
    expect(page[1].workHash).to.equal(context.workHash);
    expect(page[1].reviewDeadline).to.be.greaterThan(0n);
  });

  it("leidžia viešai skaityti nekeičiant darbo ar apskaitos", async function () {
    const { id } = await createJob(context);
    const before = await snapshot(context, id);
    const page = await context.escrow.connect(context.outsider).getJobs(0n, 1n);
    expect(page[0].client).to.equal(context.client.address);
    expect(page[0].freelancer).to.equal(context.freelancer.address);
    expect(page[0].arbitrator).to.equal(context.arbitrator.address);
    expect(await snapshot(context, id)).to.deep.equal(before);
  });
});
