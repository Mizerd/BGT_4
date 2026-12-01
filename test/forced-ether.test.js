const { expect } = require("chai");
const { ethers } = require("hardhat");
const { setup, createJob, submitJob, snapshot } = require("./helpers/escrow");

describe("Papildomas ETH be darbo", function () {
  let context;
  beforeEach(async function () { context = await setup(); });

  async function forceEther(amount) {
    const sender = await ethers.deployContract("ForceEther", [await context.escrow.getAddress()], { value: amount });
    const receipt = await sender.deploymentTransaction().wait();
    expect(receipt.status).to.equal(1);
  }

  it("priverstinis pervedimas nesukuria darbo ar teisės atsiimti perteklių", async function () {
    const { escrow, client, freelancer, arbitrator, outsider } = context;
    await forceEther(13n);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(13n);
    expect(await escrow.jobCount()).to.equal(0n);
    expect(await escrow.totalLocked()).to.equal(0n);
    expect(await escrow.totalWithdrawable()).to.equal(0n);
    for (const account of [client, freelancer, arbitrator, outsider]) {
      expect(await escrow.balances(account.address)).to.equal(0n);
      await expect(escrow.connect(account).withdraw()).to.be.revertedWithCustomError(escrow, "NothingToWithdraw");
    }

    const { id } = await createJob(context, { amount: 17n });
    await escrow.connect(client).cancelJob(id);
    await expect(escrow.connect(client).withdraw()).to.changeEtherBalances([escrow, client], [-17n, 17n]);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(13n);
    expect(await escrow.totalLocked()).to.equal(0n);
    expect(await escrow.totalWithdrawable()).to.equal(0n);
    await expect(escrow.connect(client).withdraw()).to.be.revertedWithCustomError(escrow, "NothingToWithdraw");
  });

  it("ETH perteklius nepakeičia esamų darbų apskaitos ir teisėtų išmokų", async function () {
    const { escrow, client, freelancer } = context;
    const completedId = await submitJob(context);
    await escrow.connect(client).approveWork(completedId);
    const active = await createJob(context, { amount: 29n });
    const before = await snapshot(context, active.id);
    await forceEther(11n);
    const after = await snapshot(context, active.id);
    expect(after).to.deep.equal({ ...before, contractBalance: before.contractBalance + 11n });
    expect(after.contractBalance).to.be.greaterThan(after.locked + after.withdrawable);

    await expect(escrow.connect(freelancer).withdraw())
      .to.changeEtherBalances([escrow, freelancer], [-context.amount, context.amount]);
    expect(await escrow.totalLocked()).to.equal(29n);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(40n);
    await escrow.connect(client).cancelJob(active.id);
    await escrow.connect(client).withdraw();
    expect(await escrow.totalLocked()).to.equal(0n);
    expect(await escrow.totalWithdrawable()).to.equal(0n);
    expect(await ethers.provider.getBalance(await escrow.getAddress())).to.equal(11n);
  });
});
