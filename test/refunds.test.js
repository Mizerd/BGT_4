const { expect } = require("chai");
const { ethers } = require("hardhat");
const { Busena, paruostiBandymoDuomenis, sukurtiDarba, sukurtiIrPateiktiDarba, nustatytiKitoBlokoLaika, gautiBusenosKopija } = require("./helpers/escrow");

describe("Vykdytojo grąžinimas", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  async function refundWithCredit(id) {
    const { sutartis, uzsakovas, vykdytojas, imoka } = bandymoDuomenys;
    await expect(sutartis.connect(vykdytojas).refundClient(id))
      .to.emit(sutartis, "ClientRefunded").withArgs(id, vykdytojas.address, imoka);
    expect((await sutartis.getJob(id)).state).to.equal(Busena.Atsauktas);
    expect(await sutartis.balances(uzsakovas.address)).to.equal(imoka);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(0n);
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(imoka);
  }

  it("leidžia vykdytojui atsisakyti dar nepriimto darbo", async function () {
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    await refundWithCredit(id);
  });

  it("grąžina priimto darbo įmoką nelaukiant darbo termino", async function () {
    const { sutartis, uzsakovas, vykdytojas, imoka } = bandymoDuomenys;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(id);
    await refundWithCredit(id);
    await expect(sutartis.connect(uzsakovas).withdraw())
      .to.changeEtherBalances([sutartis, uzsakovas], [-imoka, imoka]);
  });

  it("leidžia grąžinti įmoką po pateikimo ir ginčo metu", async function () {
    const submitted = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await refundWithCredit(submitted);

    bandymoDuomenys = await paruostiBandymoDuomenis();
    const disputed = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).openDispute(disputed);
    await refundWithCredit(disputed);
  });

  it("leidžia grąžinti įmoką ir pasibaigus terminams", async function () {
    const { sutartis, uzsakovas } = bandymoDuomenys;
    const id = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await sutartis.connect(uzsakovas).openDispute(id);
    const { disputeDeadline } = await sutartis.getJob(id);
    await nustatytiKitoBlokoLaika(disputeDeadline + 1n);
    await refundWithCredit(id);
  });

  it("grąžinimą gali inicijuoti tik to darbo vykdytojas", async function () {
    const { sutartis, uzsakovas, arbitras, pasalinis } = bandymoDuomenys;
    const id = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    for (const account of [uzsakovas, arbitras, pasalinis]) {
      const before = await gautiBusenosKopija(bandymoDuomenys, id);
      await expect(sutartis.connect(account).refundClient(id))
        .to.be.revertedWithCustomError(sutartis, "Unauthorized");
      expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
    }
  });

  for (const finalState of ["Completed", "Cancelled", "Resolved"]) {
    it(`būsena ${finalState} nebeleidžia grąžinti įmokos`, async function () {
      const { sutartis, uzsakovas, vykdytojas, arbitras, imoka } = bandymoDuomenys;
      const id = await sukurtiIrPateiktiDarba(bandymoDuomenys);
      if (finalState === "Completed") await sutartis.connect(uzsakovas).approveWork(id);
      if (finalState === "Cancelled") await sutartis.connect(vykdytojas).refundClient(id);
      if (finalState === "Resolved") {
        await sutartis.connect(uzsakovas).openDispute(id);
        await sutartis.connect(arbitras).resolveDispute(id, imoka);
      }
      const before = await gautiBusenosKopija(bandymoDuomenys, id);
      await expect(sutartis.connect(vykdytojas).refundClient(id))
        .to.be.revertedWithCustomError(sutartis, "InvalidState");
      expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
    });
  }

  it("po grąžinimo arbitras ir vykdytojas nebegali perskirstyti įmokos", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, imoka } = bandymoDuomenys;
    const id = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await sutartis.connect(uzsakovas).openDispute(id);
    await sutartis.connect(vykdytojas).refundClient(id);
    const before = await gautiBusenosKopija(bandymoDuomenys, id);
    await expect(sutartis.connect(arbitras).resolveDispute(id, imoka))
      .to.be.revertedWithCustomError(sutartis, "InvalidState");
    await expect(sutartis.connect(vykdytojas).claimAfterDeadline(id))
      .to.be.revertedWithCustomError(sutartis, "InvalidState");
    expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
  });

  it("nepaliečia kito to paties vykdytojo darbo", async function () {
    const { sutartis, uzsakovas, vykdytojas, imoka } = bandymoDuomenys;
    const first = await sukurtiDarba(bandymoDuomenys);
    const second = await sukurtiDarba(bandymoDuomenys, { pavadinimas: "Antra paslauga", imoka: imoka * 2n });
    await sutartis.connect(vykdytojas).acceptJob(second.darboId);
    const untouched = await sutartis.getJob(second.darboId);
    await sutartis.connect(vykdytojas).refundClient(first.darboId);
    expect(await sutartis.getJob(second.darboId)).to.deep.equal(untouched);
    expect(await sutartis.totalLocked()).to.equal(imoka * 2n);
    expect(await sutartis.balances(uzsakovas.address)).to.equal(imoka);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(imoka * 3n);
  });
});
