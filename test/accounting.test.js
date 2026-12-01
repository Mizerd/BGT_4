const { expect } = require("chai");
const { ethers } = require("hardhat");
const { setup, createJob, nextTimestamp, snapshot } = require("./helpers/escrow");

describe("Kelių darbų apskaita", function () {
  let context;
  beforeEach(async function () { context = await setup(); });

  async function checkTotals(locked, withdrawable) {
    const { escrow, client, freelancer, arbitrator, outsider } = context;
    expect(await escrow.totalLocked()).to.equal(locked);
    expect(await escrow.totalWithdrawable()).to.equal(withdrawable);
    const balances = await Promise.all([client, freelancer, arbitrator, outsider].map(
      account => escrow.balances(account.address)
    ));
    expect(balances.reduce((sum, amount) => sum + amount, 0n)).to.equal(withdrawable);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(locked + withdrawable);
  }

  it("atsiėmimai nepaliečia kito darbo įmokos", async function () {
    const { escrow, client, freelancer, workHash } = context;
    const first = await createJob(context, { amount: 17n });
    const active = await createJob(context, { amount: 29n });
    const cancelled = await createJob(context, { amount: 43n });
    await escrow.connect(freelancer).acceptJob(active.id);
    const activeBefore = Array.from(await escrow.getJob(active.id));
    await checkTotals(89n, 0n);

    await escrow.connect(freelancer).acceptJob(first.id);
    await escrow.connect(freelancer).submitWork(first.id, workHash);
    await escrow.connect(client).approveWork(first.id);
    await escrow.connect(client).cancelJob(cancelled.id);
    await checkTotals(29n, 60n);

    await expect(escrow.connect(client).withdraw())
      .to.changeEtherBalances([escrow, client], [-43n, 43n]);
    await checkTotals(29n, 17n);
    await expect(escrow.connect(freelancer).withdraw())
      .to.changeEtherBalances([escrow, freelancer], [-17n, 17n]);
    await checkTotals(29n, 0n);
    expect(Array.from(await escrow.getJob(active.id))).to.deep.equal(activeBefore);
  });

  it("sudeda to paties adreso grąžą ir kito darbo atlygį", async function () {
    const { escrow, client, freelancer, workHash } = context;
    const cancelled = await createJob(context, { amount: 41n });
    const completed = await createJob(context, {
      client: freelancer, freelancer: client, amount: 73n
    });
    await escrow.connect(client).cancelJob(cancelled.id);
    await escrow.connect(client).acceptJob(completed.id);
    await escrow.connect(client).submitWork(completed.id, workHash);
    await escrow.connect(freelancer).approveWork(completed.id);

    expect(await escrow.balances(client.address)).to.equal(114n);
    expect(await escrow.balances(freelancer.address)).to.equal(0n);
    await checkTotals(0n, 114n);
    await expect(escrow.connect(client).withdraw())
      .to.changeEtherBalances([escrow, client], [-114n, 114n]);
    await checkTotals(0n, 0n);
  });

  it("arbitras gali skirti visą vieno wei įmoką bet kuriai šaliai", async function () {
    const { escrow, client, freelancer, arbitrator, workHash } = context;
    for (const freelancerAmount of [0n, 1n]) {
      const { id } = await createJob(context, { amount: 1n });
      await escrow.connect(freelancer).acceptJob(id);
      await escrow.connect(freelancer).submitWork(id, workHash);
      await escrow.connect(client).openDispute(id);
      await escrow.connect(arbitrator).resolveDispute(id, freelancerAmount);
    }
    expect(await escrow.balances(client.address)).to.equal(1n);
    expect(await escrow.balances(freelancer.address)).to.equal(1n);
    expect(await escrow.balances(arbitrator.address)).to.equal(0n);
    await checkTotals(0n, 2n);
    await escrow.connect(client).withdraw();
    await escrow.connect(freelancer).withdraw();
    await checkTotals(0n, 0n);
  });

  it("atskirai išmoka pavėluoto darbo grąžą ir neperžiūrėto darbo atlygį", async function () {
    const { escrow, client, freelancer, deadline, workHash } = context;
    const overdue = await createJob(context, { amount: 13n });
    const submitted = await createJob(context, { amount: 19n });
    await escrow.connect(freelancer).acceptJob(overdue.id);
    await escrow.connect(freelancer).acceptJob(submitted.id);
    await escrow.connect(freelancer).submitWork(submitted.id, workHash);
    await nextTimestamp(deadline + 1n);
    await escrow.connect(freelancer).claimAfterDeadline(submitted.id);
    await checkTotals(13n, 19n);
    await escrow.connect(client).refundExpiredJob(overdue.id);
    await checkTotals(0n, 32n);
    expect(await escrow.balances(client.address)).to.equal(13n);
    expect(await escrow.balances(freelancer.address)).to.equal(19n);
    await escrow.connect(freelancer).withdraw();
    await escrow.connect(client).withdraw();
    await checkTotals(0n, 0n);
  });

  it("atmeta tiesioginį ETH siuntimą be darbo sukūrimo", async function () {
    const { escrow, client } = context;
    const { id } = await createJob(context, { amount: 17n });
    const before = await snapshot(context, id);
    await expect(client.sendTransaction({ to: await escrow.getAddress(), value: 9n }))
      .to.be.revertedWithoutReason();
    expect(await snapshot(context, id)).to.deep.equal(before);
  });

  it("bendras vykdytojas vienu atsiėmimu gauna skirtingų užsakovų mokėjimus", async function () {
    const { escrow, client, freelancer, outsider, workHash } = context;
    const first = await createJob(context, { amount: 31n });
    const second = await createJob(context, { client: outsider, amount: 37n });
    for (const id of [first.id, second.id]) {
      await escrow.connect(freelancer).acceptJob(id);
      await escrow.connect(freelancer).submitWork(id, workHash);
    }
    await escrow.connect(client).approveWork(first.id);
    await escrow.connect(outsider).approveWork(second.id);
    expect(await escrow.balances(freelancer.address)).to.equal(68n);
    await checkTotals(0n, 68n);
    await expect(escrow.connect(freelancer).withdraw())
      .to.changeEtherBalances([escrow, freelancer], [-68n, 68n]);
    await checkTotals(0n, 0n);
  });
});
