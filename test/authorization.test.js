const { expect } = require("chai");
const { setup, createJob, submitJob, nextTimestamp, snapshot } = require("./helpers/escrow");

describe("Teisių atskyrimas", function () {
  let context;
  beforeEach(async function () { context = await setup(); });

  async function rejectAccounts(id, accounts, action) {
    const before = await snapshot(context, id);
    for (const account of accounts) {
      await expect(action(account)).to.be.revertedWithCustomError(context.escrow, "Unauthorized");
      expect(await snapshot(context, id)).to.deep.equal(before);
    }
  }

  it("užsakovas ir arbitras negali priimti darbo už vykdytoją", async function () {
    const { escrow, client, arbitrator } = context;
    const { id } = await createJob(context);
    await rejectAccounts(id, [client, arbitrator], account => escrow.connect(account).acceptJob(id));
  });

  it("užsakovas ir arbitras negali pateikti rezultato", async function () {
    const { escrow, client, freelancer, arbitrator, workHash } = context;
    const { id } = await createJob(context);
    await escrow.connect(freelancer).acceptJob(id);
    await rejectAccounts(id, [client, arbitrator], account => escrow.connect(account).submitWork(id, workHash));
  });

  it("vykdytojas ir arbitras negali patvirtinti atlygio", async function () {
    const { escrow, freelancer, arbitrator } = context;
    const id = await submitJob(context);
    await rejectAccounts(id, [freelancer, arbitrator], account => escrow.connect(account).approveWork(id));
  });

  it("nepriimtą darbą atšaukia tik užsakovas", async function () {
    const { escrow, freelancer, arbitrator, outsider } = context;
    const { id } = await createJob(context);
    await rejectAccounts(id, [freelancer, arbitrator, outsider], account => escrow.connect(account).cancelJob(id));
  });

  it("pavėluoto darbo grąžinimo negali inicijuoti kiti dalyviai", async function () {
    const { escrow, freelancer, arbitrator, outsider, deadline } = context;
    const { id } = await createJob(context);
    await escrow.connect(freelancer).acceptJob(id);
    await nextTimestamp(deadline + 1n);
    await rejectAccounts(id, [freelancer, arbitrator, outsider], account => escrow.connect(account).refundExpiredJob(id));
  });

  it("pasibaigusia peržiūra pasinaudoja tik paskirtas vykdytojas", async function () {
    const { escrow, client, arbitrator, outsider } = context;
    const id = await submitJob(context);
    await nextTimestamp((await escrow.getJob(id)).reviewDeadline + 1n);
    await rejectAccounts(id, [client, arbitrator, outsider], account => escrow.connect(account).claimAfterDeadline(id));
  });

  it("arbitras ir pašalinis adresas negali sukelti ginčo", async function () {
    const { escrow, arbitrator, outsider } = context;
    const id = await submitJob(context);
    await rejectAccounts(id, [arbitrator, outsider], account => escrow.connect(account).openDispute(id));
  });

  it("vykdytojo teisės neperkeliamos į kito vykdytojo darbą", async function () {
    const { escrow, freelancer, outsider } = context;
    const first = await createJob(context);
    const second = await createJob(context, { freelancer: outsider });
    const beforeFirst = await snapshot(context, first.id);
    await rejectAccounts(second.id, [freelancer], account => escrow.connect(account).acceptJob(second.id));
    expect(await snapshot(context, first.id)).to.deep.equal(beforeFirst);
  });

  it("arbitras negauna teisių spręsti svetimo ginčo", async function () {
    const { escrow, client, freelancer, arbitrator, outsider, workHash } = context;
    const first = await createJob(context);
    const second = await createJob(context, { arbitrator: outsider });
    await escrow.connect(freelancer).acceptJob(second.id);
    await escrow.connect(freelancer).submitWork(second.id, workHash);
    await escrow.connect(client).openDispute(second.id);
    const beforeFirst = await snapshot(context, first.id);
    await rejectAccounts(second.id, [arbitrator], account => escrow.connect(account).resolveDispute(second.id, 0n));
    expect(await snapshot(context, first.id)).to.deep.equal(beforeFirst);
  });

  it("sutarties diegėjas neturi išskirtinių teisių kitų užsakovų darbams", async function () {
    const { escrow, client, freelancer, outsider, workHash } = context;
    const { id } = await createJob(context, { client: outsider });
    await escrow.connect(freelancer).acceptJob(id);
    await escrow.connect(freelancer).submitWork(id, workHash);
    await rejectAccounts(id, [client], account => escrow.connect(account).approveWork(id));
  });
});
