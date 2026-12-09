import test from 'node:test';
import assert from 'node:assert/strict';
import {
  actionsFor,
  addressLink,
  shortEth,
  describeError,
  formatEth,
  parseEth,
  roleOf,
  txLink,
  validateJob,
  validHash,
  ZERO_HASH,
} from '../src/model.js';
import { date, duration, relative } from '../src/view-utils.js';

const CLIENT = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';
const FREELANCER = '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC';
const ARBITRATOR = '0x90F79bf6EB2c4f870365E785982E1f101E93b906';
const OUTSIDER = '0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65';
const NOW = 1_000_000n;

function job(state, changes = {}) {
  return {
    client: CLIENT,
    freelancer: FREELANCER,
    arbitrator: ARBITRATOR,
    amount: parseEth('1'),
    deliveryDeadline: NOW + 100n,
    reviewPeriod: 60n,
    reviewDeadline: NOW + 100n,
    disputeDeadline: NOW + 100n,
    state,
    ...changes,
  };
}

const methods = (j, account, now = NOW) =>
  actionsFor(j, account, now).map((a) => `${a.method}${a.enabled ? '' : ' (later)'}`);

test('ETH amounts convert exactly between text and wei', () => {
  assert.equal(parseEth('1.5'), 1_500_000_000_000_000_000n);
  assert.equal(parseEth('0.000000000000000001'), 1n);
  assert.equal(formatEth(1_500_000_000_000_000_000n), '1.5');
  assert.equal(formatEth(0n), '0');
  assert.equal(shortEth(9_999_997_191_355_000_000_000n), '9999.9971');
  assert.equal(shortEth(10_000_000_000_000_000_000_000n), '10000');
  assert.throws(() => parseEth('1,5'), /ETH amount/);
  assert.throws(() => parseEth('0.0000000000000000001'), /ETH amount/);
});

test('roles are found case-insensitively', () => {
  assert.equal(roleOf(job(0), CLIENT.toLowerCase()), 'client');
  assert.equal(roleOf(job(0), FREELANCER), 'freelancer');
  assert.equal(roleOf(job(0), ARBITRATOR), 'arbitrator');
  assert.equal(roleOf(job(0), OUTSIDER), 'outsider');
  assert.equal(roleOf(job(0), null), 'outsider');
});

test('funded job: client cancels, freelancer accepts or refunds', () => {
  assert.deepEqual(methods(job(0), CLIENT), ['cancelJob']);
  assert.deepEqual(methods(job(0), FREELANCER), ['acceptJob', 'refundClient']);
  assert.deepEqual(methods(job(0), FREELANCER, NOW + 101n), ['acceptJob (later)', 'refundClient']);
  assert.deepEqual(methods(job(0), ARBITRATOR), []);
  assert.deepEqual(methods(job(0), OUTSIDER), []);
});

test('job in progress: submit before and refund after the delivery deadline', () => {
  assert.deepEqual(methods(job(1), FREELANCER), ['submitWork', 'refundClient']);
  assert.deepEqual(methods(job(1), CLIENT), ['refundExpiredJob (later)']);
  assert.deepEqual(methods(job(1), CLIENT, NOW + 101n), ['refundExpiredJob']);
  assert.deepEqual(methods(job(1), FREELANCER, NOW + 101n), ['submitWork (later)', 'refundClient']);
});

test('submitted job: approve, dispute in time or claim after the review', () => {
  assert.deepEqual(methods(job(2), CLIENT), ['approveWork', 'openDispute']);
  assert.deepEqual(methods(job(2), FREELANCER), [
    'openDispute',
    'claimAfterDeadline (later)',
    'refundClient',
  ]);
  assert.deepEqual(methods(job(2), FREELANCER, NOW + 101n), [
    'openDispute (later)',
    'claimAfterDeadline',
    'refundClient',
  ]);
  assert.deepEqual(methods(job(2), ARBITRATOR), []);
});

test('disputed job: arbitrator resolves in 7 days, then either party can split', () => {
  assert.deepEqual(methods(job(5), ARBITRATOR), ['resolveDispute']);
  assert.deepEqual(methods(job(5), ARBITRATOR, NOW + 101n), ['resolveDispute (later)']);
  assert.deepEqual(methods(job(5), CLIENT), ['expireDispute (later)']);
  assert.deepEqual(methods(job(5), CLIENT, NOW + 101n), ['expireDispute']);
  assert.deepEqual(methods(job(5), FREELANCER, NOW + 101n), ['expireDispute', 'refundClient']);
});

test('finished jobs have no actions', () => {
  for (const state of [3, 4, 6]) {
    for (const account of [CLIENT, FREELANCER, ARBITRATOR])
      assert.deepEqual(methods(job(state), account), []);
  }
});

test('new job form is checked before MetaMask opens', () => {
  const draft = {
    title: 'Logo',
    freelancer: FREELANCER,
    arbitrator: ARBITRATOR,
    amount: '0.5',
    deliveryDeadline: String(NOW + 3600n),
    reviewPeriod: '60',
  };
  assert.deepEqual(validateJob(draft, CLIENT, NOW), {});
  const bad = {
    title: 'x'.repeat(121),
    freelancer: CLIENT,
    arbitrator: '0x123',
    amount: '0',
    deliveryDeadline: String(NOW),
    reviewPeriod: '2592001',
  };
  assert.deepEqual(Object.keys(validateJob(bad, CLIENT, NOW)).sort(), [
    'amount',
    'arbitrator',
    'deliveryDeadline',
    'reviewPeriod',
    'title',
  ]);
  assert.match(
    validateJob({ ...draft, freelancer: CLIENT.toLowerCase() }, CLIENT, NOW).arbitrator,
    /different/,
  );
  assert.match(
    validateJob({ ...draft, deliveryDeadline: String(NOW + 366n * 86400n) }, CLIENT, NOW)
      .deliveryDeadline,
    /365 days/,
  );
  assert.match(validateJob({ ...draft, amount: '79228162514.3' }, CLIENT, NOW).amount, /2\^96/);
});

test('work hash must be a non-zero bytes32 value', () => {
  assert.equal(validHash('0x' + 'ab'.repeat(32)), true);
  assert.equal(validHash(ZERO_HASH), false);
  assert.equal(validHash('0x1234'), false);
});

test('errors: wallet rejection, contract errors and other failures', () => {
  assert.deepEqual(describeError({ code: 'ACTION_REJECTED' }), {
    state: 'rejected',
    text: 'Rejected in MetaMask.',
  });
  assert.match(describeError(new Error('invalid account')).text, /Edit connection/);
  assert.deepEqual(describeError({ code: 'CALL_EXCEPTION', revert: { name: 'Unauthorized' } }), {
    state: 'failed',
    text: 'This account is not allowed to do this.',
  });
  assert.match(describeError({ revert: { name: 'Unknown' } }).text, /Unknown/);
  assert.match(describeError({ code: 'INSUFFICIENT_FUNDS' }).text, /Not enough ETH/);
  assert.match(describeError({ code: 'CALL_EXCEPTION', data: null }).text, /deploy:local/);
  assert.match(
    describeError({ code: 'CALL_EXCEPTION', info: { error: { message: 'insufficient funds for gas' } } }).text,
    /Not enough ETH/,
  );
  assert.match(
    describeError({ code: 'UNKNOWN_ERROR', error: { code: 4100 } }).text,
    /Edit connection/,
  );
  assert.equal(describeError(new Error('boom')).text, 'boom');
  assert.match(
    describeError({ code: 'TRANSACTION_REPLACED', cancelled: true }).text,
    /cancelled in MetaMask/,
  );
});

test('transaction links point to Sepolia Etherscan only', () => {
  assert.equal(txLink(11155111, '0xab'), 'https://sepolia.etherscan.io/tx/0xab');
  assert.equal(txLink(31337, '0xab'), '');
  assert.equal(addressLink(11155111, '0xcd'), 'https://sepolia.etherscan.io/address/0xcd');
});

test('dates and durations', () => {
  assert.equal(duration(90n), '1m 30s');
  assert.equal(duration(90000n), '1d 1h');
  assert.match(date(1767225600n), /2026/);
  assert.match(relative(NOW + 60n, NOW), /in 1m 0s/);
  assert.match(relative(NOW - 7200n, NOW), /2h 0m ago/);
  assert.equal(relative(0n, NOW), '-');
});
