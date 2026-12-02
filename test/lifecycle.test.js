const { expect } = require("chai");
const { ethers } = require("hardhat");
const { Busena, paruostiBandymoDuomenis, sukurtiDarba, sukurtiIrPateiktiDarba, gautiBusenosKopija } = require("./helpers/escrow");

describe("Paslaugos eiga", function () {
  let bandymoDuomenys;
  beforeEach(async function () {
    bandymoDuomenys = await paruostiBandymoDuomenis();
  });

  it("išsaugo dalyvius, terminus ir visą įmoką", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, imoka, pateikimoTerminas, perziurosLaikotarpis, pavadinimas } = bandymoDuomenys;
    const { darboId, transakcija } = await sukurtiDarba(bandymoDuomenys);
    const darbas = await sutartis.getJob(darboId);

    expect(darboId).to.equal(0n);
    expect(await sutartis.jobCount()).to.equal(1n);
    expect(darbas.client).to.equal(uzsakovas.address);
    expect(darbas.freelancer).to.equal(vykdytojas.address);
    expect(darbas.arbitrator).to.equal(arbitras.address);
    expect(darbas.title).to.equal(pavadinimas);
    expect(darbas.amount).to.equal(imoka);
    expect(darbas.deliveryDeadline).to.equal(pateikimoTerminas);
    expect(darbas.reviewPeriod).to.equal(perziurosLaikotarpis);
    expect(darbas.reviewDeadline).to.equal(0n);
    expect(darbas.workHash).to.equal(ethers.ZeroHash);
    expect(darbas.state).to.equal(Busena.Finansuotas);
    expect(await sutartis.totalLocked()).to.equal(imoka);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(imoka);
    await expect(transakcija).to.emit(sutartis, "JobCreated").withArgs(
      darboId, uzsakovas.address, vykdytojas.address, arbitras.address,
      imoka, pateikimoTerminas, perziurosLaikotarpis, pavadinimas
    );
  });

  it("patvirtina darbą ir perveda tik atsiimant lėšas", async function () {
    const { sutartis, uzsakovas, vykdytojas, imoka, rezultatoMaisas, perziurosLaikotarpis } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await expect(sutartis.connect(vykdytojas).acceptJob(darboId))
      .to.emit(sutartis, "JobAccepted").withArgs(darboId, vykdytojas.address);
    expect((await sutartis.getJob(darboId)).state).to.equal(Busena.Vykdomas);

    const pateikimoTransakcija = await sutartis.connect(vykdytojas).submitWork(darboId, rezultatoMaisas);
    const kvitas = await pateikimoTransakcija.wait();
    const blokas = await ethers.provider.getBlock(kvitas.blockNumber);
    const perziurosTerminas = BigInt(blokas.timestamp) + perziurosLaikotarpis;
    await expect(pateikimoTransakcija).to.emit(sutartis, "WorkSubmitted")
      .withArgs(darboId, vykdytojas.address, rezultatoMaisas, perziurosTerminas);
    expect((await sutartis.getJob(darboId)).state).to.equal(Busena.Pateiktas);

    await expect(sutartis.connect(uzsakovas).approveWork(darboId))
      .to.emit(sutartis, "JobCompleted").withArgs(darboId, vykdytojas.address, imoka);
    expect((await sutartis.getJob(darboId)).state).to.equal(Busena.Uzbaigtas);
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(imoka);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(imoka);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(imoka);

    await expect(sutartis.connect(vykdytojas).withdraw())
      .to.changeEtherBalances([sutartis, vykdytojas], [-imoka, imoka]);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(0n);
  });

  it("neišmoka to paties atlygio du kartus", async function () {
    const { sutartis, uzsakovas, vykdytojas, imoka } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await sutartis.connect(uzsakovas).approveWork(darboId);
    await expect(sutartis.connect(vykdytojas).withdraw())
      .to.emit(sutartis, "Withdrawal").withArgs(vykdytojas.address, imoka);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await expect(sutartis.connect(vykdytojas).withdraw())
      .to.be.revertedWithCustomError(sutartis, "NothingToWithdraw");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  });

  it("atskirai saugo kelių užsakymų lėšas", async function () {
    const { sutartis, uzsakovas, imoka } = bandymoDuomenys;
    const pirmasDarbas = await sukurtiDarba(bandymoDuomenys);
    const antrasDarbas = await sukurtiDarba(bandymoDuomenys, { pavadinimas: "Antra paslauga", imoka: imoka * 2n });
    const antroDarboBusena = await sutartis.getJob(antrasDarbas.darboId);
    await sutartis.connect(uzsakovas).cancelJob(pirmasDarbas.darboId);

    expect(pirmasDarbas.darboId).to.equal(0n);
    expect(antrasDarbas.darboId).to.equal(1n);
    expect(await sutartis.getJob(antrasDarbas.darboId)).to.deep.equal(antroDarboBusena);
    expect(await sutartis.totalLocked()).to.equal(imoka * 2n);
    expect(await sutartis.totalWithdrawable()).to.equal(imoka);
    expect(await sutartis.balances(uzsakovas.address)).to.equal(imoka);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(imoka * 3n);
  });
});
