const { expect } = require("chai");
const { ethers } = require("hardhat");
const { paruostiBandymoDuomenis, sukurtiDarba, sukurtiIrPateiktiDarba, gautiBusenosKopija } = require("./helpers/escrow");

describe("Papildomas ETH be darbo", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  async function priverstinaiPervestiEther(imoka) {
    const siuntejas = await ethers.deployContract("ForceEther", [await bandymoDuomenys.sutartis.getAddress()], { value: imoka });
    const kvitas = await siuntejas.deploymentTransaction().wait();
    expect(kvitas.status).to.equal(1);
  }

  it("priverstinis pervedimas nesukuria darbo ar teisės atsiimti perteklių", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, pasalinis } = bandymoDuomenys;
    await priverstinaiPervestiEther(13n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(13n);
    expect(await sutartis.jobCount()).to.equal(0n);
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
    for (const paskyra of [uzsakovas, vykdytojas, arbitras, pasalinis]) {
      expect(await sutartis.balances(paskyra.address)).to.equal(0n);
      await expect(sutartis.connect(paskyra).withdraw()).to.be.revertedWithCustomError(sutartis, "NothingToWithdraw");
    }

    const { darboId } = await sukurtiDarba(bandymoDuomenys, { imoka: 17n });
    await sutartis.connect(uzsakovas).cancelJob(darboId);
    await expect(sutartis.connect(uzsakovas).withdraw()).to.changeEtherBalances([sutartis, uzsakovas], [-17n, 17n]);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(13n);
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
    await expect(sutartis.connect(uzsakovas).withdraw()).to.be.revertedWithCustomError(sutartis, "NothingToWithdraw");
  });

  it("ETH perteklius nepakeičia esamų darbų apskaitos ir teisėtų išmokų", async function () {
    const { sutartis, uzsakovas, vykdytojas } = bandymoDuomenys;
    const uzbaigtoDarboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await sutartis.connect(uzsakovas).approveWork(uzbaigtoDarboId);
    const aktyvusDarbas = await sukurtiDarba(bandymoDuomenys, { imoka: 29n });
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, aktyvusDarbas.darboId);
    await priverstinaiPervestiEther(11n);
    const busenaPo = await gautiBusenosKopija(bandymoDuomenys, aktyvusDarbas.darboId);
    expect(busenaPo).to.deep.equal({ ...busenaPries, sutartiesLikutis: busenaPries.sutartiesLikutis + 11n });
    expect(busenaPo.sutartiesLikutis).to.be.greaterThan(busenaPo.uzrakintosLesos + busenaPo.atsiimamosLesos);

    await expect(sutartis.connect(vykdytojas).withdraw())
      .to.changeEtherBalances([sutartis, vykdytojas], [-bandymoDuomenys.imoka, bandymoDuomenys.imoka]);
    expect(await sutartis.totalLocked()).to.equal(29n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(40n);
    await sutartis.connect(uzsakovas).cancelJob(aktyvusDarbas.darboId);
    await sutartis.connect(uzsakovas).withdraw();
    expect(await sutartis.totalLocked()).to.equal(0n);
    expect(await sutartis.totalWithdrawable()).to.equal(0n);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(11n);
  });
});
