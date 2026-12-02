const { expect } = require("chai");
const {
  Busena,
  paruostiBandymoDuomenis,
  sukurtiDarba,
  sukurtiIrPateiktiDarba,
  nustatytiKitoBlokoLaika,
  gautiBusenosKopija
} = require("./helpers/escrow");

describe("Terminų ribos", function () {
  let bandymoDuomenys;
  beforeEach(async function () {
    bandymoDuomenys = await paruostiBandymoDuomenis();
  });

  it("leidžia priimti darbą paskutinę termino sekundę", async function () {
    const { sutartis, vykdytojas, pateikimoTerminas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await nustatytiKitoBlokoLaika(pateikimoTerminas);
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    expect((await sutartis.getJob(darboId)).state).to.equal(Busena.Vykdomas);
  });

  it("neleidžia priimti darbo po termino", async function () {
    const { sutartis, vykdytojas, pateikimoTerminas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await nustatytiKitoBlokoLaika(pateikimoTerminas + 1n);
    await expect(sutartis.connect(vykdytojas).acceptJob(darboId))
      .to.be.revertedWithCustomError(sutartis, "DeadlinePassed");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  });

  it("leidžia pateikti darbą paskutinę termino sekundę", async function () {
    const { sutartis, vykdytojas, pateikimoTerminas, perziurosLaikotarpis, rezultatoMaisas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    await nustatytiKitoBlokoLaika(pateikimoTerminas);
    await sutartis.connect(vykdytojas).submitWork(darboId, rezultatoMaisas);
    const darbas = await sutartis.getJob(darboId);
    expect(darbas.state).to.equal(Busena.Pateiktas);
    expect(darbas.workHash).to.equal(rezultatoMaisas);
    expect(darbas.reviewDeadline).to.equal(pateikimoTerminas + perziurosLaikotarpis);
  });

  it("atmeta pavėluotą darbą nepakeisdamas įmokos", async function () {
    const { sutartis, vykdytojas, pateikimoTerminas, rezultatoMaisas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await nustatytiKitoBlokoLaika(pateikimoTerminas + 1n);
    await expect(sutartis.connect(vykdytojas).submitWork(darboId, rezultatoMaisas))
      .to.be.revertedWithCustomError(sutartis, "DeadlinePassed");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  });

  it("leidžia vykdytojui gauti atlygį tik pasibaigus peržiūrai", async function () {
    const { sutartis, vykdytojas, imoka } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    const { reviewDeadline: perziurosTerminas } = await sutartis.getJob(darboId);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await nustatytiKitoBlokoLaika(perziurosTerminas);
    await expect(sutartis.connect(vykdytojas).claimAfterDeadline(darboId))
      .to.be.revertedWithCustomError(sutartis, "DeadlineNotReached");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);

    await nustatytiKitoBlokoLaika(perziurosTerminas + 1n);
    await expect(sutartis.connect(vykdytojas).claimAfterDeadline(darboId))
      .to.emit(sutartis, "JobCompleted").withArgs(darboId, vykdytojas.address, imoka);
    expect((await sutartis.getJob(darboId)).state).to.equal(Busena.Uzbaigtas);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(imoka);
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(imoka);
  });

  it("leidžia pradėti ginčą paskutinę peržiūros sekundę", async function () {
    const { sutartis, uzsakovas } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    const { reviewDeadline: perziurosTerminas } = await sutartis.getJob(darboId);
    await nustatytiKitoBlokoLaika(perziurosTerminas);
    await sutartis.connect(uzsakovas).openDispute(darboId);
    expect((await sutartis.getJob(darboId)).state).to.equal(Busena.Gincijamas);
  });

  it("neleidžia pradėti ginčo pasibaigus peržiūrai", async function () {
    const { sutartis, uzsakovas } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    const { reviewDeadline: perziurosTerminas } = await sutartis.getJob(darboId);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await nustatytiKitoBlokoLaika(perziurosTerminas + 1n);
    await expect(sutartis.connect(uzsakovas).openDispute(darboId))
      .to.be.revertedWithCustomError(sutartis, "DeadlinePassed");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  });
});
