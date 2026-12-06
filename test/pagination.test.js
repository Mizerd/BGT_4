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
    for (const limit of [0n, 51n, ethers.MaxUint256]) {
      await expect(bandymoDuomenys.sutartis.getJobs(0n, limit))
        .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "InvalidPageSize");
    }
  });

  it("grąžina tuščią rezultatą nuo sąrašo pabaigos arba didžiausio offset", async function () {
    await sukurtiDarba(bandymoDuomenys);
    await sukurtiDarba(bandymoDuomenys);
    for (const offset of [2n, 3n, ethers.MaxUint256]) {
      expect(await bandymoDuomenys.sutartis.getJobs(offset, 50n)).to.have.length(0);
    }
  });

  it("leidžia skaityti po vieną darbą išsaugant visus jo laukus", async function () {
    await sukurtiDarba(bandymoDuomenys, { pavadinimas: "Pirmas darbas", imoka: 10n });
    await sukurtiDarba(bandymoDuomenys, { pavadinimas: "Antras darbas", imoka: 20n });
    for (const id of [0n, 1n]) {
      const page = await bandymoDuomenys.sutartis.getJobs(id, 1n);
      expect(page).to.have.length(1);
      expect(Array.from(page[0])).to.deep.equal(Array.from(await bandymoDuomenys.sutartis.getJob(id)));
    }
  });

  it("grąžina 50 įrašų ir trumpesnį paskutinį puslapį be praleidimų", async function () {
    for (let id = 0; id < 52; id++) {
      await sukurtiDarba(bandymoDuomenys, { pavadinimas: `Darbas ${id}`, imoka: BigInt(id + 1) });
    }
    const first = await bandymoDuomenys.sutartis.getJobs(0n, 50n);
    const last = await bandymoDuomenys.sutartis.getJobs(50n, 50n);
    expect(first).to.have.length(50);
    expect(last).to.have.length(2);
    for (const [index, job] of [...first, ...last].entries()) {
      expect(job.title).to.equal(`Darbas ${index}`);
      expect(job.amount).to.equal(BigInt(index + 1));
    }
    expect(await bandymoDuomenys.sutartis.getJobs(52n, 50n)).to.have.length(0);
  });

  it("rodo dabartinę būseną ir pateikto darbo maišą", async function () {
    await sukurtiDarba(bandymoDuomenys);
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    await bandymoDuomenys.sutartis.connect(bandymoDuomenys.vykdytojas).acceptJob(id);
    await bandymoDuomenys.sutartis.connect(bandymoDuomenys.vykdytojas).submitWork(id, bandymoDuomenys.rezultatoMaisas);
    const page = await bandymoDuomenys.sutartis.getJobs(0n, 50n);
    expect(page[0].state).to.equal(Busena.Finansuotas);
    expect(page[1].state).to.equal(Busena.Pateiktas);
    expect(page[1].workHash).to.equal(bandymoDuomenys.rezultatoMaisas);
    expect(page[1].reviewDeadline).to.be.greaterThan(0n);
  });

  it("leidžia viešai skaityti nekeičiant darbo ar apskaitos", async function () {
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    const before = await gautiBusenosKopija(bandymoDuomenys, id);
    const page = await bandymoDuomenys.sutartis.connect(bandymoDuomenys.pasalinis).getJobs(0n, 1n);
    expect(page[0].client).to.equal(bandymoDuomenys.uzsakovas.address);
    expect(page[0].freelancer).to.equal(bandymoDuomenys.vykdytojas.address);
    expect(page[0].arbitrator).to.equal(bandymoDuomenys.arbitras.address);
    expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
  });
});
