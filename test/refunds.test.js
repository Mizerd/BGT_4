const { expect } = require("chai");
const { ethers } = require("hardhat");
const { Busena, paruostiBandymoDuomenis, sukurtiDarba, sukurtiIrPateiktiDarba, nustatytiKitoBlokoLaika, gautiBusenosKopija } = require("./helpers/escrow");

describe("Vykdytojo grąžinimas", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  async function grazintiImokaUzsakovui(darboId) {
    const { sutartis, uzsakovas, vykdytojas, imoka } = bandymoDuomenys;
    await expect(sutartis.connect(vykdytojas).refundClient(darboId))
      .to.emit(sutartis, "ClientRefunded").withArgs(darboId, vykdytojas.address, imoka);
    expect((await sutartis.getJob(darboId)).state).to.equal(Busena.Atsauktas);
    expect(await sutartis.balances(uzsakovas.address)).to.equal(imoka);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(0n);
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(imoka);
  }

  it("leidžia vykdytojui atsisakyti dar nepriimto darbo", async function () {
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await grazintiImokaUzsakovui(darboId);
  });

  it("grąžina priimto darbo įmoką nelaukiant darbo termino", async function () {
    const { sutartis, uzsakovas, vykdytojas, imoka } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    await grazintiImokaUzsakovui(darboId);
    await expect(sutartis.connect(uzsakovas).withdraw())
      .to.changeEtherBalances([sutartis, uzsakovas], [-imoka, imoka]);
  });

  it("leidžia grąžinti įmoką po pateikimo ir ginčo metu", async function () {
    const pateiktoDarboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await grazintiImokaUzsakovui(pateiktoDarboId);

    bandymoDuomenys = await paruostiBandymoDuomenis();
    const gincijamoDarboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).openDispute(gincijamoDarboId);
    await grazintiImokaUzsakovui(gincijamoDarboId);
  });

  it("leidžia grąžinti įmoką ir pasibaigus terminams", async function () {
    const { sutartis, uzsakovas } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await sutartis.connect(uzsakovas).openDispute(darboId);
    const { disputeDeadline } = await sutartis.getJob(darboId);
    await nustatytiKitoBlokoLaika(disputeDeadline + 1n);
    await grazintiImokaUzsakovui(darboId);
  });

  it("grąžinimą gali inicijuoti tik to darbo vykdytojas", async function () {
    const { sutartis, uzsakovas, arbitras, pasalinis } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    for (const paskyra of [uzsakovas, arbitras, pasalinis]) {
      const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
      await expect(sutartis.connect(paskyra).refundClient(darboId))
        .to.be.revertedWithCustomError(sutartis, "Unauthorized");
      expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
    }
  });

  for (const galutineBusena of ["Completed", "Cancelled", "Resolved"]) {
    it(`būsena ${galutineBusena} nebeleidžia grąžinti įmokos`, async function () {
      const { sutartis, uzsakovas, vykdytojas, arbitras, imoka } = bandymoDuomenys;
      const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
      if (galutineBusena === "Completed") await sutartis.connect(uzsakovas).approveWork(darboId);
      if (galutineBusena === "Cancelled") await sutartis.connect(vykdytojas).refundClient(darboId);
      if (galutineBusena === "Resolved") {
        await sutartis.connect(uzsakovas).openDispute(darboId);
        await sutartis.connect(arbitras).resolveDispute(darboId, imoka);
      }
      const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
      await expect(sutartis.connect(vykdytojas).refundClient(darboId))
        .to.be.revertedWithCustomError(sutartis, "InvalidState");
      expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
    });
  }

  it("po grąžinimo arbitras ir vykdytojas nebegali perskirstyti įmokos", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, imoka } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await sutartis.connect(uzsakovas).openDispute(darboId);
    await sutartis.connect(vykdytojas).refundClient(darboId);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await expect(sutartis.connect(arbitras).resolveDispute(darboId, imoka))
      .to.be.revertedWithCustomError(sutartis, "InvalidState");
    await expect(sutartis.connect(vykdytojas).claimAfterDeadline(darboId))
      .to.be.revertedWithCustomError(sutartis, "InvalidState");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  });

  it("nepaliečia kito to paties vykdytojo darbo", async function () {
    const { sutartis, uzsakovas, vykdytojas, imoka } = bandymoDuomenys;
    const pirmasDarbas = await sukurtiDarba(bandymoDuomenys);
    const antrasDarbas = await sukurtiDarba(bandymoDuomenys, { pavadinimas: "Antra paslauga", imoka: imoka * 2n });
    await sutartis.connect(vykdytojas).acceptJob(antrasDarbas.darboId);
    const antrasDarbasPries = await sutartis.getJob(antrasDarbas.darboId);
    await sutartis.connect(vykdytojas).refundClient(pirmasDarbas.darboId);
    expect(await sutartis.getJob(antrasDarbas.darboId)).to.deep.equal(antrasDarbasPries);
    expect(await sutartis.totalLocked()).to.equal(imoka * 2n);
    expect(await sutartis.balances(uzsakovas.address)).to.equal(imoka);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(imoka * 3n);
  });
});
