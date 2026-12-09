import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LABELS } from '../src/model.js';
import { ROOT, startChain, listen } from './test-chain.js';

const SEPOLIA_RPC = process.env.SEPOLIA_RPC_URL || 'https://ethereum-sepolia-rpc.publicnode.com';
const option = (name) =>
  process.argv.includes(name) ? path.resolve(process.argv[process.argv.indexOf(name) + 1]) : '';
const SCREENSHOTS = option('--screenshots');
const METRICS = option('--metrics');
const APP = option('--app') || path.resolve(import.meta.dirname, '..');
const { createApp } = await import(pathToFileURL(path.join(APP, 'server.js')));
const FILE = {
  name: 'result.txt',
  mimeType: 'text/plain',
  buffer: Buffer.from('final logo files'),
};
const FILE_HASH = '0x' + createHash('sha256').update(FILE.buffer).digest('hex');

// Test double for MetaMask (EIP-1193). Requests are answered in Node, so the page CSP stays strict.
const PAGE_WALLET = `
window.__seen = [];
document.addEventListener('DOMContentLoaded', () => new MutationObserver(() => {
  const text = document.querySelector('#tx-status')?.textContent;
  if (text && window.__seen.at(-1) !== text) window.__seen.push(text);
}).observe(document.body, { subtree: true, childList: true, characterData: true }));
window.__emit = (event, value) => (window.ethereum.listeners[event] || []).forEach((fn) => fn(value));
window.ethereum = {
  isMetaMask: true,
  listeners: {},
  on(event, fn) { (this.listeners[event] ||= []).push(fn); },
  removeListener(event, fn) { this.listeners[event] = (this.listeners[event] || []).filter((f) => f !== fn); },
  async request(args) {
    const answer = await window.__wallet(args);
    if (answer.emit) setTimeout(() => window.__emit(...answer.emit));
    if (answer.error) throw Object.assign(new Error(answer.error.message), answer.error);
    return answer.result;
  },
};`;

const results = [];
let failed = false;
let walletCalls = [];

function check(name, ok, detail = '') {
  results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ` ${detail}`}`);
  console.log(results.at(-1));
  if (!ok) throw new Error(`${name} ${detail}`);
}

async function main() {
  const started = Date.now();
  const chain = await startChain(18545 + Math.floor(Math.random() * 1000));
  const { rpc, accounts } = chain;
  const rpcUrl = chain.url;
  const server = createApp(chain.dir);
  const emptyServer = createApp(await mkdtemp(path.join(tmpdir(), 'trustescrow-empty-')));
  const browser = await chromium.launch();
  const errors = [];
  try {
    const origin = await listen(server);
    const wallet = {
      chainId: 31337,
      index: 1,
      silent: null,
      connected: false,
      rejectNext: false,
      known: [31337, 11155111, 1],
      added: null,
      calls: [],
    };
    walletCalls = wallet.calls;
    const rpcs = { 31337: rpcUrl, 11155111: SEPOLIA_RPC };

    async function forward(method, params) {
      if (!rpcs[wallet.chainId])
        return { error: { code: -32603, message: 'No RPC for this test chain.' } };
      const response = await fetch(rpcs[wallet.chainId], {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
      });
      return response.json();
    }

    async function handle({ method, params = [] }) {
      wallet.calls.push(method);
      const account = accounts[wallet.silent ?? wallet.index];
      if (method === 'eth_chainId') return { result: '0x' + wallet.chainId.toString(16) };
      if (method === 'eth_accounts') return { result: wallet.connected ? [account] : [] };
      if (method === 'wallet_requestPermissions') {
        wallet.connected = true;
        return { result: [{ parentCapability: 'eth_accounts' }] };
      }
      if (method === 'eth_requestAccounts') {
        wallet.connected = true;
        return { result: [account] };
      }
      if (method === 'wallet_switchEthereumChain' || method === 'wallet_addEthereumChain') {
        const id = Number(params[0].chainId);
        if (method === 'wallet_addEthereumChain') wallet.added = params[0];
        else if (!wallet.known.includes(id))
          return { error: { code: 4902, message: 'Unrecognized chain ID' } };
        wallet.known.push(id);
        wallet.chainId = id;
        return { result: null, emit: ['chainChanged', params[0].chainId] };
      }
      if (method === 'eth_sendTransaction' && wallet.rejectNext) {
        wallet.rejectNext = false;
        return {
          error: {
            code: 4001,
            message: 'MetaMask Tx Signature: User denied transaction signature.',
          },
        };
      }
      return forward(method, params);
    }

    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      locale: 'en-GB',
    });
    await context.exposeFunction('__wallet', handle);
    await context.addInitScript(PAGE_WALLET);
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));

    const text = (selector) => page.locator(selector).innerText();

    async function waitText(selector, pattern, timeout = 20000) {
      await page.waitForFunction(
        ([s, source, flags]) =>
          new RegExp(source, flags).test(document.querySelector(s)?.textContent ?? ''),
        [selector, pattern.source, pattern.flags],
        { timeout },
      );
    }

    async function shot(name) {
      if (!SCREENSHOTS) return;
      await mkdir(SCREENSHOTS, { recursive: true });
      await page.evaluate(() => scrollTo(0, 0));
      await page.screenshot({ path: path.join(SCREENSHOTS, name) });
    }

    async function waitAccount(index) {
      await page.waitForFunction(
        (address) => document.querySelector('#account')?.dataset.copy.toLowerCase() === address,
        accounts[index].toLowerCase(),
      );
    }

    async function as(index) {
      wallet.index = index;
      await page.evaluate(
        (address) => window.__emit('accountsChanged', [address]),
        accounts[index],
      );
      await waitAccount(index);
      await waitText('#credit', /ETH/);
    }

    async function confirmed(label, id) {
      await waitText(
        '#tx-status',
        new RegExp(
          `${label}${id === undefined ? ' #\\d+' : id === null ? '' : ` #${id}`}: confirmed`,
        ),
      );
    }

    async function act(id, method) {
      await page.click(`#job-${id}`);
      await page.click(`#action-${method}`);
      await confirmed(LABELS[method], id);
    }

    async function create(
      title,
      { amount = '0.5', review = '172800', freelancer = 2, arbitrator = 3 } = {},
    ) {
      await page.click('#create');
      await page.fill('#form-title', title);
      await page.fill('#form-freelancer', accounts[freelancer]);
      await page.fill('#form-arbitrator', accounts[arbitrator]);
      await page.fill('#form-amount', amount);
      await page.fill('#form-reviewPeriod', review);
      await page.click('#dialog-form [type=submit]');
      await confirmed(LABELS.createJob);
      return (await text('#tx-status')).match(/#(\d+)/)[1];
    }

    async function submit(id, hash) {
      await page.click(`#job-${id}`);
      await page.click('#action-submitWork');
      await page.fill('#form-workHash', hash);
      await page.click('#dialog-form [type=submit]');
      await confirmed(LABELS.submitWork, id);
    }

    async function advance(duration) {
      const before = await text('#chain-time');
      execFileSync(process.execPath, ['tools/chain.js', 'advance', duration], {
        cwd: path.join(ROOT, 'frontend'),
        env: { ...process.env, RPC_URL: rpcUrl },
      });
      await page.waitForFunction(
        (old) => document.querySelector('#chain-time')?.textContent !== old,
        before,
      );
    }

    const badge = (id) => text(`#job-${id} .badge`);

    await page.goto(origin);
    await waitText('#funds', /Chain time/);
    check(
      'Loads contract data through the wallet without asking for accounts',
      !wallet.calls.includes('eth_requestAccounts') && (await page.locator('#connect').isVisible()),
    );
    check(
      'Shows network and empty contract list',
      (await text('#network')) === 'Hardhat Local (31337)' &&
        (await text('.list')) === 'No contracts yet.',
    );
    await shot('01-not-connected.png');

    await page.click('#connect');
    await waitAccount(1);
    await waitText('#wallet-balance', /^10000 ETH$/);
    check(
      'Connect asks for accounts once and shows the account and its ETH balance',
      wallet.calls.filter((m) => m === 'eth_requestAccounts').length === 1,
    );

    await page.click('#create');
    await page.fill('#form-title', 'x'.repeat(121));
    await page.fill('#form-freelancer', accounts[1]);
    await page.fill('#form-arbitrator', '0x123');
    await page.fill('#form-amount', '1,5');
    await page.fill('#form-reviewPeriod', '0');
    const sends = wallet.calls.filter((m) => m === 'eth_sendTransaction').length;
    await page.click('#dialog-form [type=submit]');
    const invalid = await page
      .locator('#modal [aria-invalid]')
      .evaluateAll((els) => els.map((el) => el.name).sort());
    check(
      'Form errors are shown before MetaMask opens',
      invalid.join() === 'amount,arbitrator,reviewPeriod,title' &&
        wallet.calls.filter((m) => m === 'eth_sendTransaction').length === sends,
      invalid.join(),
    );
    await page.click('[data-action=close]');

    const job0 = await create('Logo design');
    const seen = await page.evaluate(() => window.__seen);
    check(
      'Create contract shows confirm in MetaMask, pending with hash, then confirmed',
      job0 === '0' &&
        /^Create contract: confirm in MetaMask/.test(seen[0]) &&
        seen.some((s) => /pending.*0x[0-9a-f]{64}/.test(s)) &&
        /confirmed in block/.test(seen.at(-1)),
      seen.join(' | '),
    );
    check(
      'Created contract is read back from the escrow',
      (await badge(0)) === 'Funded' && /0\.5 ETH locked/.test(await text('#funds')),
    );
    await shot('02-job-created.png');

    wallet.rejectNext = true;
    await page.click('#create');
    await page.fill('#form-title', 'Website text');
    await page.fill('#form-freelancer', accounts[2]);
    await page.fill('#form-arbitrator', accounts[3]);
    await page.fill('#form-amount', '0.25');
    await page.click('#dialog-form [type=submit]');
    await waitText('#dialog-error', /Rejected in MetaMask/);
    check(
      'Rejected transaction keeps the form and sends nothing',
      (await page.inputValue('#form-title')) === 'Website text' &&
        /rejected/.test(await text('#tx-status')) &&
        (await page.locator('#job-1').count()) === 0,
    );
    await page.click('#dialog-form [type=submit]');
    await confirmed(LABELS.createJob, 1);
    check('Retry after rejection succeeds', (await badge(1)) === 'Funded');

    await as(2);
    await page.click('#job-0');
    check(
      'Account switch updates roles without reload',
      /Your role\s*Freelancer/.test(await text('#job-detail')) &&
        (await page.locator('#action-cancelJob').count()) === 0,
    );
    await act(0, 'acceptJob');
    await page.click('#action-submitWork');
    await page.setInputFiles('#hash-file', FILE);
    await page.waitForFunction(
      (hash) => document.querySelector('#form-workHash').value === hash,
      FILE_HASH,
    );
    await page.click('#dialog-form [type=submit]');
    await confirmed(LABELS.submitWork, 0);
    await page.setInputFiles('#verify-file', FILE);
    await waitText('#verify-result', /matches/);
    check(
      'Accept and deliver work with a file hash; the file check matches',
      (await badge(0)) === 'Delivered' && (await text('#job-detail')).includes(FILE_HASH),
    );
    await as(1);
    await act(0, 'approveWork');
    await as(2);
    check(
      'Approve credits the freelancer',
      (await text('#credit')) === '0.5 ETH' && (await badge(0)) === 'Completed',
    );
    const before = await rpc.getBalance(accounts[2]);
    await page.click('#withdraw');
    await confirmed('Withdraw', null);
    check(
      'Withdraw sends the credit to the wallet',
      (await text('#credit')) === '0 ETH' && (await rpc.getBalance(accounts[2])) > before,
    );

    await page.click('#tab-activity');
    const listed = await page.locator('#transactions li').allInnerTexts();
    await page.click('#copy-all');
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    const flow = ['createJob', 'acceptJob', 'submitWork', 'approveWork', 'withdraw'];
    check(
      'Activity lists every transaction with its full hash and copies the five flow hashes',
      listed.length === 7 &&
        listed.every((row) => /0x[0-9a-f]{64}/.test(row) || /rejected/.test(row)) &&
        flow.every((m) =>
          new RegExp(`^${LABELS[m]}${m === 'withdraw' ? '' : ' #0'}: 0x[0-9a-f]{64}$`, 'm').test(
            copied,
          ),
        ),
      copied,
    );
    await page.click('#tab-contracts');

    await as(1);
    await act(1, 'cancelJob');
    check(
      'Client cancels a funded contract and gets credit',
      (await badge(1)) === 'Cancelled' && (await text('#credit')) === '0.25 ETH',
    );
    await page.click('#withdraw');
    await confirmed('Withdraw', null);

    const job2 = await create('Translation');
    await as(2);
    await act(job2, 'acceptJob');
    await act(job2, 'refundClient');
    await as(1);
    check(
      'Freelancer refunds the client',
      (await badge(job2)) === 'Cancelled' && (await text('#credit')) === '0.5 ETH',
    );

    const job3 = await create('Late delivery');
    await as(2);
    await act(job3, 'acceptJob');
    await as(1);
    await page.click(`#job-${job3}`);
    check(
      'Refund after deadline is disabled before the deadline',
      await page.locator('#action-refundExpiredJob').isDisabled(),
    );
    await advance('4d');
    await act(job3, 'refundExpiredJob');
    check(
      'Client refunds after the delivery deadline',
      (await badge(job3)) === 'Cancelled' && (await text('#credit')) === '1 ETH',
    );

    const job4 = await create('Quick review', { review: '60' });
    await as(2);
    await act(job4, 'acceptJob');
    await submit(job4, '0x' + '11'.repeat(32));
    check(
      'Claim payment is disabled during the review period',
      await page.locator('#action-claimAfterDeadline').isDisabled(),
    );
    await advance('2m');
    await act(job4, 'claimAfterDeadline');
    check(
      'Freelancer claims payment after the review deadline',
      (await badge(job4)) === 'Completed' && (await text('#credit')) === '0.5 ETH',
    );

    await as(1);
    const job5 = await create('Disputed work');
    await as(2);
    await act(job5, 'acceptJob');
    await submit(job5, '0x' + '22'.repeat(32));
    await as(1);
    await act(job5, 'openDispute');
    await as(3);
    await page.click(`#job-${job5}`);
    await page.click('#action-resolveDispute');
    await page.fill('#form-freelancerAmount', '0.6');
    await page.click('#dialog-form [type=submit]');
    check(
      'Arbitrator cannot give more than the deposit',
      /larger than the deposit/.test(await text('#error-freelancerAmount')),
    );
    await page.fill('#form-freelancerAmount', '0.2');
    check(
      'Split preview shows both amounts',
      /Freelancer gets 0\.2 ETH, client gets 0\.3 ETH/.test(await text('#hint-freelancerAmount')),
    );
    await page.click('#dialog-form [type=submit]');
    await confirmed('Resolve dispute', job5);
    await as(1);
    check(
      'Resolved dispute credits the client',
      (await badge(job5)) === 'Resolved' && (await text('#credit')) === '1.3 ETH',
    );
    await shot('03-dispute-resolved.png');

    const job6 = await create('Silent arbitrator', { amount: '0.3' });
    await as(2);
    await act(job6, 'acceptJob');
    await submit(job6, '0x' + '33'.repeat(32));
    await act(job6, 'openDispute');
    await as(1);
    await page.click(`#job-${job6}`);
    check(
      'Split expired dispute is disabled during arbitration',
      await page.locator('#action-expireDispute').isDisabled(),
    );
    await advance('8d');
    await act(job6, 'expireDispute');
    await as(2);
    check(
      'Expired dispute is split in half',
      (await badge(job6)) === 'Resolved' && (await text('#credit')) === '0.85 ETH',
    );
    await page.click('#withdraw');
    await confirmed('Withdraw', null);

    await as(4);
    await page.click(`#job-${job5}`);
    check(
      'Account without a role sees no actions',
      /Your role\s*No role/.test(await text('#job-detail')) &&
        (await page.locator('#job-detail .actions').count()) === 0,
    );
    await page.check('#show-all');
    await page.click('#action-approveWork');
    await waitText('#tx-status', /Approve work #\d+: failed - /);
    await shot('05-contract-refused.png');
    await page.uncheck('#show-all');
    check(
      'Show all actions lets the escrow itself refuse a stranger',
      (await badge(job5)) === 'Resolved' && !(await page.locator('#action-approveWork').count()),
    );
    await page.selectOption('#filter', 'mine');
    const mine = await page.locator('.row').count();
    await page.selectOption('#filter', 'all');
    check(
      'My contracts filter hides contracts without a role',
      mine === 0 && (await page.locator('.row').count()) === 7,
    );
    await as(1);
    const job7 = await create('Wrong signer');
    await page.click(`#job-${job7}`);
    wallet.silent = 4;
    await page.click('#action-cancelJob');
    await waitText('#tx-status', /Cancel contract #\d+: failed - .*Use Edit connection/);
    wallet.silent = null;
    check(
      'A silent MetaMask account switch never sends from another account',
      (await badge(job7)) === 'Funded',
    );

    await page.click('#lang-lt');
    await waitText('#create', /Nauja sutartis/);
    check(
      'Lithuanian language switches the interface',
      (await page.getAttribute('html', 'lang')) === 'lt' &&
        /Sutartys/.test(await page.innerText('.tabs')),
    );
    await shot('06-lithuanian.png');
    await page.click('#lang-en');
    await waitText('#create', /New contract/);
    await page.click('#theme');
    check(
      'Theme button switches between dark and light',
      (await page.getAttribute('html', 'data-theme')) === 'light',
    );
    await page.click('#theme');

    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 800 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      check(`No horizontal overflow at ${width}px`, overflow <= 0, `${overflow}px`);
      await shot(`04-mobile-${width}.png`);
    }
    await page.click('#create');
    const box = await page.locator('#modal').boundingBox();
    check('New contract dialog fits a 320px screen', box.x >= 0 && box.x + box.width <= 320);
    await page.click('[data-action=close]');
    await page.setViewportSize({ width: 1280, height: 900 });

    wallet.chainId = 1;
    await page.evaluate(() => window.__emit('chainChanged', '0x1'));
    await waitText('#problem', /not supported/);
    check(
      'Unsupported network hides escrow data and offers switching',
      (await page.locator('#switch-31337').isVisible()) &&
        (await page.locator('#job-0').count()) === 0,
    );
    wallet.known = [1];
    await page.click('#switch-31337');
    await waitText('#network', /Hardhat Local/);
    check(
      'Unknown local network is added to the wallet',
      wallet.added?.rpcUrls?.[0] === 'http://127.0.0.1:8545' && wallet.added.chainId === '0x7a69',
    );
    await waitText('#funds', /Chain time/);
    wallet.known.push(11155111);

    const online = await fetch(SEPOLIA_RPC, {
      method: 'POST',
      body: '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(5000),
    }).then(
      (response) => response.ok,
      () => false,
    );
    if (online) {
      await page.click('#switch-11155111');
      await waitText('#network', /Sepolia/, 60000);
      await page.waitForSelector('#funds, #problem', { timeout: 60000 });
      check(
        'Sepolia deployment is read from the public chain and its code hash matches',
        (await page.locator('#problem').count()) === 0,
        await page.locator('main').innerText(),
      );
      await page.click('#switch-31337');
      await waitText('#network', /Hardhat Local/);
      await waitText('#funds', /Chain time/);
    } else {
      console.log('SKIP Sepolia read (no internet)');
    }

    await page.click('#reconnect');
    await page.waitForTimeout(300);
    check(
      'Edit connection asks MetaMask for permissions again',
      wallet.calls.includes('wallet_requestPermissions') &&
        (await page.locator('#account').isVisible()),
    );

    wallet.connected = false;
    await page.evaluate(() => window.__emit('accountsChanged', []));
    await waitText('header', /Connect MetaMask/);
    check(
      'Locked or disconnected wallet shows Connect again',
      await page.locator('#create').isDisabled(),
    );

    wallet.chainId = 1;
    await page.reload();
    await page.waitForSelector('#problem');
    await page.click('#connect');
    await page.waitForSelector('#account');
    check(
      'Connect also works on an unsupported network',
      await page.locator('#switch-31337').isVisible(),
    );

    wallet.chainId = 31337;
    const missing = await context.newPage();
    await missing.goto(await listen(emptyServer));
    await missing.waitForSelector('#problem');
    check(
      'Missing deployment file explains what to run',
      /deployments\/31337\.json was not found\. Run npm run deploy:local/.test(
        await missing.innerText('#problem'),
      ),
    );

    const plain = await browser.newPage();
    await plain.goto(origin);
    await plain.waitForSelector('#problem');
    check(
      'Without MetaMask the page says so',
      /MetaMask was not found/.test(await plain.innerText('#problem')),
    );

    check('No page or console errors', errors.length === 0, errors.join(' | '));
  } catch (error) {
    failed = true;
    if (!results.at(-1)?.startsWith('FAIL')) console.log(`FAIL ${error.message}`);
    if (errors.length) console.log(`Page errors: ${errors.join(' | ')}`);
    const shown = await browser
      .contexts()[0]
      ?.pages()[0]
      ?.locator('body')
      .innerText()
      .catch(() => '');
    if (shown) console.log(`Page text: ${shown.slice(0, 1500)}`);
  } finally {
    await browser.close();
    server.close();
    emptyServer.close();
    chain.stop();
  }
  const passed = results.filter((r) => r.startsWith('PASS')).length;
  console.log(`${failed ? 'FAILED' : 'OK'}: ${passed} checks passed`);
  if (METRICS) {
    const requests = {};
    for (const method of walletCalls) requests[method] = (requests[method] ?? 0) + 1;
    const metrics = {
      app: APP,
      passed,
      failed,
      seconds: (Date.now() - started) / 1000,
      requests: walletCalls.length,
      byMethod: requests,
    };
    await writeFile(METRICS, JSON.stringify(metrics, null, 2) + '\n');
  }
  process.exit(failed ? 1 : 0);
}

main();
