const { expect } = require("chai");
const { Busena, paruostiBandymoDuomenis, sukurtiDarba, sukurtiIrPateiktiDarba, nustatytiKitoBlokoLaika, gautiBusenosKopija } = require("./helpers/escrow");

describe("Arbitro neveikimas", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  async function disputedJob(imoka = bandymoDuomenys.imoka) {
    bandymoDuomenys.imoka = imoka;
    const id = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).openDispute(id);
    const job = await bandymoDuomenys.sutartis.getJob(id);
    return { id, gincoTerminas: job.disputeDeadline };
  }

  it("leidžia arbitrui priimti sprendimą paskutinę termino sekundę", async function () {
    const { id, gincoTerminas } = await disputedJob(101n);
    await nustatytiKitoBlokoLaika(gincoTerminas);
    await expect(bandymoDuomenys.sutartis.connect(bandymoDuomenys.arbitras).resolveDispute(id, 80n))
      .to.emit(bandymoDuomenys.sutartis, "DisputeResolved").withArgs(id, 80n, 21n);
    expect((await bandymoDuomenys.sutartis.getJob(id)).state).to.equal(Busena.Issprestas);
    expect(await bandymoDuomenys.sutartis.balances(bandymoDuomenys.vykdytojas.address)).to.equal(80n);
    expect(await bandymoDuomenys.sutartis.balances(bandymoDuomenys.uzsakovas.address)).to.equal(21n);
  });

  it("neleidžia taikyti neveikimo taisyklės paskutinę termino sekundę", async function () {
    const { id, gincoTerminas } = await disputedJob();
    const before = await gautiBusenosKopija(bandymoDuomenys, id);
    await nustatytiKitoBlokoLaika(gincoTerminas);
    await expect(bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).expireDispute(id))
      .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "DeadlineNotReached");
    expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
  });

  it("atmeta pavėluotą arbitro sprendimą nepakeisdamas apskaitos", async function () {
    const { id, gincoTerminas } = await disputedJob();
    const before = await gautiBusenosKopija(bandymoDuomenys, id);
    await nustatytiKitoBlokoLaika(gincoTerminas + 1n);
    await expect(bandymoDuomenys.sutartis.connect(bandymoDuomenys.arbitras).resolveDispute(id, bandymoDuomenys.imoka))
      .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "DeadlinePassed");
    expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
    await bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).expireDispute(id);
    expect((await bandymoDuomenys.sutartis.getJob(id)).state).to.equal(Busena.Issprestas);
  });

  for (const role of ["uzsakovas", "vykdytojas"]) {
    it(`leidžia darbo šaliai ${role} užbaigti ginčą iškart po termino`, async function () {
      const { id, gincoTerminas } = await disputedJob(101n);
      await nustatytiKitoBlokoLaika(gincoTerminas + 1n);
      await expect(bandymoDuomenys.sutartis.connect(bandymoDuomenys[role]).expireDispute(id))
        .to.emit(bandymoDuomenys.sutartis, "DisputeExpired")
        .withArgs(id, bandymoDuomenys[role].address, 50n, 51n);
      expect((await bandymoDuomenys.sutartis.getJob(id)).state).to.equal(Busena.Issprestas);
      expect(await bandymoDuomenys.sutartis.totalLocked()).to.equal(0n);
      expect(await bandymoDuomenys.sutartis.totalWithdrawable()).to.equal(101n);
    });
  }

  for (const imoka of [1n, 100n, 101n]) {
    it(`išsaugo visą ${imoka} wei įmoką ją dalydamas ir išmokėdamas`, async function () {
      const { id, gincoTerminas } = await disputedJob(imoka);
      await nustatytiKitoBlokoLaika(gincoTerminas + 1n);
      await bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).expireDispute(id);
      const freelancerAmount = imoka / 2n;
      const clientAmount = imoka - freelancerAmount;
      expect(await bandymoDuomenys.sutartis.balances(bandymoDuomenys.vykdytojas.address)).to.equal(freelancerAmount);
      expect(await bandymoDuomenys.sutartis.balances(bandymoDuomenys.uzsakovas.address)).to.equal(clientAmount);
      if (freelancerAmount > 0n) {
        await expect(bandymoDuomenys.sutartis.connect(bandymoDuomenys.vykdytojas).withdraw())
          .to.changeEtherBalance(bandymoDuomenys.vykdytojas, freelancerAmount);
      }
      await expect(bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).withdraw())
        .to.changeEtherBalance(bandymoDuomenys.uzsakovas, clientAmount);
      expect(await bandymoDuomenys.sutartis.totalWithdrawable()).to.equal(0n);
      expect(await bandymoDuomenys.sutartis.totalLocked()).to.equal(0n);
    });
  }

  it("neleidžia pašaliniam asmeniui ar arbitrui iškviesti neveikimo taisyklės", async function () {
    const { id, gincoTerminas } = await disputedJob();
    const before = await gautiBusenosKopija(bandymoDuomenys, id);
    await nustatytiKitoBlokoLaika(gincoTerminas + 1n);
    for (const account of [bandymoDuomenys.pasalinis, bandymoDuomenys.arbitras]) {
      await expect(bandymoDuomenys.sutartis.connect(account).expireDispute(id))
        .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "Unauthorized");
      expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
    }
  });

  it("neleidžia pakartotinai tęsti ar išmokėti užbaigto ginčo", async function () {
    const { id, gincoTerminas } = await disputedJob();
    await nustatytiKitoBlokoLaika(gincoTerminas + 1n);
    await bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).expireDispute(id);
    const before = await gautiBusenosKopija(bandymoDuomenys, id);
    const attempts = [
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).expireDispute(id),
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.arbitras).resolveDispute(id, 0n),
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).approveWork(id),
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).cancelJob(id),
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).refundExpiredJob(id),
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.vykdytojas).acceptJob(id),
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.vykdytojas).submitWork(id, bandymoDuomenys.rezultatoMaisas),
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.vykdytojas).claimAfterDeadline(id),
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).openDispute(id)
    ];
    for (const attempt of attempts) {
      await expect(attempt()).to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "InvalidState");
      expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
    }
  });

  it("nepakeičia kito darbo duomenų ar rezervuotų lėšų", async function () {
    const { id, gincoTerminas } = await disputedJob(101n);
    const second = await sukurtiDarba(bandymoDuomenys, { imoka: 300n });
    const secondBefore = Array.from(await bandymoDuomenys.sutartis.getJob(second.darboId));
    await nustatytiKitoBlokoLaika(gincoTerminas + 1n);
    await bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).expireDispute(id);
    expect(Array.from(await bandymoDuomenys.sutartis.getJob(second.darboId))).to.deep.equal(secondBefore);
    expect(await bandymoDuomenys.sutartis.totalLocked()).to.equal(300n);
    expect(await bandymoDuomenys.sutartis.totalWithdrawable()).to.equal(101n);
  });

  it("atmeta neegzistuojantį ginčą", async function () {
    await expect(bandymoDuomenys.sutartis.expireDispute(0n))
      .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "JobNotFound");
  });

  for (const state of ["Funded", "Completed", "Cancelled"]) {
    it(`nepritaiko neveikimo taisyklės būsenai ${state}`, async function () {
      const id = state === "Completed" ? await sukurtiIrPateiktiDarba(bandymoDuomenys) : (await sukurtiDarba(bandymoDuomenys)).darboId;
      if (state === "Completed") await bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).approveWork(id);
      if (state === "Cancelled") await bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).cancelJob(id);
      const before = await gautiBusenosKopija(bandymoDuomenys, id);
      await expect(bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).expireDispute(id))
        .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "InvalidState");
      expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
    });
  }
});
