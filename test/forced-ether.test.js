const { expect } = require("chai");
const { ethers } = require("hardhat");
const { paruostiBandymoDuomenis, sukurtiDarba, sukurtiIrPateiktiDarba, gautiBusenosKopija } = require("./helpers/escrow");

describe("Papildomas ETH be darbo", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  async function forceEther(imoka) {
    const sender = await ethers.deployContract("ForceEther", [await bandymoDuomenys.sutartis.getAddress()], { value: imoka });
    const receipt = await sender.deploymentTransaction().wait();
    expect(receipt.status).to.equal(1);
  }

  it("priverstinis pervedimas nesukuria darbo ar teisės atsiimti perteklių", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, pasalinis } = bandymoDuomenys;
    await forceEther(13n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(13n);
    expect(await sutartis.jobCount()).to.equal(0n);
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
    for (const account of [uzsakovas, vykdytojas, arbitras, pasalinis]) {
      expect(await sutartis.balances(account.address)).to.equal(0n);
      await expect(sutartis.connect(account).withdraw()).to.be.revertedWithCustomError(sutartis, "NothingToWithdraw");
    }

    const { darboId: id } = await sukurtiDarba(bandymoDuomenys, { imoka: 17n });
    await sutartis.connect(uzsakovas).cancelJob(id);
    await expect(sutartis.connect(uzsakovas).withdraw()).to.changeEtherBalances([sutartis, uzsakovas], [-17n, 17n]);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(13n);
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
    await expect(sutartis.connect(uzsakovas).withdraw()).to.be.revertedWithCustomError(sutartis, "NothingToWithdraw");
  });

  it("ETH perteklius nepakeičia esamų darbų apskaitos ir teisėtų išmokų", async function () {
    const { sutartis, uzsakovas, vykdytojas } = bandymoDuomenys;
    const completedId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await sutartis.connect(uzsakovas).approveWork(completedId);
    const active = await sukurtiDarba(bandymoDuomenys, { imoka: 29n });
    const before = await gautiBusenosKopija(bandymoDuomenys, active.darboId);
    await forceEther(11n);
    const after = await gautiBusenosKopija(bandymoDuomenys, active.darboId);
    expect(after).to.deep.equal({ ...before, sutartiesLikutis: before.sutartiesLikutis + 11n });
    expect(after.sutartiesLikutis).to.be.greaterThan(after.uzrakintosLesos + after.atsiimamosLesos);

    await expect(sutartis.connect(vykdytojas).withdraw())
      .to.changeEtherBalances([sutartis, vykdytojas], [-bandymoDuomenys.imoka, bandymoDuomenys.imoka]);
    expect(await sutartis.totalLocked()).to.equal(29n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(40n);
    await sutartis.connect(uzsakovas).cancelJob(active.darboId);
    await sutartis.connect(uzsakovas).withdraw();
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(11n);
  });
});
