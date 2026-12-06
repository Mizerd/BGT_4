const { expect } = require("chai");
const { ethers } = require("hardhat");
const { paruostiBandymoDuomenis, sukurtiDarba, nustatytiKitoBlokoLaika, gautiBusenosKopija } = require("./helpers/escrow");

describe("Įvesties ribos", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  async function rejectCreation(changes, error) {
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    const before = await gautiBusenosKopija(bandymoDuomenys, id);
    await expect(sukurtiDarba(bandymoDuomenys, changes)).to.be.revertedWithCustomError(bandymoDuomenys.sutartis, error);
    expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
  }

  it("atmeta nulinę įmoką nepakeisdamas esamų darbų", async function () {
    await rejectCreation({ imoka: 0n }, "InvalidAmount");
  });

  it("priima vieno wei įmoką be apvalinimo", async function () {
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys, { imoka: 1n });
    expect((await bandymoDuomenys.sutartis.getJob(id)).amount).to.equal(1n);
    expect(await bandymoDuomenys.sutartis.totalLocked()).to.equal(1n);
  });

  it("atmeta tuščią pavadinimą", async function () {
    await rejectCreation({ pavadinimas: "" }, "InvalidTitle");
  });

  it("priima tiksliai 120 UTF-8 baitų pavadinimą", async function () {
    const pavadinimas = "ž".repeat(60);
    expect(ethers.toUtf8Bytes(pavadinimas).length).to.equal(120);
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys, { pavadinimas });
    expect((await bandymoDuomenys.sutartis.getJob(id)).title).to.equal(pavadinimas);
  });

  it("atmeta per ilgą UTF-8 tekstą net kai simbolių mažiau nei 120", async function () {
    await rejectCreation({ pavadinimas: "ž".repeat(61) }, "InvalidTitle");
  });

  it("atmeta 121 vieno baito simbolį", async function () {
    await rejectCreation({ pavadinimas: "a".repeat(121) }, "InvalidTitle");
  });

  it("nepriima termino, lygaus sukūrimo bloko laikui", async function () {
    const timestamp = BigInt((await ethers.provider.getBlock("latest")).timestamp) + 10n;
    await nustatytiKitoBlokoLaika(timestamp);
    await expect(sukurtiDarba(bandymoDuomenys, { pateikimoTerminas: timestamp }))
      .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "InvalidDeadline");
    expect(await bandymoDuomenys.sutartis.jobCount()).to.equal(0n);
    expect(await bandymoDuomenys.sutartis.totalLocked()).to.equal(0n);
  });

  it("nepriima jau praėjusio termino", async function () {
    await rejectCreation({ pateikimoTerminas: 1n }, "InvalidDeadline");
  });

  it("priima tiksliai 365 dienų terminą", async function () {
    const timestamp = BigInt((await ethers.provider.getBlock("latest")).timestamp) + 10n;
    const pateikimoTerminas = timestamp + 365n * 24n * 3600n;
    await nustatytiKitoBlokoLaika(timestamp);
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys, { pateikimoTerminas });
    expect((await bandymoDuomenys.sutartis.getJob(id)).deliveryDeadline).to.equal(pateikimoTerminas);
  });

  it("atmeta ilgesnį nei 365 dienų terminą", async function () {
    const timestamp = BigInt((await ethers.provider.getBlock("latest")).timestamp) + 10n;
    await nustatytiKitoBlokoLaika(timestamp);
    await expect(sukurtiDarba(bandymoDuomenys, { pateikimoTerminas: timestamp + 365n * 24n * 3600n + 1n }))
      .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "InvalidDeadline");
    expect(await bandymoDuomenys.sutartis.jobCount()).to.equal(0n);
    expect(await bandymoDuomenys.sutartis.totalLocked()).to.equal(0n);
  });

  it("atmeta nulinį ir ilgesnį nei 30 dienų peržiūros laiką", async function () {
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    const before = await gautiBusenosKopija(bandymoDuomenys, id);
    for (const perziurosLaikotarpis of [0n, 30n * 24n * 3600n + 1n]) {
      await expect(sukurtiDarba(bandymoDuomenys, { perziurosLaikotarpis }))
        .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "InvalidReviewPeriod");
      expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
    }
  });

  it("priima abi peržiūros laikotarpio ribas", async function () {
    for (const perziurosLaikotarpis of [1n, 30n * 24n * 3600n]) {
      const { darboId: id } = await sukurtiDarba(bandymoDuomenys, { perziurosLaikotarpis });
      expect((await bandymoDuomenys.sutartis.getJob(id)).reviewPeriod).to.equal(perziurosLaikotarpis);
    }
  });

  it("nepriima nulinės darbo maišos", async function () {
    const { sutartis, vykdytojas } = bandymoDuomenys;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(id);
    const before = await gautiBusenosKopija(bandymoDuomenys, id);
    await expect(sutartis.connect(vykdytojas).submitWork(id, ethers.ZeroHash))
      .to.be.revertedWithCustomError(sutartis, "InvalidWorkHash");
    expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
  });

  it("neegzistuojantys darbai nesukuria numatytųjų teisių ar likučių", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, rezultatoMaisas } = bandymoDuomenys;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    const before = await gautiBusenosKopija(bandymoDuomenys, id);
    for (const missing of [1n, ethers.MaxUint256]) {
      const actions = [
        () => sutartis.getJob(missing),
        () => sutartis.connect(vykdytojas).acceptJob(missing),
        () => sutartis.connect(vykdytojas).submitWork(missing, rezultatoMaisas),
        () => sutartis.connect(uzsakovas).approveWork(missing),
        () => sutartis.connect(uzsakovas).cancelJob(missing),
        () => sutartis.connect(uzsakovas).refundExpiredJob(missing),
        () => sutartis.connect(vykdytojas).claimAfterDeadline(missing),
        () => sutartis.connect(uzsakovas).openDispute(missing),
        () => sutartis.connect(arbitras).resolveDispute(missing, 0n)
      ];
      for (const action of actions) {
        await expect(action()).to.be.revertedWithCustomError(sutartis, "JobNotFound");
        expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
      }
    }
  });
});
