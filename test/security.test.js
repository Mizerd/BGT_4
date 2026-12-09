const { expect } = require("chai");
const { ethers } = require("hardhat");
const { Busena, paruostiBandymoDuomenis, sukurtiDarba, sukurtiIrPateiktiDarba, gautiBusenosKopija } = require("./helpers/escrow");

describe("Lėšų gavėjo elgsena", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  async function paruostiGavejaSuAtlygiu(imoka = 17n) {
    const { sutartis, uzsakovas, arbitras, pateikimoTerminas, perziurosLaikotarpis, rezultatoMaisas } = bandymoDuomenys;
    const gavejas = await ethers.deployContract("EscrowReceiver", [await sutartis.getAddress()]);
    await gavejas.waitForDeployment();
    const darboId = await sutartis.jobCount();
    await sutartis.connect(uzsakovas).createJob(
      await gavejas.getAddress(), arbitras.address, "Sutarties gavėjas", pateikimoTerminas,
      perziurosLaikotarpis, { value: imoka }
    );
    await gavejas.acceptJob(darboId);
    await gavejas.submitWork(darboId, rezultatoMaisas);
    await sutartis.connect(uzsakovas).approveWork(darboId);
    return { gavejas, darboId, imoka };
  }

  async function paruostiGavejaSuGrazintinaImoka() {
    const { sutartis, vykdytojas, arbitras, pateikimoTerminas } = bandymoDuomenys;
    const gavejas = await ethers.deployContract("EscrowReceiver", [await sutartis.getAddress()]);
    await gavejas.waitForDeployment();
    const darboId = await sutartis.jobCount();
    await gavejas.createJob(vykdytojas.address, arbitras.address, pateikimoTerminas, { value: 17n });
    await gavejas.cancelJob(darboId);
    return gavejas;
  }

  it("atmetus ETH išsaugo gavėjo kreditą ir visą apskaitą", async function () {
    const { sutartis } = bandymoDuomenys;
    const { gavejas, darboId, imoka } = await paruostiGavejaSuAtlygiu();
    await gavejas.configure(true, "0x", false);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await expect(gavejas.withdraw()).to.be.revertedWithCustomError(sutartis, "TransferFailed");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
    expect(await sutartis.balances(await gavejas.getAddress())).to.equal(imoka);
    expect(await gavejas.received()).to.equal(0n);
  });

  it("gavėjo atsisakymas neužblokuoja kitų mokėjimų ar pakartotinio bandymo", async function () {
    const { sutartis, uzsakovas, vykdytojas } = bandymoDuomenys;
    const { gavejas, imoka } = await paruostiGavejaSuAtlygiu();
    const saziningoDarboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await sutartis.connect(uzsakovas).approveWork(saziningoDarboId);
    await gavejas.configure(true, "0x", false);
    await expect(gavejas.withdraw()).to.be.revertedWithCustomError(sutartis, "TransferFailed");

    await expect(sutartis.connect(vykdytojas).withdraw())
      .to.changeEtherBalances([sutartis, vykdytojas], [-bandymoDuomenys.imoka, bandymoDuomenys.imoka]);
    await gavejas.configure(false, "0x", false);
    await expect(gavejas.withdraw()).to.changeEtherBalances([sutartis, gavejas], [-imoka, imoka]);
    expect(await gavejas.received()).to.equal(imoka);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(0n);
  });

  it("pakartotinis atsiėmimas atgalinio kvietimo metu neišmoka lėšų antrą kartą", async function () {
    const { sutartis } = bandymoDuomenys;
    const { gavejas, imoka } = await paruostiGavejaSuAtlygiu();
    const aktyvusDarbas = await sukurtiDarba(bandymoDuomenys, { imoka: 29n });
    const aktyvusDarbasPries = Array.from(await sutartis.getJob(aktyvusDarbas.darboId));
    await gavejas.configure(false, sutartis.interface.encodeFunctionData("withdraw"), false);
    await expect(gavejas.withdraw()).to.changeEtherBalances([sutartis, gavejas], [-imoka, imoka]);

    expect(await gavejas.callbackAttempted()).to.equal(true);
    expect(await gavejas.callbackSucceeded()).to.equal(false);
    expect(await gavejas.callbackResult()).to.equal(sutartis.interface.encodeErrorResult("ReentrantCall"));
    expect(await gavejas.observedCredit()).to.equal(0n);
    expect(await gavejas.observedWithdrawable()).to.equal(0n);
    expect(await gavejas.observedLocked()).to.equal(29n);
    expect(await gavejas.received()).to.equal(imoka);
    expect(await sutartis.balances(await gavejas.getAddress())).to.equal(0n);
    expect(await sutartis.totalLocked()).to.equal(29n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(29n);
    expect(Array.from(await sutartis.getJob(aktyvusDarbas.darboId))).to.deep.equal(aktyvusDarbasPries);
  });

  it("gavėjui perdavus pakartotinio kvietimo klaidą grąžina visą kreditą", async function () {
    const { sutartis } = bandymoDuomenys;
    const { gavejas, darboId, imoka } = await paruostiGavejaSuAtlygiu();
    await gavejas.configure(false, sutartis.interface.encodeFunctionData("withdraw"), true);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await expect(gavejas.withdraw()).to.be.revertedWithCustomError(sutartis, "TransferFailed");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
    expect(await sutartis.balances(await gavejas.getAddress())).to.equal(imoka);
    expect(await gavejas.received()).to.equal(0n);
    expect(await gavejas.callbackAttempted()).to.equal(false);

    await gavejas.configure(false, "0x", false);
    await expect(gavejas.withdraw()).to.changeEtherBalances([sutartis, gavejas], [-imoka, imoka]);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
  });

  it("atgalinis kvietimas nesuteikia teisių patvirtinti svetimą darbą", async function () {
    const { sutartis, uzsakovas, vykdytojas } = bandymoDuomenys;
    const { gavejas, imoka } = await paruostiGavejaSuAtlygiu();
    const kitoDarboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    const kitasDarbasPries = Array.from(await sutartis.getJob(kitoDarboId));
    await gavejas.configure(false, sutartis.interface.encodeFunctionData("approveWork", [kitoDarboId]), false);
    await gavejas.withdraw();

    expect(await gavejas.callbackSucceeded()).to.equal(false);
    expect(await gavejas.callbackResult()).to.equal(sutartis.interface.encodeErrorResult("Unauthorized"));
    expect(await gavejas.received()).to.equal(imoka);
    expect(Array.from(await sutartis.getJob(kitoDarboId))).to.deep.equal(kitasDarbasPries);
    expect(await sutartis.totalLocked()).to.equal(bandymoDuomenys.imoka);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
    await sutartis.connect(uzsakovas).approveWork(kitoDarboId);
    await sutartis.connect(vykdytojas).withdraw();
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(0n);
  });

  it("atsiėmimo metu priskirtas naujas kreditas išlieka kitam atsiėmimui", async function () {
    const { sutartis, vykdytojas, arbitras, pateikimoTerminas } = bandymoDuomenys;
    const gavejas = await paruostiGavejaSuGrazintinaImoka();
    const kitoDarboId = await sutartis.jobCount();
    await gavejas.createJob(vykdytojas.address, arbitras.address, pateikimoTerminas, { value: 31n });
    await gavejas.configure(false, sutartis.interface.encodeFunctionData("cancelJob", [kitoDarboId]), false);
    await expect(gavejas.withdraw()).to.changeEtherBalances([sutartis, gavejas], [-17n, 17n]);

    expect(await gavejas.callbackSucceeded()).to.equal(true);
    expect((await sutartis.getJob(kitoDarboId)).state).to.equal(Busena.Atsauktas);
    expect(await sutartis.balances(await gavejas.getAddress())).to.equal(31n);
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(31n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(31n);
    await gavejas.configure(false, "0x", false);
    await gavejas.withdraw();
    expect(await gavejas.received()).to.equal(48n);
    expect(await sutartis.balances(await gavejas.getAddress())).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
  });

  it("teisėtas atgalinis patvirtinimas išsaugo kito gavėjo mokėjimą", async function () {
    const { sutartis, vykdytojas, arbitras, pateikimoTerminas, rezultatoMaisas } = bandymoDuomenys;
    const gavejas = await paruostiGavejaSuGrazintinaImoka();
    const kitoDarboId = await sutartis.jobCount();
    await gavejas.createJob(vykdytojas.address, arbitras.address, pateikimoTerminas, { value: 31n });
    await sutartis.connect(vykdytojas).acceptJob(kitoDarboId);
    await sutartis.connect(vykdytojas).submitWork(kitoDarboId, rezultatoMaisas);
    await gavejas.configure(false, sutartis.interface.encodeFunctionData("approveWork", [kitoDarboId]), false);
    await gavejas.withdraw();

    expect(await gavejas.callbackSucceeded()).to.equal(true);
    expect(await gavejas.received()).to.equal(17n);
    expect((await sutartis.getJob(kitoDarboId)).state).to.equal(Busena.Uzbaigtas);
    expect(await sutartis.balances(await gavejas.getAddress())).to.equal(0n);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(31n);
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(31n);
    await expect(sutartis.connect(vykdytojas).withdraw())
      .to.changeEtherBalances([sutartis, vykdytojas], [-31n, 31n]);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(0n);
  });
});
