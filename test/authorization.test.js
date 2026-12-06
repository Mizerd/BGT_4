const { expect } = require("chai");
const { paruostiBandymoDuomenis, sukurtiDarba, sukurtiIrPateiktiDarba, nustatytiKitoBlokoLaika, gautiBusenosKopija } = require("./helpers/escrow");

describe("Teisių atskyrimas", function () {
  let bandymoDuomenys;
  beforeEach(async function () { bandymoDuomenys = await paruostiBandymoDuomenis(); });

  async function rejectAccounts(id, accounts, action) {
    const before = await gautiBusenosKopija(bandymoDuomenys, id);
    for (const account of accounts) {
      await expect(action(account)).to.be.revertedWithCustomError(bandymoDuomenys.sutartis, "Unauthorized");
      expect(await gautiBusenosKopija(bandymoDuomenys, id)).to.deep.equal(before);
    }
  }

  it("užsakovas ir arbitras negali priimti darbo už vykdytoją", async function () {
    const { sutartis, uzsakovas, arbitras } = bandymoDuomenys;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    await rejectAccounts(id, [uzsakovas, arbitras], account => sutartis.connect(account).acceptJob(id));
  });

  it("užsakovas ir arbitras negali pateikti rezultato", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, rezultatoMaisas } = bandymoDuomenys;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(id);
    await rejectAccounts(id, [uzsakovas, arbitras], account => sutartis.connect(account).submitWork(id, rezultatoMaisas));
  });

  it("vykdytojas ir arbitras negali patvirtinti atlygio", async function () {
    const { sutartis, vykdytojas, arbitras } = bandymoDuomenys;
    const id = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await rejectAccounts(id, [vykdytojas, arbitras], account => sutartis.connect(account).approveWork(id));
  });

  it("nepriimtą darbą atšaukia tik užsakovas", async function () {
    const { sutartis, vykdytojas, arbitras, pasalinis } = bandymoDuomenys;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    await rejectAccounts(id, [vykdytojas, arbitras, pasalinis], account => sutartis.connect(account).cancelJob(id));
  });

  it("pavėluoto darbo grąžinimo negali inicijuoti kiti dalyviai", async function () {
    const { sutartis, vykdytojas, arbitras, pasalinis, pateikimoTerminas } = bandymoDuomenys;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys);
    await sutartis.connect(vykdytojas).acceptJob(id);
    await nustatytiKitoBlokoLaika(pateikimoTerminas + 1n);
    await rejectAccounts(id, [vykdytojas, arbitras, pasalinis], account => sutartis.connect(account).refundExpiredJob(id));
  });

  it("pasibaigusia peržiūra pasinaudoja tik paskirtas vykdytojas", async function () {
    const { sutartis, uzsakovas, arbitras, pasalinis } = bandymoDuomenys;
    const id = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await nustatytiKitoBlokoLaika((await sutartis.getJob(id)).reviewDeadline + 1n);
    await rejectAccounts(id, [uzsakovas, arbitras, pasalinis], account => sutartis.connect(account).claimAfterDeadline(id));
  });

  it("arbitras ir pašalinis adresas negali sukelti ginčo", async function () {
    const { sutartis, arbitras, pasalinis } = bandymoDuomenys;
    const id = await sukurtiIrPateiktiDarba(bandymoDuomenys);
    await rejectAccounts(id, [arbitras, pasalinis], account => sutartis.connect(account).openDispute(id));
  });

  it("vykdytojo teisės neperkeliamos į kito vykdytojo darbą", async function () {
    const { sutartis, vykdytojas, pasalinis } = bandymoDuomenys;
    const first = await sukurtiDarba(bandymoDuomenys);
    const second = await sukurtiDarba(bandymoDuomenys, { vykdytojas: pasalinis });
    const beforeFirst = await gautiBusenosKopija(bandymoDuomenys, first.darboId);
    await rejectAccounts(second.darboId, [vykdytojas], account => sutartis.connect(account).acceptJob(second.darboId));
    expect(await gautiBusenosKopija(bandymoDuomenys, first.darboId)).to.deep.equal(beforeFirst);
  });

  it("arbitras negauna teisių spręsti svetimo ginčo", async function () {
    const { sutartis, uzsakovas, vykdytojas, arbitras, pasalinis, rezultatoMaisas } = bandymoDuomenys;
    const first = await sukurtiDarba(bandymoDuomenys);
    const second = await sukurtiDarba(bandymoDuomenys, { arbitras: pasalinis });
    await sutartis.connect(vykdytojas).acceptJob(second.darboId);
    await sutartis.connect(vykdytojas).submitWork(second.darboId, rezultatoMaisas);
    await sutartis.connect(uzsakovas).openDispute(second.darboId);
    const beforeFirst = await gautiBusenosKopija(bandymoDuomenys, first.darboId);
    await rejectAccounts(second.darboId, [arbitras], account => sutartis.connect(account).resolveDispute(second.darboId, 0n));
    expect(await gautiBusenosKopija(bandymoDuomenys, first.darboId)).to.deep.equal(beforeFirst);
  });

  it("sutarties diegėjas neturi išskirtinių teisių kitų užsakovų darbams", async function () {
    const { sutartis, uzsakovas, vykdytojas, pasalinis, rezultatoMaisas } = bandymoDuomenys;
    const { darboId: id } = await sukurtiDarba(bandymoDuomenys, { uzsakovas: pasalinis });
    await sutartis.connect(vykdytojas).acceptJob(id);
    await sutartis.connect(vykdytojas).submitWork(id, rezultatoMaisas);
    await rejectAccounts(id, [uzsakovas], account => sutartis.connect(account).approveWork(id));
  });
});
