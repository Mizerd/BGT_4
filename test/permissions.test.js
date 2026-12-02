const { expect } = require("chai");
const { ethers } = require("hardhat");
const { paruostiBandymoDuomenis, sukurtiDarba, sukurtiIrPateiktiDarba, gautiBusenosKopija } = require("./helpers/escrow");

describe("Dalyvių teisės", function () {
  let bandymoDuomenys;
  beforeEach(async function () {
    bandymoDuomenys = await paruostiBandymoDuomenis();
  });

  async function tikrintiAtmetimaBePakeitimu(darboId, veiksmas, laukiamaKlaida = "Unauthorized") {
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await expect(veiksmas()).to.be.revertedWithCustomError(bandymoDuomenys.sutartis, laukiamaKlaida);
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  }

  it("reikalauja skirtingų nenulinių dalyvių adresų", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, imoka, pateikimoTerminas, perziurosLaikotarpis, pavadinimas } = bandymoDuomenys;
    for (const [vykdytojoAdresas, arbitroAdresas] of [
      [ethers.ZeroAddress, arbitras.address],
      [vykdytojas.address, ethers.ZeroAddress],
      [uzsakovas.address, arbitras.address],
      [vykdytojas.address, uzsakovas.address],
      [vykdytojas.address, vykdytojas.address]
    ]) {
      await expect(sutartis.connect(uzsakovas).createJob(
        vykdytojoAdresas, arbitroAdresas, pavadinimas, pateikimoTerminas, perziurosLaikotarpis, { value: imoka }
      )).to.be.revertedWithCustomError(sutartis, "InvalidParticipants");
    }
    expect(await sutartis.jobCount()).to.equal(0n);
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(0n);
  });

  it("pašalinis asmuo negali priimti darbo", async function () {
    const { sutartis, pasalinis } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await tikrintiAtmetimaBePakeitimu(darboId, () => sutartis.connect(pasalinis).acceptJob(darboId));
  });

  it("pašalinis asmuo negali pateikti darbo", async function () {
    const { sutartis, vykdytojas, pasalinis, rezultatoMaisas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    await tikrintiAtmetimaBePakeitimu(darboId, () => sutartis.connect(pasalinis).submitWork(darboId, rezultatoMaisas));
  });

  it("pašalinis asmuo negali patvirtinti atlygio", async function () {
    const { sutartis, pasalinis } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await tikrintiAtmetimaBePakeitimu(darboId, () => sutartis.connect(pasalinis).approveWork(darboId));
  });

  it("ginčą gali išspręsti tik paskirtas arbitras", async function () {
    const { sutartis, uzsakovas, vykdytojas, pasalinis, imoka } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await sutartis.connect(uzsakovas).openDispute(darboId);
    for (const paskyra of [uzsakovas, vykdytojas, pasalinis]) {
      await tikrintiAtmetimaBePakeitimu(darboId, () => sutartis.connect(paskyra).resolveDispute(darboId, imoka));
    }
  });

  it("pašalinis asmuo negali atsiimti kito dalyvio atlygio", async function () {
    const { sutartis, uzsakovas, pasalinis } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await sutartis.connect(uzsakovas).approveWork(darboId);
    await tikrintiAtmetimaBePakeitimu(darboId, () => sutartis.connect(pasalinis).withdraw(), "NothingToWithdraw");
  });
});
