import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DemoService,
  DEMO_ACCOUNTS as A,
} from '../src/demo.js';
import {
  parseEth,
  roleOf,
  ZERO_HASH,
} from '../src/model.js';
const payload = (d, amount) => ({
  title: 'New agreement',
  freelancer: A.freelancer,
  arbitrator: A.arbitrator,
  amount,
  deliveryDeadline: String(d.now + 500n),
  reviewPeriod: '60',
});
async function job(d, stage = 'funded', amount = '0.75') {
  d.setAccount('client');
  await d.transact('createJob', null, payload(d, amount));
  const id = d.jobs[0].id;
  if (stage === 'funded') return id;
  d.setAccount('freelancer');
  await d.transact('acceptJob', id);
  if (stage === 'accepted') return id;
  await d.transact('submitWork', id, {
    workHash: '0x' + 'ab'.repeat(32),
  });
  d.setAccount('client');
  return id;
}
const byId = (d, id) => d.jobs.find((j) => j.id === id);
const credited = (d) => [...d.balances.values()].reduce((a, b) => a + b, 0n);
test('simulation starts with no jobs, credit or activity', async () => {
  const d = new DemoService(),
    s = await d.snapshot();
  assert.deepEqual(s.jobs, []);
  assert.equal(s.balance, 0n);
  assert.equal(d.history.length, 0);
});
test('accounting conserves all deposits', async () => {
  const d = new DemoService();
  await job(d, 'funded', '0.1');
  const b = await job(d, 'submitted', '0.2');
  await d.transact('approveWork', b);
  const c = await job(d, 'funded', '0.3');
  await d.transact('cancelJob', c);
  const locked = d.jobs
    .filter((j) => [0, 1, 2, 5].includes(j.state))
    .reduce((n, j) => n + j.amount, 0n);
  assert.equal(locked, parseEth('0.1'));
  assert.equal(locked + credited(d), parseEth('0.6'));
});
test('create -> accept -> submit -> approve -> withdraw', async () => {
  const d = new DemoService();
  const id = await job(d, 'submitted');
  await d.transact('approveWork', id);
  assert.equal(byId(d, id).state, 3);
  d.setAccount('freelancer');
  assert.equal((await d.snapshot()).balance, parseEth('0.75'));
  await d.transact('withdraw');
  assert.equal((await d.snapshot()).balance, 0n);
  assert.deepEqual(
    d.history.map((x) => x.method),
    ['withdraw', 'approveWork', 'submitWork', 'acceptJob', 'createJob'],
  );
});
test('cancellation assigns credit, does not transfer it', async () => {
  const d = new DemoService();
  const id = await job(d);
  await d.transact('cancelJob', id);
  assert.equal(byId(d, id).state, 4);
  assert.equal((await d.snapshot()).balance, parseEth('0.75'));
});
test('timeout refund requires deadline to pass', async () => {
  const d = new DemoService();
  const id = await job(d, 'accepted');
  d.setAccount('client');
  await assert.rejects(d.transact('refundExpiredJob', id));
  d.advance();
  await d.transact('refundExpiredJob', id);
  assert.equal(byId(d, id).state, 4);
});
test('timeout claim after unreviewed delivery', async () => {
  const d = new DemoService();
  const id = await job(d, 'submitted');
  d.setAccount('freelancer');
  await assert.rejects(d.transact('claimAfterDeadline', id));
  d.advance();
  await d.transact('claimAfterDeadline', id);
  assert.equal(byId(d, id).state, 3);
});
for (const allocation of ['0', '0.75'])
  test(`dispute resolution includes allocation boundary ${allocation}`, async () => {
    const d = new DemoService();
    const id = await job(d, 'submitted');
    await d.transact('openDispute', id);
    d.setAccount('arbitrator');
    d.advance(100n * 86400n);
    await d.transact('resolveDispute', id, {
      freelancerAmount: allocation,
    });
    assert.equal(byId(d, id).state, 6);
    assert.equal(credited(d), parseEth('0.75'));
  });
test('outsider cannot mutate a job', async () => {
  const d = new DemoService();
  const id = await job(d, 'submitted');
  d.setAccount('outsider');
  const before = await d.snapshot();
  await assert.rejects(d.transact('approveWork', id));
  assert.deepEqual(await d.snapshot(), before);
});
test('invalid submission does not alter state', async () => {
  const d = new DemoService();
  const id = await job(d, 'accepted');
  await assert.rejects(
    d.transact('submitWork', id, {
      workHash: ZERO_HASH,
    }),
  );
  assert.equal(byId(d, id).state, 1);
});
test('repeat approval and withdrawal are rejected', async () => {
  const d = new DemoService();
  const id = await job(d, 'submitted');
  await d.transact('approveWork', id);
  await assert.rejects(d.transact('approveWork', id));
  d.setAccount('freelancer');
  await d.transact('withdraw');
  await assert.rejects(d.transact('withdraw'));
});
test('simulation reset removes new jobs and actions', async () => {
  const d = new DemoService();
  await job(d);
  d.reset();
  assert.equal(d.jobs.length, 0);
  assert.equal(d.history.length, 0);
});
test('participants must be demo accounts', async () => {
  const d = new DemoService();
  for (const role of ['freelancer', 'arbitrator'])
    await assert.rejects(
      d.transact('createJob', null, {
        ...payload(d, '0.1'),
        [role]: '0x' + '5'.repeat(40),
      }),
      /demo accounts/,
    );
  assert.equal(d.jobs.length, 0);
  assert.equal(d.history.length, 0);
});
test('participants must still be distinct', async () => {
  const d = new DemoService();
  await assert.rejects(
    d.transact('createJob', null, {
      ...payload(d, '0.1'),
      arbitrator: A.freelancer,
    }),
  );
  assert.equal(d.jobs.length, 0);
});
for (const role of Object.keys(A))
  test(`${role} demo account can create an agreement and becomes its client`, async () => {
    const d = new DemoService();
    d.setAccount(role);
    const [freelancer, arbitrator] = Object.values(A).filter(
      (a) => a !== A[role],
    );
    await d.transact('createJob', null, {
      ...payload(d, '0.4'),
      freelancer,
      arbitrator,
    });
    const created = d.jobs[0];
    assert.equal(roleOf(created, A[role]), 'client');
    assert.equal(roleOf(created, freelancer), 'freelancer');
    assert.equal(roleOf(created, arbitrator), 'arbitrator');
    await d.transact('cancelJob', created.id);
    assert.equal((await d.snapshot()).balance, parseEth('0.4'));
  });
test('unauthorized actions leave state, balances and history unchanged', async () => {
  const d = new DemoService();
  const funded = await job(d),
    submitted = await job(d, 'submitted');
  const before = structuredClone({
    jobs: d.jobs,
    balances: [...d.balances],
    history: d.history,
  });
  for (const [role, method, id] of [
    ['freelancer', 'cancelJob', funded],
    ['arbitrator', 'acceptJob', funded],
    ['outsider', 'acceptJob', funded],
    ['client', 'submitWork', funded],
    ['freelancer', 'approveWork', submitted],
    ['client', 'claimAfterDeadline', submitted],
    ['arbitrator', 'openDispute', submitted],
    ['client', 'resolveDispute', submitted],
    ['outsider', 'withdraw', null],
  ]) {
    d.setAccount(role);
    await assert.rejects(
      d.transact(method, id, {
        workHash: '0x' + 'cd'.repeat(32),
        freelancerAmount: '0',
      }),
    );
  }
  assert.deepEqual(
    {
      jobs: d.jobs,
      balances: [...d.balances],
      history: d.history,
    },
    before,
  );
});
test('delivery deadline: accept at the exact deadline, refund only after it', async () => {
  const d = new DemoService();
  const id = await job(d);
  d.advance(500n);
  d.setAccount('freelancer');
  await d.transact('acceptJob', id);
  d.setAccount('client');
  await assert.rejects(d.transact('refundExpiredJob', id));
  d.advance(1n);
  await d.transact('refundExpiredJob', id);
  assert.equal(byId(d, id).state, 4);
});
test('review deadline: dispute until the exact deadline, claim only after it', async () => {
  const d = new DemoService();
  const early = await job(d, 'submitted'),
    late = await job(d, 'submitted');
  d.advance(60n);
  d.setAccount('freelancer');
  await assert.rejects(d.transact('claimAfterDeadline', early));
  d.setAccount('client');
  await d.transact('openDispute', early);
  d.advance(1n);
  await assert.rejects(d.transact('openDispute', late));
  d.setAccount('freelancer');
  await d.transact('claimAfterDeadline', late);
  assert.equal(byId(d, early).state, 5);
  assert.equal(byId(d, late).state, 3);
});
