const { expect } = require("chai");
const { ethers } = require("hardhat");
const { Busena, paruostiBandymoDuomenis, sukurtiDarba, sukurtiIrPateiktiDarba, nustatytiKitoBlokoLaika, gautiBusenosKopija } = require("./helpers/escrow");

describe("Veiksmų tvarka", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  async function tikrintiAtmetimaBePakeitimu(darboId, veiksmas) {
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await expect(veiksmas()).to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "InvalidState");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  }

  it("neleidžia priimti darbo antrą kartą", async function () {
    const { sutartis, vykdytojas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    await tikrintiAtmetimaBePakeitimu(darboId, () => sutartis.connect(vykdytojas).acceptJob(darboId));
  });

  it("neleidžia pateikti darbo prieš priėmimą", async function () {
    const { sutartis, vykdytojas, rezultatoMaisas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await tikrintiAtmetimaBePakeitimu(darboId, () => sutartis.connect(vykdytojas).submitWork(darboId, rezultatoMaisas));
  });

  it("neleidžia pakeisti jau pateikto darbo maišos", async function () {
    const { sutartis, vykdytojas } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    const kitasRezultatoMaisas = ethers.keccak256(ethers.toUtf8Bytes("Kitas rezultatas"));
    await tikrintiAtmetimaBePakeitimu(darboId, () => sutartis.connect(vykdytojas).submitWork(darboId, kitasRezultatoMaisas));
  });

  it("neleidžia patvirtinti dar nepateikto rezultato", async function () {
    const { sutartis, uzsakovas, vykdytojas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await tikrintiAtmetimaBePakeitimu(darboId, () => sutartis.connect(uzsakovas).approveWork(darboId));
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    await tikrintiAtmetimaBePakeitimu(darboId, () => sutartis.connect(uzsakovas).approveWork(darboId));
  });

  it("neleidžia pradėti ginčo prieš pateikiant rezultatą", async function () {
    const { sutartis, uzsakovas, vykdytojas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await tikrintiAtmetimaBePakeitimu(darboId, () => sutartis.connect(uzsakovas).openDispute(darboId));
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    await tikrintiAtmetimaBePakeitimu(darboId, () => sutartis.connect(vykdytojas).openDispute(darboId));
  });

  it("neleidžia arbitrui skirstyti neginčijamo darbo lėšų", async function () {
    const { sutartis, arbitras, imoka } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await tikrintiAtmetimaBePakeitimu(darboId, () => sutartis.connect(arbitras).resolveDispute(darboId, imoka));
  });

  it("neleidžia pareikalauti atlygio nepateikus rezultato", async function () {
    const { sutartis, vykdytojas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    await tikrintiAtmetimaBePakeitimu(darboId, () => sutartis.connect(vykdytojas).claimAfterDeadline(darboId));
  });

  it("nepriimto darbo grąžinimui reikia atšaukimo", async function () {
    const { sutartis, uzsakovas, pateikimoTerminas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await nustatytiKitoBlokoLaika(pateikimoTerminas + 1n);
    await tikrintiAtmetimaBePakeitimu(darboId, () => sutartis.connect(uzsakovas).refundExpiredJob(darboId));
    await sutartis.connect(uzsakovas).cancelJob(darboId);
    expect((await sutartis.getJob(darboId)).state).to.equal(Busena.Atsauktas);
  });

  it("neleidžia grąžinti įmokos kaip pavėluotos po savalaikio pateikimo", async function () {
    const { sutartis, uzsakovas, pateikimoTerminas } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await nustatytiKitoBlokoLaika(pateikimoTerminas + 1n);
    await tikrintiAtmetimaBePakeitimu(darboId, () => sutartis.connect(uzsakovas).refundExpiredJob(darboId));
  });

  for (const galutineBusena of ["Uzbaigtas", "Atsauktas", "Issprestas"]) {
    it(`būsena ${galutineBusena} nebeleidžia keisti darbo ar perskirstyti įmokos`, async function () {
      const { sutartis, uzsakovas, vykdytojas, arbitras, imoka, rezultatoMaisas } = bandymoDuomenys;
      const { darboId } = await sukurtiDarba(bandymoDuomenys);
      if (galutineBusena === "Atsauktas") {
        await sutartis.connect(uzsakovas).cancelJob(darboId);
      } else {
        await sutartis.connect(vykdytojas).acceptJob(darboId);
        await sutartis.connect(vykdytojas).submitWork(darboId, rezultatoMaisas);
        if (galutineBusena === "Uzbaigtas") {
          await sutartis.connect(uzsakovas).approveWork(darboId);
        } else {
          await sutartis.connect(uzsakovas).openDispute(darboId);
          await sutartis.connect(arbitras).resolveDispute(darboId, imoka / 2n);
        }
      }
      expect((await sutartis.getJob(darboId)).state).to.equal(Busena[galutineBusena]);
      const veiksmai = [
        () => sutartis.connect(vykdytojas).acceptJob(darboId),
        () => sutartis.connect(vykdytojas).submitWork(darboId, rezultatoMaisas),
        () => sutartis.connect(uzsakovas).approveWork(darboId),
        () => sutartis.connect(uzsakovas).cancelJob(darboId),
        () => sutartis.connect(uzsakovas).refundExpiredJob(darboId),
        () => sutartis.connect(vykdytojas).claimAfterDeadline(darboId),
        () => sutartis.connect(uzsakovas).openDispute(darboId),
        () => sutartis.connect(arbitras).resolveDispute(darboId, 0n)
      ];
      for (const veiksmas of veiksmai) await tikrintiAtmetimaBePakeitimu(darboId, veiksmas);
    });
  }
});
