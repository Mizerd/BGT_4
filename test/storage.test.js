const { expect } = require("chai");
const { ethers, network } = require("hardhat");
const { Busena, paruostiBandymoDuomenis, sukurtiDarba, sukurtiIrPateiktiDarba, nustatytiKitoBlokoLaika, gautiBusenosKopija } = require("./helpers/escrow");

describe("Saugomų laukų ribos", function () {
  let bandymoDuomenys;
  const didziausiaImoka = (1n << 96n) - 1n;

  beforeEach(async function () {
    bandymoDuomenys = await paruostiBandymoDuomenis();
    await network.provider.send("hardhat_setBalance", [
      bandymoDuomenys.uzsakovas.address, ethers.toQuantity(1n << 100n)
    ]);
  });

  it("atmeta įmoką, viršijančią 96 bitų ribą", async function () {
    const { sutartis } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await expect(sukurtiDarba(bandymoDuomenys, { imoka: didziausiaImoka + 1n }))
      .to.be.revertedWithCustomError(sutartis, "InvalidAmount");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  });

  it("išsaugo ir išmoka didžiausią leistiną įmoką", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras } = bandymoDuomenys;
    bandymoDuomenys.imoka = didziausiaImoka;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await sutartis.connect(uzsakovas).openDispute(darboId);
    await sutartis.connect(arbitras).resolveDispute(darboId, didziausiaImoka - 1n);
    expect((await sutartis.getJob(darboId)).amount).to.equal(didziausiaImoka);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(didziausiaImoka - 1n);
    expect(await sutartis.balances(uzsakovas.address)).to.equal(1n);
    await expect(sutartis.connect(vykdytojas).withdraw())
      .to.changeEtherBalances([sutartis, vykdytojas], [-(didziausiaImoka - 1n), didziausiaImoka - 1n]);
  });

  it("išsaugo visus terminus ir būsenas tiksliomis reikšmėmis", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, rezultatoMaisas } = bandymoDuomenys;
    const dabartinisLaikas = BigInt((await ethers.provider.getBlock("latest")).timestamp);
    const pateikimoTerminas = dabartinisLaikas + 365n * 24n * 3600n;
    const perziurosLaikotarpis = 30n * 24n * 3600n;
    const { darboId } = await sukurtiDarba(bandymoDuomenys, { pateikimoTerminas, perziurosLaikotarpis });
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    await nustatytiKitoBlokoLaika(pateikimoTerminas);
    await sutartis.connect(vykdytojas).submitWork(darboId, rezultatoMaisas);
    await sutartis.connect(uzsakovas).openDispute(darboId);

    const darbas = await sutartis.getJob(darboId);
    expect(darbas.client).to.equal(uzsakovas.address);
    expect(darbas.freelancer).to.equal(vykdytojas.address);
    expect(darbas.arbitrator).to.equal(arbitras.address);
    expect(darbas.amount).to.equal(bandymoDuomenys.imoka);
    expect(darbas.deliveryDeadline).to.equal(pateikimoTerminas);
    expect(darbas.reviewPeriod).to.equal(perziurosLaikotarpis);
    expect(darbas.reviewDeadline).to.equal(pateikimoTerminas + perziurosLaikotarpis);
    expect(darbas.disputeDeadline).to.equal(pateikimoTerminas + 1n + 7n * 24n * 3600n);
    expect(darbas.workHash).to.equal(rezultatoMaisas);
    expect(darbas.state).to.equal(Busena.Gincijamas);
  });

  it("createJob užpildo 4 iš 6 darbo saugyklos lizdų", async function () {
    const { sutartis } = bandymoDuomenys;
    const sutartiesAdresas = await sutartis.getAddress();
    const ilgasPavadinimas = "a".repeat(120);
    await sukurtiDarba(bandymoDuomenys);
    await sukurtiDarba(bandymoDuomenys, { pavadinimas: ilgasPavadinimas });

    // darbai yra 0 lizde, todėl darbo įrašas prasideda keccak256(darboId, 0).
    async function skaitytiLizda(lizdas) {
      const reiksme = await ethers.provider.getStorage(sutartiesAdresas, lizdas);
      return BigInt(reiksme);
    }
    function gautiDarboPradzia(darboId) {
      const koduotiDuomenys = ethers.AbiCoder.defaultAbiCoder().encode(["uint256", "uint256"], [darboId, 0]);
      return BigInt(ethers.keccak256(koduotiDuomenys));
    }

    for (const darboId of [0n, 1n]) {
      const pradzia = gautiDarboPradzia(darboId);
      const uzpildyti = [];
      for (let i = 0n; i < 6n; i++) {
        uzpildyti.push(await skaitytiLizda(pradzia + i) !== 0n);
      }
      expect(uzpildyti).to.deep.equal([true, true, true, false, false, true]);
    }

    // Trumpas pavadinimas telpa 5 lizde, o 120 baitų pavadinimas – 4 atskiruose lizduose.
    const ilgoPavadinimoLizdas = gautiDarboPradzia(1n) + 5n;
    expect(await skaitytiLizda(ilgoPavadinimoLizdas)).to.equal(120n * 2n + 1n);
    const duomenuPradzia = BigInt(ethers.keccak256(ethers.toBeHex(ilgoPavadinimoLizdas, 32)));
    for (let i = 0n; i < 4n; i++) {
      expect(await skaitytiLizda(duomenuPradzia + i)).to.not.equal(0n);
    }
    expect(await skaitytiLizda(duomenuPradzia + 4n)).to.equal(0n);
  });
});
