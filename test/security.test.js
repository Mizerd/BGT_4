const { expect } = require("chai");
const { ethers } = require("hardhat");
const { Busena, paruostiBandymoDuomenis, sukurtiDarba, sukurtiIrPateiktiDarba, gautiBusenosKopija } = require("./helpers/escrow");

describe("Lėšų gavėjo elgsena", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  async function creditedReceiver(imoka = 17n) {
    const { sutartis, uzsakovas, arbitras, pateikimoTerminas, perziurosLaikotarpis, rezultatoMaisas } = bandymoDuomenys;
    const receiver = await ethers.deployContract("EscrowReceiver", [await sutartis.getAddress()]);
    await receiver.waitForDeployment();
    const id = await sutartis.jobCount();
    await sutartis.connect(uzsakovas).createJob(
      await receiver.getAddress(), arbitras.address, "Sutarties gavėjas", pateikimoTerminas,
      perziurosLaikotarpis, { value: imoka }
    );
    await receiver.acceptJob(id);
    await receiver.submitWork(id, rezultatoMaisas);
    await sutartis.connect(uzsakovas).approveWork(id);
    return { receiver, id, imoka };
  }

  async function refundableReceiver() {
    const { sutartis, vykdytojas, arbitras, pateikimoTerminas } = bandymoDuomenys;
    const receiver = await ethers.deployContract("EscrowReceiver", [await sutartis.getAddress()]);
    await receiver.waitForDeployment();
    const id = await sutartis.jobCount();
    await receiver.createJob(vykdytojas.address, arbitras.address, pateikimoTerminas, { value: 17n });
    await receiver.cancelJob(id);
    return receiver;
  }

  it("atmetus ETH išsaugo gavėjo kreditą ir visą apskaitą", async function () {
    const { sutartis } = bandymoDuomenys;
    const { receiver, id, imoka } = await creditedReceiver();
    await receiver.configure(true, "0x", false);
    const before = await gautiBusenosKopija(bandymoDuomenys, id);
    await expect(receiver.withdraw()).to.be.revertedWithCustomError(sutartis, "TransferFailed");
    expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
    expect(await sutartis.balances(await receiver.getAddress())).to.equal(imoka);
    expect(await receiver.received()).to.equal(0n);
  });

  it("gavėjo atsisakymas neužblokuoja kitų mokėjimų ar pakartotinio bandymo", async function () {
    const { sutartis, uzsakovas, vykdytojas } = bandymoDuomenys;
    const { receiver, imoka } = await creditedReceiver();
    const honestId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await sutartis.connect(uzsakovas).approveWork(honestId);
    await receiver.configure(true, "0x", false);
    await expect(receiver.withdraw()).to.be.revertedWithCustomError(sutartis, "TransferFailed");

    await expect(sutartis.connect(vykdytojas).withdraw())
      .to.changeEtherBalances([sutartis, vykdytojas], [-bandymoDuomenys.imoka, bandymoDuomenys.imoka]);
    await receiver.configure(false, "0x", false);
    await expect(receiver.withdraw()).to.changeEtherBalances([sutartis, receiver], [-imoka, imoka]);
    expect(await receiver.received()).to.equal(imoka);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(0n);
  });

  it("pakartotinis atsiėmimas atgalinio kvietimo metu neišmoka lėšų antrą kartą", async function () {
    const { sutartis } = bandymoDuomenys;
    const { receiver, imoka } = await creditedReceiver();
    const active = await sukurtiDarba(bandymoDuomenys, { imoka: 29n });
    const activeBefore = Array.from(await sutartis.getJob(active.darboId));
    await receiver.configure(false, sutartis.interface.encodeFunctionData("withdraw"), false);
    await expect(receiver.withdraw()).to.changeEtherBalances([sutartis, receiver], [-imoka, imoka]);

    expect(await receiver.callbackAttempted()).to.equal(true);
    expect(await receiver.callbackSucceeded()).to.equal(false);
    expect(await receiver.callbackResult()).to.equal(sutartis.interface.encodeErrorResult("ReentrantCall"));
    expect(await receiver.observedCredit()).to.equal(0n);
    expect(await receiver.observedWithdrawable()).to.equal(0n);
    expect(await receiver.observedLocked()).to.equal(29n);
    expect(await receiver.received()).to.equal(imoka);
    expect(await sutartis.balances(await receiver.getAddress())).to.equal(0n);
    expect(await sutartis.totalLocked()).to.equal(29n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(29n);
    expect(Array.from(await sutartis.getJob(active.darboId))).to.deep.equal(activeBefore);
  });

  it("gavėjui perdavus pakartotinio kvietimo klaidą grąžina visą kreditą", async function () {
    const { sutartis } = bandymoDuomenys;
    const { receiver, id, imoka } = await creditedReceiver();
    await receiver.configure(false, sutartis.interface.encodeFunctionData("withdraw"), true);
    const before = await gautiBusenosKopija(bandymoDuomenys, id);
    await expect(receiver.withdraw()).to.be.revertedWithCustomError(sutartis, "TransferFailed");
    expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
    expect(await sutartis.balances(await receiver.getAddress())).to.equal(imoka);
    expect(await receiver.received()).to.equal(0n);
    expect(await receiver.callbackAttempted()).to.equal(false);

    await receiver.configure(false, "0x", false);
    await expect(receiver.withdraw()).to.changeEtherBalances([sutartis, receiver], [-imoka, imoka]);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
  });

  it("atgalinis kvietimas nesuteikia teisių patvirtinti svetimą darbą", async function () {
    const { sutartis, uzsakovas, vykdytojas } = bandymoDuomenys;
    const { receiver, imoka } = await creditedReceiver();
    const otherId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    const otherBefore = Array.from(await sutartis.getJob(otherId));
    await receiver.configure(false, sutartis.interface.encodeFunctionData("approveWork", [otherId]), false);
    await receiver.withdraw();

    expect(await receiver.callbackSucceeded()).to.equal(false);
    expect(await receiver.callbackResult()).to.equal(sutartis.interface.encodeErrorResult("Unauthorized"));
    expect(await receiver.received()).to.equal(imoka);
    expect(Array.from(await sutartis.getJob(otherId))).to.deep.equal(otherBefore);
    expect(await sutartis.totalLocked()).to.equal(bandymoDuomenys.imoka);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
    await sutartis.connect(uzsakovas).approveWork(otherId);
    await sutartis.connect(vykdytojas).withdraw();
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(0n);
  });

  it("atsiėmimo metu priskirtas naujas kreditas išlieka kitam atsiėmimui", async function () {
    const { sutartis, vykdytojas, arbitras, pateikimoTerminas } = bandymoDuomenys;
    const receiver = await refundableReceiver();
    const otherId = await sutartis.jobCount();
    await receiver.createJob(vykdytojas.address, arbitras.address, pateikimoTerminas, { value: 31n });
    await receiver.configure(false, sutartis.interface.encodeFunctionData("cancelJob", [otherId]), false);
    await expect(receiver.withdraw()).to.changeEtherBalances([sutartis, receiver], [-17n, 17n]);

    expect(await receiver.callbackSucceeded()).to.equal(true);
    expect((await sutartis.getJob(otherId)).state).to.equal(Busena.Atsauktas);
    expect(await sutartis.balances(await receiver.getAddress())).to.equal(31n);
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(31n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(31n);
    await receiver.configure(false, "0x", false);
    await receiver.withdraw();
    expect(await receiver.received()).to.equal(48n);
    expect(await sutartis.balances(await receiver.getAddress())).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
  });

  it("teisėtas atgalinis patvirtinimas išsaugo kito gavėjo mokėjimą", async function () {
    const { sutartis, vykdytojas, arbitras, pateikimoTerminas, rezultatoMaisas } = bandymoDuomenys;
    const receiver = await refundableReceiver();
    const otherId = await sutartis.jobCount();
    await receiver.createJob(vykdytojas.address, arbitras.address, pateikimoTerminas, { value: 31n });
    await sutartis.connect(vykdytojas).acceptJob(otherId);
    await sutartis.connect(vykdytojas).submitWork(otherId, rezultatoMaisas);
    await receiver.configure(false, sutartis.interface.encodeFunctionData("approveWork", [otherId]), false);
    await receiver.withdraw();

    expect(await receiver.callbackSucceeded()).to.equal(true);
    expect(await receiver.received()).to.equal(17n);
    expect((await sutartis.getJob(otherId)).state).to.equal(Busena.Uzbaigtas);
    expect(await sutartis.balances(await receiver.getAddress())).to.equal(0n);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(31n);
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(31n);
    await expect(sutartis.connect(vykdytojas).withdraw())
      .to.changeEtherBalances([sutartis, vykdytojas], [-31n, 31n]);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(0n);
  });
});
