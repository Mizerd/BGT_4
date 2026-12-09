import test from 'node:test';
import assert from 'node:assert/strict';
import { seconds, checkUrl } from '../tools/chain.js';
import { dashboardMarkdown, dashboardSvg, replaceSection } from '../tools/sepolia-dashboard.js';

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

const CLIENT = '0x60f6E469Bf30Cd83d4da7033eb5cdE0776870CA8';
const FREELANCER = '0x7aC5Aad9E805022bcb57FAebF0138C2BAeEad4B5';
const step = (block, method, from, name, jobId = 0n, direct = true) => ({
  hash: '0x' + String(block).padStart(64, '0'),
  direct,
  block,
  time: 1796847585 + block,
  from,
  method,
  gasUsed: 50000n,
  fee: 1000000000000n * BigInt(block),
  events: [{ name, jobId }],
});
const DATA = {
  address: '0xfC032df69A7EAAA547a002713216ac7700Aa2F60',
  latest: 100,
  updated: 1796847585,
  jobs: [{ id: 0, title: '<Logo> & co', amount: 10n ** 15n, client: CLIENT, freelancer: FREELANCER }],
  txs: [
    step(1, 'createJob', CLIENT, 'JobCreated'),
    step(2, 'acceptJob', FREELANCER, 'JobAccepted'),
    step(3, 'submitWork', FREELANCER, 'WorkSubmitted', 0n, false),
    step(4, 'approveWork', CLIENT, 'JobCompleted'),
    step(5, 'withdraw', FREELANCER, 'Withdrawal', null),
  ],
};

test('Sepolia dashboard lists every transaction and marks the full scenario', () => {
  const markdown = dashboardMarkdown(DATA);
  assert.match(markdown, /\*\*atliktas\*\*/);
  assert.equal(markdown.split('\n').filter((line) => line.startsWith('| 20')).length, 5);
  assert.match(markdown, /`submitWork` ¹/);
  assert.match(markdown, /https:\/\/sepolia\.etherscan\.io\/tx\/0x0{63}5/);
  const svg = dashboardSvg(DATA, 'dark');
  assert.match(svg, /&lt;Logo&gt; &amp; co/);
  assert.equal(svg.match(/<circle [^>]*r="10"/g).length, 5);
});

test('Sepolia dashboard only replaces its own README section', () => {
  const readme = 'a\n<!-- sepolia-dashboard:start -->\nold\n<!-- sepolia-dashboard:end -->\nb';
  const updated = replaceSection(readme, dashboardMarkdown({ ...DATA, jobs: [], txs: [] }));
  assert.match(updated, /^a\n<!-- sepolia-dashboard:start -->/);
  assert.match(updated, /dar neatliktas/);
  assert.match(updated, /end -->\nb$/);
  assert.throws(() => replaceSection('no markers', ''), /has no/);
});
