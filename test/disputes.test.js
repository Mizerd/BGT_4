const { expect } = require("chai");
const { ethers } = require("hardhat");
const { Busena, paruostiBandymoDuomenis, sukurtiIrPateiktiDarba, gautiBusenosKopija } = require("./helpers/escrow");

describe("Ginčų sprendimas", function () {
  let bandymoDuomenys;
  beforeEach(async function () {
    bandymoDuomenys = await paruostiBandymoDuomenis();
  });

  it("leidžia vykdytojui pradėti ginčą ir išsaugo įmoką", async function () {
    const { sutartis, vykdytojas, imoka } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    const transakcija = await sutartis.connect(vykdytojas).openDispute(darboId);
    const kvitas = await transakcija.wait();
    const blokas = await ethers.provider.getBlock(kvitas.blockNumber);
    const gincoTerminas = BigInt(blokas.timestamp) + 7n * 24n * 3600n;
    await expect(transakcija).to.emit(sutartis, "DisputeOpened")
      .withArgs(darboId, vykdytojas.address, gincoTerminas);
    expect((await sutartis.getJob(darboId)).state).to.equal(Busena.Gincijamas);
    expect((await sutartis.getJob(darboId)).disputeDeadline).to.equal(gincoTerminas);
    expect(await sutartis.totalLocked()).to.equal(imoka);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
  });

  it("padalija įmoką pagal arbitro sprendimą", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, imoka } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await sutartis.connect(uzsakovas).openDispute(darboId);
    const vykdytojoDalis = ethers.parseEther("0.3");
    const uzsakovoDalis = imoka - vykdytojoDalis;
    await expect(sutartis.connect(arbitras).resolveDispute(darboId, vykdytojoDalis))
      .to.emit(sutartis, "DisputeResolved").withArgs(darboId, vykdytojoDalis, uzsakovoDalis);
    expect((await sutartis.getJob(darboId)).state).to.equal(Busena.Issprestas);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(vykdytojoDalis);
    expect(await sutartis.balances(uzsakovas.address)).to.equal(uzsakovoDalis);
    expect(await sutartis.balances(arbitras.address)).to.equal(0n);
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(imoka);

    await expect(sutartis.connect(vykdytojas).withdraw())
      .to.changeEtherBalances([sutartis, vykdytojas], [-vykdytojoDalis, vykdytojoDalis]);
    await expect(sutartis.connect(uzsakovas).withdraw())
      .to.changeEtherBalances([sutartis, uzsakovas], [-uzsakovoDalis, uzsakovoDalis]);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(0n);
  });

  it("neleidžia paskirstyti daugiau nei saugoma įmoka", async function () {
    const { sutartis, uzsakovas, arbitras, imoka } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await sutartis.connect(uzsakovas).openDispute(darboId);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await expect(sutartis.connect(arbitras).resolveDispute(darboId, imoka + 1n))
      .to.be.revertedWithCustomError(sutartis, "InvalidAllocation");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  });

  it("užbaigto ginčo lėšos nepaskirstomos pakartotinai", async function () {
    const { sutartis, uzsakovas, arbitras, imoka } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await sutartis.connect(uzsakovas).openDispute(darboId);
    await sutartis.connect(arbitras).resolveDispute(darboId, imoka);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await expect(sutartis.connect(arbitras).resolveDispute(darboId, 0n))
      .to.be.revertedWithCustomError(sutartis, "InvalidState");
    await expect(sutartis.connect(uzsakovas).approveWork(darboId))
      .to.be.revertedWithCustomError(sutartis, "InvalidState");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  });
});
