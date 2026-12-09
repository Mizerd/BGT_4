import { chromium } from 'playwright';
import { mkdtemp } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../server.js';
import { LABELS } from '../src/model.js';
import { ROOT, startChain, listen } from './test-chain.js';

const EXTENSION = process.env.METAMASK_EXTENSION ?? '';
const PASSWORD = randomBytes(12).toString('hex');
const results = [];

async function main() {
  if (!existsSync(path.join(EXTENSION, 'manifest.json')))
    throw new Error('Set METAMASK_EXTENSION to an unpacked MetaMask Chrome build.');
  const phrase = createRequire(path.join(ROOT, 'package.json'))(
    'hardhat/internal/core/config/default-config',
  ).HARDHAT_NETWORK_MNEMONIC;
  const chain = await startChain(8545);
  const server = createApp(chain.dir);
  const origin = await listen(server);
  const accounts = chain.accounts.slice(0, 3);
  const context = await chromium.launchPersistentContext(
    await mkdtemp(path.join(tmpdir(), 'metamask-')),
    {
      channel: 'chromium',
      viewport: { width: 1280, height: 900 },
      args: [
        `--disable-extensions-except=${EXTENSION}`,
        `--load-extension=${EXTENSION}`,
        // Only local hosts and the Sepolia RPC are reachable, so MetaMask cannot sync account names.
        '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost, EXCLUDE sepolia.infura.io',
      ],
    },
  );
  const worker =
    context.serviceWorkers()[0] ??
    (await context.waitForEvent('serviceworker', { timeout: 30000 }));
  const home = `chrome-extension://${new URL(worker.url()).host}/home.html`;
  const button = (page, name) => page.getByRole('button', { name, exact: true }).first();
  let dapp;

  async function step(name, run) {
    try {
      await run();
      results.push(`PASS ${name}`);
      console.log(results.at(-1));
    } catch (error) {
      console.log(`FAIL ${name}: ${error.message.split('\n')[0]}`);
      for (const page of context.pages())
        console.log(
          `--- ${page.url()}\n${await page
            .locator('body')
            .ariaSnapshot()
            .catch(() => '')}`,
        );
      throw error;
    }
  }

  async function wallet() {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    let page = context.pages().find((p) => p.url().includes('notification.html'));
    if (!page) {
      page = await context.newPage();
      await page.goto(home.replace('home.html', 'notification.html'));
    }
    await page.waitForURL((url) => url.hash.length > 2, { timeout: 20000 });
    await page.waitForTimeout(1000);
    return page;
  }

  async function waitText(selector, pattern) {
    await dapp.waitForFunction(
      ([s, source, flags]) =>
        new RegExp(source, flags).test(document.querySelector(s)?.textContent ?? ''),
      [selector, pattern.source, pattern.flags],
      { timeout: 30000 },
    );
  }

  async function confirm(answer = 'Confirm') {
    await waitText('#tx-status', /confirm in MetaMask/);
    await button(await wallet(), answer).click();
  }

  async function waitAccount(address) {
    await dapp.waitForFunction(
      (a) => document.querySelector('#account')?.dataset.copy.toLowerCase() === a,
      address.toLowerCase(),
      { timeout: 30000 },
    );
  }

  async function createJob(title, amount) {
    await dapp.click('#create');
    await dapp.fill('#form-title', title);
    await dapp.fill('#form-freelancer', accounts[1]);
    await dapp.fill('#form-arbitrator', accounts[2]);
    await dapp.fill('#form-amount', amount);
    await dapp.click('#dialog-form [type=submit]');
  }

  async function useAccount(n) {
    const page = context.pages().find((p) => p.url().startsWith(home));
    await page.goto(`${home}#/`);
    await page.getByTestId('account-menu-icon').click();
    await page.getByText(`Account ${n}`, { exact: true }).first().click();
    await waitAccount(accounts[n - 1]);
    await waitText('#credit', /ETH/);
  }

  async function act(id, method, label) {
    await dapp.click(`#job-${id}`);
    await dapp.click(`#action-${method}`);
    await confirm();
    await waitText('#tx-status', new RegExp(`${label} #${id}: confirmed`));
  }

  try {
    await step('MetaMask imports the Hardhat test accounts 1-3', async () => {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      const page = context.pages().find((p) => p.url().startsWith(home));
      await button(page, 'I have an existing wallet').click();
      await button(page, 'Import using Secret Recovery Phrase').click();
      await page.getByRole('textbox').first().pressSequentially(phrase, { delay: 10 });
      await button(page, 'Continue').click();
      await page.getByRole('textbox', { name: 'Create new password', exact: true }).fill(PASSWORD);
      await page.getByRole('textbox', { name: 'Confirm password', exact: true }).fill(PASSWORD);
      await page.getByRole('checkbox').first().check();
      await button(page, 'Create password').click();
      await button(page, 'Maybe later').click();
      await page.getByRole('checkbox', { name: 'Basic usage data' }).uncheck();
      await button(page, 'Continue').click();
      await button(page, 'Open wallet').click();
      await page
        .waitForURL((url) => !url.hash.includes('onboarding'), { timeout: 60000 })
        .catch(() => page.goto(home));
      await page.getByTestId('account-menu-icon').click();
      for (const n of [2, 3]) {
        await page.getByText('Add account', { exact: true }).first().click();
        await page.getByText(`Account ${n}`, { exact: true }).waitFor();
      }
    });

    await step('Connect shares the three accounts with the DApp', async () => {
      dapp = await context.newPage();
      await dapp.goto(origin);
      await dapp.waitForSelector('#problem');
      await dapp.click('#connect');
      const page = await wallet();
      await page.getByRole('button', { name: 'maskicon' }).first().click();
      await page.getByRole('checkbox').nth(1).check();
      await page.getByRole('checkbox').nth(2).check();
      await button(page, 'Save').click();
      await button(page, 'Connect').click();
      await dapp.waitForSelector('#account');
    });

    await step('Switch to Hardhat Local adds the network to MetaMask', async () => {
      await dapp.click('#switch-31337');
      await button(await wallet(), 'Confirm').click();
      await waitText('#network', /Hardhat Local \(31337\)/);
      await waitText('#wallet-balance', /^99\d\d\.\d+ ETH$/);
    });

    await step('A network added after connecting needs Edit connection', async () => {
      await createJob('Logo design', '1');
      await waitText('#dialog-error', /Edit connection/);
      await dapp.click('[data-action=close]');
      await dapp.click('#reconnect');
      await button(await wallet(), 'Connect').click();
      await dapp.waitForTimeout(1000);
    });

    await step('Create contract is confirmed in MetaMask and read back', async () => {
      await createJob('Logo design', '1');
      await confirm();
      await waitText('#tx-status', /Create contract #0: confirmed in block \d+/);
      await waitText('#job-0 .badge', /Funded/);
    });

    await step('Rejecting in MetaMask keeps the form', async () => {
      await createJob('Rejected contract', '0.5');
      await confirm('Cancel');
      await waitText('#dialog-error', /Rejected in MetaMask/);
      if ((await dapp.inputValue('#form-title')) !== 'Rejected contract')
        throw new Error('Form was cleared');
      await dapp.click('[data-action=close]');
      if (await dapp.locator('#job-1').count()) throw new Error('Contract was created');
    });

    await step('Freelancer accepts and delivers after an account switch', async () => {
      await useAccount(2);
      await dapp.click('#job-0');
      await waitText('#job-detail', /Your role\s*Freelancer/);
      await act(0, 'acceptJob', LABELS.acceptJob);
      await dapp.click('#action-submitWork');
      await dapp.fill('#form-workHash', '0x' + 'ab'.repeat(32));
      await dapp.click('#dialog-form [type=submit]');
      await confirm();
      await waitText('#tx-status', new RegExp(`${LABELS.submitWork} #0: confirmed`));
    });

    await step('Client opens a dispute and the arbitrator resolves it', async () => {
      await useAccount(1);
      await act(0, 'openDispute', LABELS.openDispute);
      await useAccount(3);
      await dapp.click('#job-0');
      await dapp.click('#action-resolveDispute');
      await dapp.fill('#form-freelancerAmount', '0.4');
      await dapp.click('#dialog-form [type=submit]');
      await confirm();
      await waitText('#job-0 .badge', /Resolved/);
    });

    await step('Freelancer withdraws 0.4 ETH, client keeps 0.6 ETH credit', async () => {
      await useAccount(2);
      await waitText('#credit', /^0\.4 ETH$/);
      const before = await chain.rpc.getBalance(accounts[1]);
      await dapp.click('#withdraw');
      await confirm();
      await waitText('#credit', /^0 ETH$/);
      if ((await chain.rpc.getBalance(accounts[1])) <= before)
        throw new Error('Balance did not grow');
      await useAccount(1);
      await waitText('#credit', /^0\.6 ETH$/);
    });

    await step('Switch to Sepolia reads the Sepolia deployment through MetaMask', async () => {
      await dapp.click('#switch-11155111');
      await button(await wallet(), 'Confirm').click();
      await waitText('#network', /Sepolia/);
      await dapp.waitForSelector('#funds', { timeout: 60000 });
    });

    await step('Switch back to Hardhat Local shows the local contract again', async () => {
      await dapp.click('#switch-31337');
      await waitText('#network', /Hardhat Local/);
      await waitText('#job-0 .badge', /Resolved/);
    });
  } finally {
    await context.close();
    server.close();
    chain.stop();
  }
}

main().then(
  () => console.log(`OK: ${results.length} MetaMask steps passed`),
  (error) => {
    console.log(`FAILED: ${error.message.split('\n')[0]}`);
    process.exit(1);
  },
);
