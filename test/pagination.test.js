const { expect } = require("chai");
const { ethers } = require("hardhat");
const { Busena, paruostiBandymoDuomenis, sukurtiDarba, gautiBusenosKopija } = require("./helpers/escrow");

describe("Darbų skaitymas puslapiais", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  it("grąžina tuščią puslapį kai darbų dar nėra", async function () {
    expect(await bandymoDuomenys.sutartis.getJobs(0n, 1n)).to.have.length(0);
    expect(await bandymoDuomenys.sutartis.getJobs(0n, 50n)).to.have.length(0);
  });

  it("atmeta netinkamą puslapio dydį net tuščiame sąraše", async function () {
    for (const puslapioDydis of [0n, 51n, ethers.MaxUint256]) {
      await expect(bandymoDuomenys.sutartis.getJobs(0n, puslapioDydis))
        .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "InvalidPageSize");
    }
  });

  it("grąžina tuščią rezultatą nuo sąrašo pabaigos arba didžiausio offset", async function () {
    await sukurtiDarba(bandymoDuomenys);
    await sukurtiDarba(bandymoDuomenys);
    for (const pradzia of [2n, 3n, ethers.MaxUint256]) {
      expect(await bandymoDuomenys.sutartis.getJobs(pradzia, 50n)).to.have.length(0);
    }
  });

  it("leidžia skaityti po vieną darbą išsaugant visus jo laukus", async function () {
    await sukurtiDarba(bandymoDuomenys, { pavadinimas: "Pirmas darbas", imoka: 10n });
    await sukurtiDarba(bandymoDuomenys, { pavadinimas: "Antras darbas", imoka: 20n });
    for (const darboId of [0n, 1n]) {
      const puslapis = await bandymoDuomenys.sutartis.getJobs(darboId, 1n);
      expect(puslapis).to.have.length(1);
      expect(Array.from(puslapis[0])).to.deep.equal(Array.from(await bandymoDuomenys.sutartis.getJob(darboId)));
    }
  });

  it("grąžina 50 įrašų ir trumpesnį paskutinį puslapį be praleidimų", async function () {
    for (let darboId = 0; darboId < 52; darboId++) {
      await sukurtiDarba(bandymoDuomenys, { pavadinimas: `Darbas ${darboId}`, imoka: BigInt(darboId + 1) });
    }
    const pirmasPuslapis = await bandymoDuomenys.sutartis.getJobs(0n, 50n);
    const paskutinisPuslapis = await bandymoDuomenys.sutartis.getJobs(50n, 50n);
    expect(pirmasPuslapis).to.have.length(50);
    expect(paskutinisPuslapis).to.have.length(2);
    for (const [eilesNumeris, darbas] of [...pirmasPuslapis, ...paskutinisPuslapis].entries()) {
      expect(darbas.title).to.equal(`Darbas ${eilesNumeris}`);
      expect(darbas.amount).to.equal(BigInt(eilesNumeris + 1));
    }
    expect(await bandymoDuomenys.sutartis.getJobs(52n, 50n)).to.have.length(0);
  });

  it("rodo dabartinę būseną ir pateikto darbo maišą", async function () {
    await sukurtiDarba(bandymoDuomenys);
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await bandymoDuomenys.sutartis.connect(bandymoDuomenys.vykdytojas).acceptJob(darboId);
    await bandymoDuomenys.sutartis.connect(bandymoDuomenys.vykdytojas).submitWork(darboId, bandymoDuomenys.rezultatoMaisas);
    const puslapis = await bandymoDuomenys.sutartis.getJobs(0n, 50n);
    expect(puslapis[0].state).to.equal(Busena.Finansuotas);
    expect(puslapis[1].state).to.equal(Busena.Pateiktas);
    expect(puslapis[1].workHash).to.equal(bandymoDuomenys.rezultatoMaisas);
    expect(puslapis[1].reviewDeadline).to.be.greaterThan(0n);
  });

  it("leidžia viešai skaityti nekeičiant darbo ar apskaitos", async function () {
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    const puslapis = await bandymoDuomenys.sutartis.connect(bandymoDuomenys.pasalinis).getJobs(0n, 1n);
    expect(puslapis[0].client).to.equal(bandymoDuomenys.uzsakovas.address);
    expect(puslapis[0].freelancer).to.equal(bandymoDuomenys.vykdytojas.address);
    expect(puslapis[0].arbitrator).to.equal(bandymoDuomenys.arbitras.address);
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  });
});
