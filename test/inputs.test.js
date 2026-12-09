const { expect } = require("chai");
const { ethers } = require("hardhat");
const { paruostiBandymoDuomenis, sukurtiDarba, nustatytiKitoBlokoLaika, gautiBusenosKopija } = require("./helpers/escrow");

describe("Įvesties ribos", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  async function tikrintiDarboSukurimoAtmetima(changes, error) {
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await expect(sukurtiDarba(bandymoDuomenys, changes)).to.be.revertedWithCustomError(bandymoDuomenys.sutartis, error);
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  }

  it("atmeta nulinę įmoką nepakeisdamas esamų darbų", async function () {
    await tikrintiDarboSukurimoAtmetima({ imoka: 0n }, "InvalidAmount");
  });

  it("priima vieno wei įmoką be apvalinimo", async function () {
    const { darboId } = await sukurtiDarba(bandymoDuomenys, { imoka: 1n });
    expect((await bandymoDuomenys.sutartis.getJob(darboId)).amount).to.equal(1n);
    expect(await bandymoDuomenys.sutartis.totalLocked()).to.equal(1n);
  });

  it("atmeta tuščią pavadinimą", async function () {
    await tikrintiDarboSukurimoAtmetima({ pavadinimas: "" }, "InvalidTitle");
  });

  it("priima tiksliai 120 UTF-8 baitų pavadinimą", async function () {
    const pavadinimas = "ž".repeat(60);
    expect(ethers.toUtf8Bytes(pavadinimas).length).to.equal(120);
    const { darboId } = await sukurtiDarba(bandymoDuomenys, { pavadinimas });
    expect((await bandymoDuomenys.sutartis.getJob(darboId)).title).to.equal(pavadinimas);
  });

  it("atmeta per ilgą UTF-8 tekstą net kai simbolių mažiau nei 120", async function () {
    await tikrintiDarboSukurimoAtmetima({ pavadinimas: "ž".repeat(61) }, "InvalidTitle");
  });

  it("atmeta 121 vieno baito simbolį", async function () {
    await tikrintiDarboSukurimoAtmetima({ pavadinimas: "a".repeat(121) }, "InvalidTitle");
  });

  it("nepriima termino, lygaus sukūrimo bloko laikui", async function () {
    const laikas = BigInt((await ethers.provider.getBlock("latest")).timestamp) + 10n;
    await nustatytiKitoBlokoLaika(laikas);
    await expect(sukurtiDarba(bandymoDuomenys, { pateikimoTerminas: laikas }))
      .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "InvalidDeadline");
    expect(await bandymoDuomenys.sutartis.jobCount()).to.equal(0n);
    expect(await bandymoDuomenys.sutartis.totalLocked()).to.equal(0n);
  });

  it("nepriima jau praėjusio termino", async function () {
    await tikrintiDarboSukurimoAtmetima({ pateikimoTerminas: 1n }, "InvalidDeadline");
  });

  it("priima tiksliai 365 dienų terminą", async function () {
    const laikas = BigInt((await ethers.provider.getBlock("latest")).timestamp) + 10n;
    const pateikimoTerminas = laikas + 365n * 24n * 3600n;
    await nustatytiKitoBlokoLaika(laikas);
    const { darboId } = await sukurtiDarba(bandymoDuomenys, { pateikimoTerminas });
    expect((await bandymoDuomenys.sutartis.getJob(darboId)).deliveryDeadline).to.equal(pateikimoTerminas);
  });

  it("atmeta ilgesnį nei 365 dienų terminą", async function () {
    const laikas = BigInt((await ethers.provider.getBlock("latest")).timestamp) + 10n;
    await nustatytiKitoBlokoLaika(laikas);
    await expect(sukurtiDarba(bandymoDuomenys, { pateikimoTerminas: laikas + 365n * 24n * 3600n + 1n }))
      .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "InvalidDeadline");
    expect(await bandymoDuomenys.sutartis.jobCount()).to.equal(0n);
    expect(await bandymoDuomenys.sutartis.totalLocked()).to.equal(0n);
  });

  it("atmeta nulinį ir ilgesnį nei 30 dienų peržiūros laiką", async function () {
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    for (const perziurosLaikotarpis of [0n, 30n * 24n * 3600n + 1n]) {
      await expect(sukurtiDarba(bandymoDuomenys, { perziurosLaikotarpis }))
        .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "InvalidReviewPeriod");
      expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
    }
  });

  it("priima abi peržiūros laikotarpio ribas", async function () {
    for (const perziurosLaikotarpis of [1n, 30n * 24n * 3600n]) {
      const { darboId } = await sukurtiDarba(bandymoDuomenys, { perziurosLaikotarpis });
      expect((await bandymoDuomenys.sutartis.getJob(darboId)).reviewPeriod).to.equal(perziurosLaikotarpis);
    }
  });

  it("nepriima nulinės darbo maišos", async function () {
    const { sutartis, vykdytojas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await expect(sutartis.connect(vykdytojas).submitWork(darboId, ethers.ZeroHash))
      .to.be.revertedWithCustomError(sutartis, "InvalidWorkHash");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  });

  it("neegzistuojantys darbai nesukuria numatytųjų teisių ar likučių", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, rezultatoMaisas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    for (const neegzistuojantisId of [1n, ethers.MaxUint256]) {
      const veiksmai = [
        () => sutartis.getJob(neegzistuojantisId),
        () => sutartis.connect(vykdytojas).acceptJob(neegzistuojantisId),
        () => sutartis.connect(vykdytojas).submitWork(neegzistuojantisId, rezultatoMaisas),
        () => sutartis.connect(uzsakovas).approveWork(neegzistuojantisId),
        () => sutartis.connect(uzsakovas).cancelJob(neegzistuojantisId),
        () => sutartis.connect(uzsakovas).refundExpiredJob(neegzistuojantisId),
        () => sutartis.connect(vykdytojas).claimAfterDeadline(neegzistuojantisId),
        () => sutartis.connect(uzsakovas).openDispute(neegzistuojantisId),
        () => sutartis.connect(arbitras).resolveDispute(neegzistuojantisId, 0n)
      ];
      for (const veiksmas of veiksmai) {
        await expect(veiksmas()).to.be.revertedWithCustomError(sutartis, "JobNotFound");
        expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
      }
    }
  });
});
