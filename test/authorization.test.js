const { expect } = require("chai");
const { paruostiBandymoDuomenis, sukurtiDarba, sukurtiIrPateiktiDarba, nustatytiKitoBlokoLaika, gautiBusenosKopija } = require("./helpers/escrow");

describe("Teisių atskyrimas", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  async function tikrintiNeleistinasPaskyras(darboId, paskyros, veiksmas) {
    const busenaPries = await gautiBusenosKopija(bandymoDuomenys, darboId);
    for (const paskyra of paskyros) {
      await expect(veiksmas(paskyra)).to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "Unauthorized");
      expect(await gautiBusenosKopija(bandymoDuomenys, darboId)).to.deep.equal(busenaPries);
    }
  }

  it("užsakovas ir arbitras negali priimti darbo už vykdytoją", async function () {
    const { sutartis, uzsakovas, arbitras } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await tikrintiNeleistinasPaskyras(darboId, [uzsakovas, arbitras], paskyra => sutartis.connect(paskyra).acceptJob(darboId));
  });

  it("užsakovas ir arbitras negali pateikti rezultato", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, rezultatoMaisas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    await tikrintiNeleistinasPaskyras(darboId, [uzsakovas, arbitras], paskyra => sutartis.connect(paskyra).submitWork(darboId, rezultatoMaisas));
  });

  it("vykdytojas ir arbitras negali patvirtinti atlygio", async function () {
    const { sutartis, vykdytojas, arbitras } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await tikrintiNeleistinasPaskyras(darboId, [vykdytojas, arbitras], paskyra => sutartis.connect(paskyra).approveWork(darboId));
  });

  it("nepriimtą darbą atšaukia tik užsakovas", async function () {
    const { sutartis, vykdytojas, arbitras, pasalinis } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await tikrintiNeleistinasPaskyras(darboId, [vykdytojas, arbitras, pasalinis], paskyra => sutartis.connect(paskyra).cancelJob(darboId));
  });

  it("pavėluoto darbo grąžinimo negali inicijuoti kiti dalyviai", async function () {
    const { sutartis, vykdytojas, arbitras, pasalinis, pateikimoTerminas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    await nustatytiKitoBlokoLaika(pateikimoTerminas + 1n);
    await tikrintiNeleistinasPaskyras(darboId, [vykdytojas, arbitras, pasalinis], paskyra => sutartis.connect(paskyra).refundExpiredJob(darboId));
  });

  it("pasibaigusia peržiūra pasinaudoja tik paskirtas vykdytojas", async function () {
    const { sutartis, uzsakovas, arbitras, pasalinis } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await nustatytiKitoBlokoLaika((await sutartis.getJob(darboId)).reviewDeadline + 1n);
    await tikrintiNeleistinasPaskyras(darboId, [uzsakovas, arbitras, pasalinis], paskyra => sutartis.connect(paskyra).claimAfterDeadline(darboId));
  });

  it("arbitras ir pašalinis adresas negali sukelti ginčo", async function () {
    const { sutartis, arbitras, pasalinis } = bandymoDuomenys;
    const darboId = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await tikrintiNeleistinasPaskyras(darboId, [arbitras, pasalinis], paskyra => sutartis.connect(paskyra).openDispute(darboId));
  });

  it("vykdytojo teisės neperkeliamos į kito vykdytojo darbą", async function () {
    const { sutartis, vykdytojas, pasalinis } = bandymoDuomenys;
    const pirmasDarbas = await sukurtiDarba(bandymoDuomenys);
    const antrasDarbas = await sukurtiDarba(bandymoDuomenys, { vykdytojas: pasalinis });
    const pirmasDarbasPries = await gautiBusenosKopija(bandymoDuomenys, pirmasDarbas.darboId);
    await tikrintiNeleistinasPaskyras(antrasDarbas.darboId, [vykdytojas], paskyra => sutartis.connect(paskyra).acceptJob(antrasDarbas.darboId));
    expect(await gautiBusenosKopija(bandymoDuomenys, pirmasDarbas.darboId)).to.deep.equal(pirmasDarbasPries);
  });

  it("arbitras negauna teisių spręsti svetimo ginčo", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, pasalinis, rezultatoMaisas } = bandymoDuomenys;
    const pirmasDarbas = await sukurtiDarba(bandymoDuomenys);
    const antrasDarbas = await sukurtiDarba(bandymoDuomenys, { arbitras: pasalinis });
    await sutartis.connect(vykdytojas).acceptJob(antrasDarbas.darboId);
    await sutartis.connect(vykdytojas).submitWork(antrasDarbas.darboId, rezultatoMaisas);
    await sutartis.connect(uzsakovas).openDispute(antrasDarbas.darboId);
    const pirmasDarbasPries = await gautiBusenosKopija(bandymoDuomenys, pirmasDarbas.darboId);
    await tikrintiNeleistinasPaskyras(antrasDarbas.darboId, [arbitras], paskyra => sutartis.connect(paskyra).resolveDispute(antrasDarbas.darboId, 0n));
    expect(await gautiBusenosKopija(bandymoDuomenys, pirmasDarbas.darboId)).to.deep.equal(pirmasDarbasPries);
  });

  it("sutarties diegėjas neturi išskirtinių teisių kitų užsakovų darbams", async function () {
    const { sutartis, uzsakovas, vykdytojas, pasalinis, rezultatoMaisas } = bandymoDuomenys;
    const { darboId } = await sukurtiDarba(bandymoDuomenys, { uzsakovas: pasalinis });
    await sutartis.connect(vykdytojas).acceptJob(darboId);
    await sutartis.connect(vykdytojas).submitWork(darboId, rezultatoMaisas);
    await tikrintiNeleistinasPaskyras(darboId, [uzsakovas], paskyra => sutartis.connect(paskyra).approveWork(darboId));
  });
});
