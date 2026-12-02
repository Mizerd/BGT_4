const { expect } = require("chai");
const { Busena, paruostiBandymoDuomenis, sukurtiDarba, nustatytiKitoBlokoLaika, gautiBusenosKopija } = require("./helpers/escrow");

describe("Atšaukimas ir grąžinimas", function () {
  let bandymoDuomenys;
  beforeEach(async function () {
    bandymoDuomenys = await paruostiBandymoDuomenis();
  });

  it("grąžina nepriimto užsakymo įmoką užsakovui", async function () {
    const { sutartis, uzsakovas, imoka } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await expect(sutartis.connect(uzsakovas).cancelJob(darboId))
      .to.emit(sutartis, "JobCancelled").withArgs(darboId, uzsakovas.address, imoka);
    expect((await sutartis.getJob(darboId)).state).to.equal(Busena.Atsauktas);
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(imoka);
    expect(await sutartis.balances(uzsakovas.address)).to.equal(imoka);
    await expect(sutartis.connect(uzsakovas).withdraw())
      .to.changeEtherBalances([sutartis, uzsakovas], [-imoka, imoka]);
  });

  it("neleidžia atšaukti jau priimto užsakymo", async function () {
    const { sutartis, uzsakovas, vykdytojas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await expect(sutartis.connect(uzsakovas).cancelJob(darboId))
      .to.be.revertedWithCustomError(sutartis, "InvalidState");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  });

  it("grąžina lėšas praleidus darbo pateikimo terminą", async function () {
    const { sutartis, uzsakovas, vykdytojas, imoka, pateikimoTerminas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    await nustatytiKitoBlokoLaika(pateikimoTerminas + 1n);
    await expect(sutartis.connect(uzsakovas).refundExpiredJob(darboId))
      .to.emit(sutartis, "JobCancelled").withArgs(darboId, uzsakovas.address, imoka);
    expect((await sutartis.getJob(darboId)).state).to.equal(Busena.Atsauktas);
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(imoka);
    expect(await sutartis.balances(uzsakovas.address)).to.equal(imoka);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(0n);
  });

  it("negrąžina lėšų kol darbo terminas dar galioja", async function () {
    const { sutartis, uzsakovas, vykdytojas, pateikimoTerminas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await nustatytiKitoBlokoLaika(pateikimoTerminas);
    await expect(sutartis.connect(uzsakovas).refundExpiredJob(darboId))
      .to.be.revertedWithCustomError(sutartis, "DeadlineNotReached");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  });
});
