const { expect } = require("chai");
const { ethers, network } = require("hardhat");
const { Busena, paruostiBandymoDuomenis, sukurtiDarba, sukurtiIrPateiktiDarba, nustatytiKitoBlokoLaika, gautiBusenosKopija } = require("./helpers/escrow");

describe("Saugomų laukų ribos", function () {
  let bandymoDuomenys;
  const maxAmount = (1n << 96n) - 1n;

  beforeEach(async function () {
    bandymoDuomenys = await paruostiBandymoDuomenis();
    await network.provider.send("hardhat_setBalance", [
      bandymoDuomenys.uzsakovas.address, ethers.toQuantity(1n << 100n)
    ]);
  });

  it("atmeta įmoką, viršijančią 96 bitų ribą", async function () {
    const { sutartis } = bandymoDuomenys;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    const before = await gautiBusenosKopija(bandymoDuomenys, id);
    await expect(sukurtiDarba(bandymoDuomenys, { imoka: maxAmount + 1n }))
      .to.be.revertedWithCustomError(sutartis, "InvalidAmount");
    expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
  });

  it("išsaugo ir išmoka didžiausią leistiną įmoką", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras } = bandymoDuomenys;
    bandymoDuomenys.imoka = maxAmount;
    const id = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await sutartis.connect(uzsakovas).openDispute(id);
    await sutartis.connect(arbitras).resolveDispute(id, maxAmount - 1n);
    expect((await sutartis.getJob(id)).amount).to.equal(maxAmount);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(maxAmount - 1n);
    expect(await sutartis.balances(uzsakovas.address)).to.equal(1n);
    await expect(sutartis.connect(vykdytojas).withdraw())
      .to.changeEtherBalances([sutartis, vykdytojas], [-(maxAmount - 1n), maxAmount - 1n]);
  });

  it("išsaugo visus terminus ir būsenas tiksliomis reikšmėmis", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, rezultatoMaisas } = bandymoDuomenys;
    const now = BigInt((await ethers.provider.getBlock("latest")).timestamp);
    const pateikimoTerminas = now + 365n * 24n * 3600n;
    const perziurosLaikotarpis = 30n * 24n * 3600n;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys, { pateikimoTerminas, perziurosLaikotarpis });
    await sutartis.connect(vykdytojas).acceptJob(id);
    await nustatytiKitoBlokoLaika(pateikimoTerminas);
    await sutartis.connect(vykdytojas).submitWork(id, rezultatoMaisas);
    await sutartis.connect(uzsakovas).openDispute(id);

    const job = await sutartis.getJob(id);
    expect(job.client).to.equal(uzsakovas.address);
    expect(job.freelancer).to.equal(vykdytojas.address);
    expect(job.arbitrator).to.equal(arbitras.address);
    expect(job.amount).to.equal(bandymoDuomenys.imoka);
    expect(job.deliveryDeadline).to.equal(pateikimoTerminas);
    expect(job.reviewPeriod).to.equal(perziurosLaikotarpis);
    expect(job.reviewDeadline).to.equal(pateikimoTerminas + perziurosLaikotarpis);
    expect(job.disputeDeadline).to.equal(pateikimoTerminas + 1n + 7n * 24n * 3600n);
    expect(job.workHash).to.equal(rezultatoMaisas);
    expect(job.state).to.equal(Busena.Gincijamas);
  });
});
