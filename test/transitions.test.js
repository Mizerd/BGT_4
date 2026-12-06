const { expect } = require("chai");
const { ethers } = require("hardhat");
const { Busena, paruostiBandymoDuomenis, sukurtiDarba, sukurtiIrPateiktiDarba, nustatytiKitoBlokoLaika, gautiBusenosKopija } = require("./helpers/escrow");

describe("Veiksmų tvarka", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  async function rejectWithoutChanges(id, action) {
    const before = await gautiBusenosKopija(bandymoDuomenys, id);
    await expect(action()).to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "InvalidState");
    expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
  }

  it("neleidžia priimti darbo antrą kartą", async function () {
    const { sutartis, vykdytojas } = bandymoDuomenys;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(id);
    await rejectWithoutChanges(id, () => sutartis.connect(vykdytojas).acceptJob(id));
  });

  it("neleidžia pateikti darbo prieš priėmimą", async function () {
    const { sutartis, vykdytojas, rezultatoMaisas } = bandymoDuomenys;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    await rejectWithoutChanges(id, () => sutartis.connect(vykdytojas).submitWork(id, rezultatoMaisas));
  });

  it("neleidžia pakeisti jau pateikto darbo maišos", async function () {
    const { sutartis, vykdytojas } = bandymoDuomenys;
    const id = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    const replacement = ethers.keccak256(ethers.toUtf8Bytes("Kitas rezultatas"));
    await rejectWithoutChanges(id, () => sutartis.connect(vykdytojas).submitWork(id, replacement));
  });

  it("neleidžia patvirtinti dar nepateikto rezultato", async function () {
    const { sutartis, uzsakovas, vykdytojas } = bandymoDuomenys;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    await rejectWithoutChanges(id, () => sutartis.connect(uzsakovas).approveWork(id));
    await sutartis.connect(vykdytojas).acceptJob(id);
    await rejectWithoutChanges(id, () => sutartis.connect(uzsakovas).approveWork(id));
  });

  it("neleidžia pradėti ginčo prieš pateikiant rezultatą", async function () {
    const { sutartis, uzsakovas, vykdytojas } = bandymoDuomenys;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    await rejectWithoutChanges(id, () => sutartis.connect(uzsakovas).openDispute(id));
    await sutartis.connect(vykdytojas).acceptJob(id);
    await rejectWithoutChanges(id, () => sutartis.connect(vykdytojas).openDispute(id));
  });

  it("neleidžia arbitrui skirstyti neginčijamo darbo lėšų", async function () {
    const { sutartis, arbitras, imoka } = bandymoDuomenys;
    const id = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await rejectWithoutChanges(id, () => sutartis.connect(arbitras).resolveDispute(id, imoka));
  });

  it("neleidžia pareikalauti atlygio nepateikus rezultato", async function () {
    const { sutartis, vykdytojas } = bandymoDuomenys;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(id);
    await rejectWithoutChanges(id, () => sutartis.connect(vykdytojas).claimAfterDeadline(id));
  });

  it("nepriimto darbo grąžinimui reikia atšaukimo", async function () {
    const { sutartis, uzsakovas, pateikimoTerminas } = bandymoDuomenys;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    await nustatytiKitoBlokoLaika(pateikimoTerminas + 1n);
    await rejectWithoutChanges(id, () => sutartis.connect(uzsakovas).refundExpiredJob(id));
    await sutartis.connect(uzsakovas).cancelJob(id);
    expect((await sutartis.getJob(id)).state).to.equal(Busena.Atsauktas);
  });

  it("neleidžia grąžinti įmokos kaip pavėluotos po savalaikio pateikimo", async function () {
    const { sutartis, uzsakovas, pateikimoTerminas } = bandymoDuomenys;
    const id = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await nustatytiKitoBlokoLaika(pateikimoTerminas + 1n);
    await rejectWithoutChanges(id, () => sutartis.connect(uzsakovas).refundExpiredJob(id));
  });

  for (const finalState of ["Uzbaigtas", "Atsauktas", "Issprestas"]) {
    it(`būsena ${finalState} nebeleidžia keisti darbo ar perskirstyti įmokos`, async function () {
      const { sutartis, uzsakovas, vykdytojas, arbitras, imoka, rezultatoMaisas } = bandymoDuomenys;
      const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
      if (finalState === "Atsauktas") {
        await sutartis.connect(uzsakovas).cancelJob(id);
      } else {
        await sutartis.connect(vykdytojas).acceptJob(id);
        await sutartis.connect(vykdytojas).submitWork(id, rezultatoMaisas);
        if (finalState === "Uzbaigtas") {
          await sutartis.connect(uzsakovas).approveWork(id);
        } else {
          await sutartis.connect(uzsakovas).openDispute(id);
          await sutartis.connect(arbitras).resolveDispute(id, imoka / 2n);
        }
      }
      expect((await sutartis.getJob(id)).state).to.equal(Busena[finalState]);
      const actions = [
        () => sutartis.connect(vykdytojas).acceptJob(id),
        () => sutartis.connect(vykdytojas).submitWork(id, rezultatoMaisas),
        () => sutartis.connect(uzsakovas).approveWork(id),
        () => sutartis.connect(uzsakovas).cancelJob(id),
        () => sutartis.connect(uzsakovas).refundExpiredJob(id),
        () => sutartis.connect(vykdytojas).claimAfterDeadline(id),
        () => sutartis.connect(uzsakovas).openDispute(id),
        () => sutartis.connect(arbitras).resolveDispute(id, 0n)
      ];
      for (const action of actions) await rejectWithoutChanges(id, action);
    });
  }
});
