const { expect } = require("chai");
const { ethers } = require("hardhat");
const { paruostiBandymoDuomenis, sukurtiDarba, nustatytiKitoBlokoLaika, gautiBusenosKopija } = require("./helpers/escrow");

describe("Kelių darbų apskaita", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  async function checkTotals(locked, withdrawable) {
    const { sutartis, uzsakovas, vykdytojas, arbitras, pasalinis } = bandymoDuomenys;
    expect(await sutartis.totalLocked()).to.equal(locked);
    expect(await sutartis.totalWithdrawable()).to.equal(withdrawable);
    const balances = await Promise.all([uzsakovas, vykdytojas, arbitras, pasalinis].map(
      account => sutartis.balances(account.address)
    ));
    expect(balances.reduce((sum, imoka) => sum + imoka, 0n)).to.equal(withdrawable);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(locked + withdrawable);
  }

  it("atsiėmimai nepaliečia kito darbo įmokos", async function () {
    const { sutartis, uzsakovas, vykdytojas, rezultatoMaisas } = bandymoDuomenys;
    const first = await sukurtiDarba(bandymoDuomenys, { imoka: 17n });
    const active = await sukurtiDarba(bandymoDuomenys, { imoka: 29n });
    const cancelled = await sukurtiDarba(bandymoDuomenys, { imoka: 43n });
    await sutartis.connect(vykdytojas).acceptJob(active.darboId);
    const activeBefore = Array.from(await sutartis.getJob(active.darboId));
    await checkTotals(89n, 0n);

    await sutartis.connect(vykdytojas).acceptJob(first.darboId);
    await sutartis.connect(vykdytojas).submitWork(first.darboId, rezultatoMaisas);
    await sutartis.connect(uzsakovas).approveWork(first.darboId);
    await sutartis.connect(uzsakovas).cancelJob(cancelled.darboId);
    await checkTotals(29n, 60n);

    await expect(sutartis.connect(uzsakovas).withdraw())
      .to.changeEtherBalances([sutartis, uzsakovas], [-43n, 43n]);
    await checkTotals(29n, 17n);
    await expect(sutartis.connect(vykdytojas).withdraw())
      .to.changeEtherBalances([sutartis, vykdytojas], [-17n, 17n]);
    await checkTotals(29n, 0n);
    expect(Array.from(await sutartis.getJob(active.darboId))).to.deep.equal(activeBefore);
  });

  it("sudeda to paties adreso grąžą ir kito darbo atlygį", async function () {
    const { sutartis, uzsakovas, vykdytojas, rezultatoMaisas } = bandymoDuomenys;
    const cancelled = await sukurtiDarba(bandymoDuomenys, { imoka: 41n });
    const completed = await sukurtiDarba(bandymoDuomenys, {
      uzsakovas: vykdytojas, vykdytojas: uzsakovas, imoka: 73n
    });
    await sutartis.connect(uzsakovas).cancelJob(cancelled.darboId);
    await sutartis.connect(uzsakovas).acceptJob(completed.darboId);
    await sutartis.connect(uzsakovas).submitWork(completed.darboId, rezultatoMaisas);
    await sutartis.connect(vykdytojas).approveWork(completed.darboId);

    expect(await sutartis.balances(uzsakovas.address)).to.equal(114n);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(0n);
    await checkTotals(0n, 114n);
    await expect(sutartis.connect(uzsakovas).withdraw())
      .to.changeEtherBalances([sutartis, uzsakovas], [-114n, 114n]);
    await checkTotals(0n, 0n);
  });

  it("arbitras gali skirti visą vieno wei įmoką bet kuriai šaliai", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, rezultatoMaisas } = bandymoDuomenys;
    for (const freelancerAmount of [0n, 1n]) {
      const { darboId: id } = await sukurtiDarba(bandymoDuomenys, { imoka: 1n });
      await sutartis.connect(vykdytojas).acceptJob(id);
      await sutartis.connect(vykdytojas).submitWork(id, rezultatoMaisas);
      await sutartis.connect(uzsakovas).openDispute(id);
      await sutartis.connect(arbitras).resolveDispute(id, freelancerAmount);
    }
    expect(await sutartis.balances(uzsakovas.address)).to.equal(1n);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(1n);
    expect(await sutartis.balances(arbitras.address)).to.equal(0n);
    await checkTotals(0n, 2n);
    await sutartis.connect(uzsakovas).withdraw();
    await sutartis.connect(vykdytojas).withdraw();
    await checkTotals(0n, 0n);
  });

  it("atskirai išmoka pavėluoto darbo grąžą ir neperžiūrėto darbo atlygį", async function () {
    const { sutartis, uzsakovas, vykdytojas, pateikimoTerminas, rezultatoMaisas } = bandymoDuomenys;
    const overdue = await sukurtiDarba(bandymoDuomenys, { imoka: 13n });
    const submitted = await sukurtiDarba(bandymoDuomenys, { imoka: 19n });
    await sutartis.connect(vykdytojas).acceptJob(overdue.darboId);
    await sutartis.connect(vykdytojas).acceptJob(submitted.darboId);
    await sutartis.connect(vykdytojas).submitWork(submitted.darboId, rezultatoMaisas);
    await nustatytiKitoBlokoLaika(pateikimoTerminas + 1n);
    await sutartis.connect(vykdytojas).claimAfterDeadline(submitted.darboId);
    await checkTotals(13n, 19n);
    await sutartis.connect(uzsakovas).refundExpiredJob(overdue.darboId);
    await checkTotals(0n, 32n);
    expect(await sutartis.balances(uzsakovas.address)).to.equal(13n);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(19n);
    await sutartis.connect(vykdytojas).withdraw();
    await sutartis.connect(uzsakovas).withdraw();
    await checkTotals(0n, 0n);
  });

  it("atmeta tiesioginį ETH siuntimą be darbo sukūrimo", async function () {
    const { sutartis, uzsakovas } = bandymoDuomenys;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys, { imoka: 17n });
    const before = await gautiBusenosKopija(bandymoDuomenys, id);
    await expect(uzsakovas.sendTransaction({ to: await sutartis.getAddress(), value: 9n }))
      .to.be.revertedWithoutReason();
    expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
  });

  it("bendras vykdytojas vienu atsiėmimu gauna skirtingų užsakovų mokėjimus", async function () {
    const { sutartis, uzsakovas, vykdytojas, pasalinis, rezultatoMaisas } = bandymoDuomenys;
    const first = await sukurtiDarba(bandymoDuomenys, { imoka: 31n });
    const second = await sukurtiDarba(bandymoDuomenys, { uzsakovas: pasalinis, imoka: 37n });
    for (const id of [first.darboId, second.darboId]) {
      await sutartis.connect(vykdytojas).acceptJob(id);
      await sutartis.connect(vykdytojas).submitWork(id, rezultatoMaisas);
    }
    await sutartis.connect(uzsakovas).approveWork(first.darboId);
    await sutartis.connect(pasalinis).approveWork(second.darboId);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(68n);
    await checkTotals(0n, 68n);
    await expect(sutartis.connect(vykdytojas).withdraw())
      .to.changeEtherBalances([sutartis, vykdytojas], [-68n, 68n]);
    await checkTotals(0n, 0n);
  });
});
