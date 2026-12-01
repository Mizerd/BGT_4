const { expect } = require("chai");
const { ethers } = require("hardhat");
const { State, setup, createJob, submitJob, snapshot } = require("./helpers/escrow");

describe("Lėšų gavėjo elgsena", function () {
  let context;
  beforeEach(async function () { context = await setup(); });

  async function creditedReceiver(amount = 17n) {
    const { escrow, client, arbitrator, deadline, reviewPeriod, workHash } = context;
    const receiver = await ethers.deployContract("EscrowReceiver", [await escrow.getAddress()]);
    await receiver.waitForDeployment();
    const id = await escrow.jobCount();
    await escrow.connect(client).createJob(
      await receiver.getAddress(), arbitrator.address, "Sutarties gavėjas", deadline,
      reviewPeriod, { value: amount }
    );
    await receiver.acceptJob(id);
    await receiver.submitWork(id, workHash);
    await escrow.connect(client).approveWork(id);
    return { receiver, id, amount };
  }

  async function refundableReceiver() {
    const { escrow, freelancer, arbitrator, deadline } = context;
    const receiver = await ethers.deployContract("EscrowReceiver", [await escrow.getAddress()]);
    await receiver.waitForDeployment();
    const id = await escrow.jobCount();
    await receiver.createJob(freelancer.address, arbitrator.address, deadline, { value: 17n });
    await receiver.cancelJob(id);
    return receiver;
  }

  it("atmetus ETH išsaugo gavėjo kreditą ir visą apskaitą", async function () {
    const { escrow } = context;
    const { receiver, id, amount } = await creditedReceiver();
    await receiver.configure(true, "0x", false);
    const before = await snapshot(context, id);
    await expect(receiver.withdraw()).to.be.revertedWithCustomError(escrow, "TransferFailed");
    expect(await snapshot(context, id)).to.deep.equal(before);
    expect(await escrow.balances(await receiver.getAddress())).to.equal(amount);
    expect(await receiver.received()).to.equal(0n);
  });

  it("gavėjo atsisakymas neužblokuoja kitų mokėjimų ar pakartotinio bandymo", async function () {
    const { escrow, client, freelancer } = context;
    const { receiver, amount } = await creditedReceiver();
    const honestId = await submitJob(context);
    await escrow.connect(client).approveWork(honestId);
    await receiver.configure(true, "0x", false);
    await expect(receiver.withdraw()).to.be.revertedWithCustomError(escrow, "TransferFailed");

    await expect(escrow.connect(freelancer).withdraw())
      .to.changeEtherBalances([escrow, freelancer], [-context.amount, context.amount]);
    await receiver.configure(false, "0x", false);
    await expect(receiver.withdraw()).to.changeEtherBalances([escrow, receiver], [-amount, amount]);
    expect(await receiver.received()).to.equal(amount);
    expect(await escrow.totalWithdrawable()).to.equal(0n);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(0n);
  });

  it("pakartotinis atsiėmimas atgalinio kvietimo metu neišmoka lėšų antrą kartą", async function () {
    const { escrow } = context;
    const { receiver, amount } = await creditedReceiver();
    const active = await createJob(context, { amount: 29n });
    const activeBefore = Array.from(await escrow.getJob(active.id));
    await receiver.configure(false, escrow.interface.encodeFunctionData("withdraw"), false);
    await expect(receiver.withdraw()).to.changeEtherBalances([escrow, receiver], [-amount, amount]);

    expect(await receiver.callbackAttempted()).to.equal(true);
    expect(await receiver.callbackSucceeded()).to.equal(false);
    expect(await receiver.callbackResult()).to.equal(escrow.interface.encodeErrorResult("ReentrantCall"));
    expect(await receiver.observedCredit()).to.equal(0n);
    expect(await receiver.observedWithdrawable()).to.equal(0n);
    expect(await receiver.observedLocked()).to.equal(29n);
    expect(await receiver.received()).to.equal(amount);
    expect(await escrow.balances(await receiver.getAddress())).to.equal(0n);
    expect(await escrow.totalLocked()).to.equal(29n);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(29n);
    expect(Array.from(await escrow.getJob(active.id))).to.deep.equal(activeBefore);
  });

  it("gavėjui perdavus pakartotinio kvietimo klaidą grąžina visą kreditą", async function () {
    const { escrow } = context;
    const { receiver, id, amount } = await creditedReceiver();
    await receiver.configure(false, escrow.interface.encodeFunctionData("withdraw"), true);
    const before = await snapshot(context, id);
    await expect(receiver.withdraw()).to.be.revertedWithCustomError(escrow, "TransferFailed");
    expect(await snapshot(context, id)).to.deep.equal(before);
    expect(await escrow.balances(await receiver.getAddress())).to.equal(amount);
    expect(await receiver.received()).to.equal(0n);
    expect(await receiver.callbackAttempted()).to.equal(false);

    await receiver.configure(false, "0x", false);
    await expect(receiver.withdraw()).to.changeEtherBalances([escrow, receiver], [-amount, amount]);
    expect(await escrow.totalWithdrawable()).to.equal(0n);
  });

  it("atgalinis kvietimas nesuteikia teisių patvirtinti svetimą darbą", async function () {
    const { escrow, client, freelancer } = context;
    const { receiver, amount } = await creditedReceiver();
    const otherId = await submitJob(context);
    const otherBefore = Array.from(await escrow.getJob(otherId));
    await receiver.configure(false, escrow.interface.encodeFunctionData("approveWork", [otherId]), false);
    await receiver.withdraw();

    expect(await receiver.callbackSucceeded()).to.equal(false);
    expect(await receiver.callbackResult()).to.equal(escrow.interface.encodeErrorResult("Unauthorized"));
    expect(await receiver.received()).to.equal(amount);
    expect(Array.from(await escrow.getJob(otherId))).to.deep.equal(otherBefore);
    expect(await escrow.totalLocked()).to.equal(context.amount);
    expect(await escrow.totalWithdrawable()).to.equal(0n);
    await escrow.connect(client).approveWork(otherId);
    await escrow.connect(freelancer).withdraw();
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(0n);
  });

  it("atsiėmimo metu priskirtas naujas kreditas išlieka kitam atsiėmimui", async function () {
    const { escrow, freelancer, arbitrator, deadline } = context;
    const receiver = await refundableReceiver();
    const otherId = await escrow.jobCount();
    await receiver.createJob(freelancer.address, arbitrator.address, deadline, { value: 31n });
    await receiver.configure(false, escrow.interface.encodeFunctionData("cancelJob", [otherId]), false);
    await expect(receiver.withdraw()).to.changeEtherBalances([escrow, receiver], [-17n, 17n]);

    expect(await receiver.callbackSucceeded()).to.equal(true);
    expect((await escrow.getJob(otherId)).state).to.equal(State.Cancelled);
    expect(await escrow.balances(await receiver.getAddress())).to.equal(31n);
    expect(await escrow.totalLocked()).to.equal(0n);
    expect(await escrow.totalWithdrawable()).to.equal(31n);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(31n);
    await receiver.configure(false, "0x", false);
    await receiver.withdraw();
    expect(await receiver.received()).to.equal(48n);
    expect(await escrow.balances(await receiver.getAddress())).to.equal(0n);
    expect(await escrow.totalWithdrawable()).to.equal(0n);
  });

  it("teisėtas atgalinis patvirtinimas išsaugo kito gavėjo mokėjimą", async function () {
    const { escrow, freelancer, arbitrator, deadline, workHash } = context;
    const receiver = await refundableReceiver();
    const otherId = await escrow.jobCount();
    await receiver.createJob(freelancer.address, arbitrator.address, deadline, { value: 31n });
    await escrow.connect(freelancer).acceptJob(otherId);
    await escrow.connect(freelancer).submitWork(otherId, workHash);
    await receiver.configure(false, escrow.interface.encodeFunctionData("approveWork", [otherId]), false);
    await receiver.withdraw();

    expect(await receiver.callbackSucceeded()).to.equal(true);
    expect(await receiver.received()).to.equal(17n);
    expect((await escrow.getJob(otherId)).state).to.equal(State.Completed);
    expect(await escrow.balances(await receiver.getAddress())).to.equal(0n);
    expect(await escrow.balances(freelancer.address)).to.equal(31n);
    expect(await escrow.totalLocked()).to.equal(0n);
    expect(await escrow.totalWithdrawable()).to.equal(31n);
    await expect(escrow.connect(freelancer).withdraw())
      .to.changeEtherBalances([escrow, freelancer], [-31n, 31n]);
    expect(await escrow.totalWithdrawable()).to.equal(0n);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(0n);
  });
});
