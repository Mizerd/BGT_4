const { expect } = require("chai");
const { ethers } = require("hardhat");
const { paruostiBandymoDuomenis, sukurtiDarba, nustatytiKitoBlokoLaika, gautiBusenosKopija } = require("./helpers/escrow");

describe("Kelių darbų apskaita", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  async function tikrintiBendraApskaita(uzrakintosLesos, atsiimamosLesos) {
    const { sutartis, uzsakovas, vykdytojas, arbitras, pasalinis } = bandymoDuomenys;
    expect(await sutartis.totalLocked()).to.equal(uzrakintosLesos);
    expect(await sutartis.totalWithdrawable()).to.equal(atsiimamosLesos);
    let kredituSuma = 0n;
    for (const paskyra of [uzsakovas, vykdytojas, arbitras, pasalinis]) {
      kredituSuma += await sutartis.balances(paskyra.address);
    }
    expect(kredituSuma).to.equal(atsiimamosLesos);
    expect(await ethers.provider.getBalance(await sutartis.getAddress())).to.equal(uzrakintosLesos + atsiimamosLesos);
  }

  it("atsiėmimai nepaliečia kito darbo įmokos", async function () {
    const { sutartis, uzsakovas, vykdytojas, rezultatoMaisas } = bandymoDuomenys;
    const pirmasDarbas = await sukurtiDarba(bandymoDuomenys, { imoka: 17n });
    const aktyvusDarbas = await sukurtiDarba(bandymoDuomenys, { imoka: 29n });
    const atsauktasDarbas = await sukurtiDarba(bandymoDuomenys, { imoka: 43n });
    await sutartis.connect(vykdytojas).acceptJob(aktyvusDarbas.darboId);
    const aktyvusDarbasPries = Array.from(await sutartis.getJob(aktyvusDarbas.darboId));
    await tikrintiBendraApskaita(89n, 0n);

    await sutartis.connect(vykdytojas).acceptJob(pirmasDarbas.darboId);
    await sutartis.connect(vykdytojas).submitWork(pirmasDarbas.darboId, rezultatoMaisas);
    await sutartis.connect(uzsakovas).approveWork(pirmasDarbas.darboId);
    await sutartis.connect(uzsakovas).cancelJob(atsauktasDarbas.darboId);
    await tikrintiBendraApskaita(29n, 60n);

    await expect(sutartis.connect(uzsakovas).withdraw())
      .to.changeEtherBalances([sutartis, uzsakovas], [-43n, 43n]);
    await tikrintiBendraApskaita(29n, 17n);
    await expect(sutartis.connect(vykdytojas).withdraw())
      .to.changeEtherBalances([sutartis, vykdytojas], [-17n, 17n]);
    await tikrintiBendraApskaita(29n, 0n);
    expect(Array.from(await sutartis.getJob(aktyvusDarbas.darboId))).to.deep.equal(aktyvusDarbasPries);
  });

  it("sudeda to paties adreso grąžą ir kito darbo atlygį", async function () {
    const { sutartis, uzsakovas, vykdytojas, rezultatoMaisas } = bandymoDuomenys;
    const atsauktasDarbas = await sukurtiDarba(bandymoDuomenys, { imoka: 41n });
    const uzbaigtasDarbas = await sukurtiDarba(bandymoDuomenys, {
      uzsakovas: vykdytojas, vykdytojas: uzsakovas, imoka: 73n
    });
    await sutartis.connect(uzsakovas).cancelJob(atsauktasDarbas.darboId);
    await sutartis.connect(uzsakovas).acceptJob(uzbaigtasDarbas.darboId);
    await sutartis.connect(uzsakovas).submitWork(uzbaigtasDarbas.darboId, rezultatoMaisas);
    await sutartis.connect(vykdytojas).approveWork(uzbaigtasDarbas.darboId);

    expect(await sutartis.balances(uzsakovas.address)).to.equal(114n);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(0n);
    await tikrintiBendraApskaita(0n, 114n);
    await expect(sutartis.connect(uzsakovas).withdraw())
      .to.changeEtherBalances([sutartis, uzsakovas], [-114n, 114n]);
    await tikrintiBendraApskaita(0n, 0n);
  });

  it("arbitras gali skirti visą vieno wei įmoką bet kuriai šaliai", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, rezultatoMaisas } = bandymoDuomenys;
    for (const vykdytojoDalis of [0n, 1n]) {
      const { darboId } = await sukurtiDarba(bandymoDuomenys, { imoka: 1n });
      await sutartis.connect(vykdytojas).acceptJob(darboId);
      await sutartis.connect(vykdytojas).submitWork(darboId, rezultatoMaisas);
      await sutartis.connect(uzsakovas).openDispute(darboId);
      await sutartis.connect(arbitras).resolveDispute(darboId, vykdytojoDalis);
    }
    expect(await sutartis.balances(uzsakovas.address)).to.equal(1n);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(1n);
    expect(await sutartis.balances(arbitras.address)).to.equal(0n);
    await tikrintiBendraApskaita(0n, 2n);
    await sutartis.connect(uzsakovas).withdraw();
    await sutartis.connect(vykdytojas).withdraw();
    await tikrintiBendraApskaita(0n, 0n);
  });

  it("atskirai išmoka pavėluoto darbo grąžą ir neperžiūrėto darbo atlygį", async function () {
    const { sutartis, uzsakovas, vykdytojas, pateikimoTerminas, rezultatoMaisas } = bandymoDuomenys;
    const veluojantisDarbas = await sukurtiDarba(bandymoDuomenys, { imoka: 13n });
    const pateiktasDarbas = await sukurtiDarba(bandymoDuomenys, { imoka: 19n });
    await sutartis.connect(vykdytojas).acceptJob(veluojantisDarbas.darboId);
    await sutartis.connect(vykdytojas).acceptJob(pateiktasDarbas.darboId);
    await sutartis.connect(vykdytojas).submitWork(pateiktasDarbas.darboId, rezultatoMaisas);
    await nustatytiKitoBlokoLaika(pateikimoTerminas + 1n);
    await sutartis.connect(vykdytojas).claimAfterDeadline(pateiktasDarbas.darboId);
    await tikrintiBendraApskaita(13n, 19n);
    await sutartis.connect(uzsakovas).refundExpiredJob(veluojantisDarbas.darboId);
    await tikrintiBendraApskaita(0n, 32n);
    expect(await sutartis.balances(uzsakovas.address)).to.equal(13n);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(19n);
    await sutartis.connect(vykdytojas).withdraw();
    await sutartis.connect(uzsakovas).withdraw();
    await tikrintiBendraApskaita(0n, 0n);
  });

  it("atmeta tiesioginį ETH siuntimą be darbo sukūrimo", async function () {
    const { sutartis, uzsakovas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys, { imoka: 17n });
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await expect(uzsakovas.sendTransaction({ to: await sutartis.getAddress(), value: 9n }))
      .to.be.revertedWithoutReason();
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  });

  it("bendras vykdytojas vienu atsiėmimu gauna skirtingų užsakovų mokėjimus", async function () {
    const { sutartis, uzsakovas, vykdytojas, pasalinis, rezultatoMaisas } = bandymoDuomenys;
    const pirmasDarbas = await sukurtiDarba(bandymoDuomenys, { imoka: 31n });
    const antrasDarbas = await sukurtiDarba(bandymoDuomenys, { uzsakovas: pasalinis, imoka: 37n });
    for (const darboId of [pirmasDarbas.darboId, antrasDarbas.darboId]) {
      await sutartis.connect(vykdytojas).acceptJob(darboId);
      await sutartis.connect(vykdytojas).submitWork(darboId, rezultatoMaisas);
    }
    await sutartis.connect(uzsakovas).approveWork(pirmasDarbas.darboId);
    await sutartis.connect(pasalinis).approveWork(antrasDarbas.darboId);
    expect(await sutartis.balances(vykdytojas.address)).to.equal(68n);
    await tikrintiBendraApskaita(0n, 68n);
    await expect(sutartis.connect(vykdytojas).withdraw())
      .to.changeEtherBalances([sutartis, vykdytojas], [-68n, 68n]);
    await tikrintiBendraApskaita(0n, 0n);
  });
});
