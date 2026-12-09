import test from 'node:test';
import assert from 'node:assert/strict';
import { seconds, checkUrl } from '../tools/chain.js';

test('durations accept seconds, minutes, hours and days', () => {
  assert.equal(seconds('90'), 90);
  assert.equal(seconds('30m'), 1800);
  assert.equal(seconds('12h'), 43200);
  assert.equal(seconds('8d'), 691200);
  assert.throws(() => seconds('8 days'), /Use a duration/);
  assert.throws(() => seconds(undefined), /Use a duration/);
});

test('time can only be changed on a local node', () => {
  assert.doesNotThrow(() => checkUrl('http://127.0.0.1:8545'));
  assert.doesNotThrow(() => checkUrl('http://localhost:9545/'));
  assert.throws(() => checkUrl('https://ethereum-sepolia-rpc.publicnode.com'), /not a local node/);
  assert.throws(() => checkUrl('http://127.0.0.1.example.com:8545'), /not a local node/);
});
