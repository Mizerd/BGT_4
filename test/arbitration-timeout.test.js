const { expect } = require("chai");
const { Busena, paruostiBandymoDuomenis, sukurtiDarba, sukurtiIrPateiktiDarba, nustatytiKitoBlokoLaika, gautiBusenosKopija } = require("./helpers/escrow");

describe("Arbitro neveikimas", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  async function sukurtiGincijamaDarba(imoka = bandymoDuomenys.imoka) {
    bandymoDuomenys.imoka = imoka;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).openDispute(darboId);
    const darbas = await bandymoDuomenys.sutartis.getJob(darboId);
    return { darboId, gincoTerminas: darbas.disputeDeadline };
  }

  it("leidžia arbitrui priimti sprendimą paskutinę termino sekundę", async function () {
    const { darboId, gincoTerminas } = await sukurtiGincijamaDarba(101n);
    await nustatytiKitoBlokoLaika(gincoTerminas);
    await expect(bandymoDuomenys.sutartis.connect(bandymoDuomenys.arbitras).resolveDispute(darboId, 80n))
      .to.emit(bandymoDuomenys.sutartis, "DisputeResolved").withArgs(darboId, 80n, 21n);
    expect((await bandymoDuomenys.sutartis.getJob(darboId)).state).to.equal(Busena.Issprestas);
    expect(await bandymoDuomenys.sutartis.balances(bandymoDuomenys.vykdytojas.address)).to.equal(80n);
    expect(await bandymoDuomenys.sutartis.balances(bandymoDuomenys.uzsakovas.address)).to.equal(21n);
  });

  it("neleidžia taikyti neveikimo taisyklės paskutinę termino sekundę", async function () {
    const { darboId, gincoTerminas } = await sukurtiGincijamaDarba();
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await nustatytiKitoBlokoLaika(gincoTerminas);
    await expect(bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).expireDispute(darboId))
      .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "DeadlineNotReached");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
  });

  it("atmeta pavėluotą arbitro sprendimą nepakeisdamas apskaitos", async function () {
    const { darboId, gincoTerminas } = await sukurtiGincijamaDarba();
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await nustatytiKitoBlokoLaika(gincoTerminas + 1n);
    await expect(bandymoDuomenys.sutartis.connect(bandymoDuomenys.arbitras).resolveDispute(darboId, bandymoDuomenys.imoka))
      .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "DeadlinePassed");
    expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
    await bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).expireDispute(darboId);
    expect((await bandymoDuomenys.sutartis.getJob(darboId)).state).to.equal(Busena.Issprestas);
  });

  for (const dalyvis of ["uzsakovas", "vykdytojas"]) {
    it(`leidžia darbo šaliai ${dalyvis} užbaigti ginčą iškart po termino`, async function () {
      const { darboId, gincoTerminas } = await sukurtiGincijamaDarba(101n);
      await nustatytiKitoBlokoLaika(gincoTerminas + 1n);
      await expect(bandymoDuomenys.sutartis.connect(bandymoDuomenys[dalyvis]).expireDispute(darboId))
        .to.emit(bandymoDuomenys.sutartis, "DisputeExpired")
        .withArgs(darboId, bandymoDuomenys[dalyvis].address, 50n, 51n);
      expect((await bandymoDuomenys.sutartis.getJob(darboId)).state).to.equal(Busena.Issprestas);
      expect(await bandymoDuomenys.sutartis.totalLocked()).to.equal(0n);
      expect(await bandymoDuomenys.sutartis.totalWithdrawable()).to.equal(101n);
    });
  }

  for (const imoka of [1n, 100n, 101n]) {
    it(`išsaugo visą ${imoka} wei įmoką ją dalydamas ir išmokėdamas`, async function () {
      const { darboId, gincoTerminas } = await sukurtiGincijamaDarba(imoka);
      await nustatytiKitoBlokoLaika(gincoTerminas + 1n);
      await bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).expireDispute(darboId);
      const vykdytojoDalis = imoka / 2n;
      const uzsakovoDalis = imoka - vykdytojoDalis;
      expect(await bandymoDuomenys.sutartis.balances(bandymoDuomenys.vykdytojas.address)).to.equal(vykdytojoDalis);
      expect(await bandymoDuomenys.sutartis.balances(bandymoDuomenys.uzsakovas.address)).to.equal(uzsakovoDalis);
      if (vykdytojoDalis > 0n) {
        await expect(bandymoDuomenys.sutartis.connect(bandymoDuomenys.vykdytojas).withdraw())
          .to.changeEtherBalance(bandymoDuomenys.vykdytojas, vykdytojoDalis);
      }
      await expect(bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).withdraw())
        .to.changeEtherBalance(bandymoDuomenys.uzsakovas, uzsakovoDalis);
      expect(await bandymoDuomenys.sutartis.totalWithdrawable()).to.equal(0n);
      expect(await bandymoDuomenys.sutartis.totalLocked()).to.equal(0n);
    });
  }

  it("neleidžia pašaliniam asmeniui ar arbitrui iškviesti neveikimo taisyklės", async function () {
    const { darboId, gincoTerminas } = await sukurtiGincijamaDarba();
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    await nustatytiKitoBlokoLaika(gincoTerminas + 1n);
    for (const paskyra of [bandymoDuomenys.pasalinis, bandymoDuomenys.arbitras]) {
      await expect(bandymoDuomenys.sutartis.connect(paskyra).expireDispute(darboId))
        .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "Unauthorized");
      expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
    }
  });

  it("neleidžia pakartotinai tęsti ar išmokėti užbaigto ginčo", async function () {
    const { darboId, gincoTerminas } = await sukurtiGincijamaDarba();
    await nustatytiKitoBlokoLaika(gincoTerminas + 1n);
    await bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).expireDispute(darboId);
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    const bandymai = [
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).expireDispute(darboId),
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.arbitras).resolveDispute(darboId, 0n),
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).approveWork(darboId),
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).cancelJob(darboId),
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).refundExpiredJob(darboId),
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.vykdytojas).acceptJob(darboId),
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.vykdytojas).submitWork(darboId, bandymoDuomenys.rezultatoMaisas),
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.vykdytojas).claimAfterDeadline(darboId),
      () => bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).openDispute(darboId)
    ];
    for (const bandymas of bandymai) {
      await expect(bandymas()).to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "InvalidState");
      expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
    }
  });

  it("nepakeičia kito darbo duomenų ar rezervuotų lėšų", async function () {
    const { darboId, gincoTerminas } = await sukurtiGincijamaDarba(101n);
    const antrasDarbas = await sukurtiDarba(bandymoDuomenys, { imoka: 300n });
    const antrasDarbasPries = Array.from(await bandymoDuomenys.sutartis.getJob(antrasDarbas.darboId));
    await nustatytiKitoBlokoLaika(gincoTerminas + 1n);
    await bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).expireDispute(darboId);
    expect(Array.from(await bandymoDuomenys.sutartis.getJob(antrasDarbas.darboId))).to.deep.equal(antrasDarbasPries);
    expect(await bandymoDuomenys.sutartis.totalLocked()).to.equal(300n);
    expect(await bandymoDuomenys.sutartis.totalWithdrawable()).to.equal(101n);
  });

  it("atmeta neegzistuojantį ginčą", async function () {
    await expect(bandymoDuomenys.sutartis.expireDispute(0n))
      .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "JobNotFound");
  });

  for (const busena of ["Funded", "Completed", "Cancelled"]) {
    it(`nepritaiko neveikimo taisyklės būsenai ${busena}`, async function () {
      const darboId = busena === "Completed" ? await sukurtiIrPateiktiDarba(bandymoDuomenys) : (await sukurtiDarba(bandymoDuomenys)).darboId;
      if (busena === "Completed") await bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).approveWork(darboId);
      if (busena === "Cancelled") await bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).cancelJob(darboId);
      const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
      await expect(bandymoDuomenys.sutartis.connect(bandymoDuomenys.uzsakovas).expireDispute(darboId))
        .to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "InvalidState");
      expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
    });
  }
});
