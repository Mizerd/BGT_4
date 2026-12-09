import {
  ROLES,
  STATES,
  LABELS,
  NETWORKS,
  ZERO_HASH,
  actionsFor,
  roleOf,
  formatEth,
  shortEth,
  addressLink,
  parseEth,
  validateJob,
  validHash,
  describeError,
  txLink,
  titleBytes,
} from './model.js';
import {
  escapeHtml as esc,
  date,
  duration,
  relative,
  localInput,
  shortAddress,
} from './view-utils.js';
import { icon, avatar } from './icons.js';
import { sha256File } from './hashing.js';
import {
  ethereum,
  provider,
  toAccount,
  walletState,
  connect,
  reconnect,
  switchNetwork,
  openContract,
  readState,
  send,
} from './chain.js';

const root = document.querySelector('#app');
const modal = document.querySelector('#modal');
const state = {
  chainId: null,
  account: null,
  contract: null,
  data: null,
  problem: '',
  notice: '',
  filter: 'all',
  showAll: false,
  selected: null,
  busy: false,
  txs: [],
  tab: 'contracts',
  copied: '',
};
const TX_TEXT = {
  wallet: 'confirm in MetaMask',
  pending: 'pending',
  confirmed: 'confirmed',
  rejected: 'rejected',
  failed: 'failed',
};
const TX_ICONS = {
  wallet: 'wallet',
  pending: 'clock',
  confirmed: 'check',
  rejected: 'close',
  failed: 'alert',
};
const STATE_ICONS = ['lock', 'clock', 'file', 'check', 'close', 'alert', 'scale'];
const STEPS = ['Funded', 'Accepted', 'Delivered', 'Paid out'];
const INTRO = {
  createJob:
    'Your deposit is locked in the TrustEscrow escrow until the work is approved, refunded or a dispute is settled.',
  submitWork:
    "Delivering is a required step: it records a fingerprint of your work on-chain and starts the client's review period. The file stays on this device; only its SHA-256 fingerprint goes on-chain, as proof of what you delivered.",
  resolveDispute:
    'Split the deposit between the freelancer and the client. Both receive their part as credit they can withdraw.',
};
const JOB_ACTIONS = Object.keys(LABELS).filter((m) => m !== 'createJob' && m !== 'withdraw');
let reading = null;
let stale = false;
let dialog = null;

function announce(text) {
  document.querySelector('#announcer').textContent = text;
}

function copyButton(id, value, label, text = 'Copy') {
  const done = state.copied === value;
  return `<button type="button" id="${id}" class="link-btn" data-action="copy" data-copy="${esc(value)}" aria-label="${label}">${icon(done ? 'check' : 'copy')}${done ? 'Copied' : text}</button>`;
}

function txName(tx) {
  return `${LABELS[tx.method]}${tx.jobId ? ` #${tx.jobId}` : ''}`;
}

function txHtml(tx, id) {
  const block = tx.block ? ` in block ${tx.block}` : '';
  const text = tx.text ? ` - ${esc(tx.text)}` : '';
  const link = tx.hash ? txLink(state.chainId, tx.hash) : '';
  const explorer = link
    ? `<a class="link-btn" href="${link}" target="_blank" rel="noreferrer">${icon('external')}Etherscan</a>`
    : '';
  const tools = tx.hash
    ? `<span class="tx-tools">${copyButton(id, tx.hash, `Copy hash of ${txName(tx)}`)}${explorer}</span>`
    : '';
  const hash = tx.hash ? `<code class="mono hash">${tx.hash}</code>` : '';
  return `<span class="row-icon tx-${tx.state}">${icon(TX_ICONS[tx.state])}</span><div class="tx-body"><div class="tx-head"><p><strong>${txName(tx)}</strong>: <span class="tx-state">${TX_TEXT[tx.state]}${block}</span>${text}</p>${tools}</div>${hash}</div>`;
}

function render() {
  const focusId = root.contains(document.activeElement) ? document.activeElement.id : '';
  root.innerHTML = `<header class="bar"><div class="bar-inner">${renderHeader()}</div></header><main id="workspace">${renderMain()}</main>`;
  if (focusId) document.getElementById(focusId)?.focus();
}

function renderHeader() {
  const brand = `<div class="brand"><span class="logo">${icon('shield')}</span><h1>TrustEscrow</h1></div>`;
  if (!ethereum) return brand;
  const network = NETWORKS[state.chainId];
  const switches = Object.entries(NETWORKS)
    .filter(([id]) => Number(id) !== state.chainId)
    .map(
      ([id, n]) =>
        `<button id="switch-${id}" class="small" data-action="switch" data-chain="${id}">Switch to ${n.name}</button>`,
    )
    .join('');
  const account = state.account
    ? `<button id="account" class="account-pill" data-action="copy" data-copy="${state.account}" title="${state.account}" aria-label="Account ${state.account}, copy address">${avatar(state.account)}<span class="mono">${state.copied === state.account ? 'Copied' : shortAddress(state.account)}</span></button><button id="reconnect" class="small" data-action="reconnect">Edit connection</button>`
    : '<button id="connect" class="primary" data-action="connect">Connect MetaMask</button>';
  const name = network ? `${network.name} (${state.chainId})` : `Unsupported network (${state.chainId})`;
  return `${brand}<div class="network"><span id="network" class="network-pill net-${network ? state.chainId : 'bad'}">${name}</span>${switches}</div><div class="account">${account}</div>`;
}

function alertHtml(id, text) {
  return `<p id="${id}" class="alert">${icon('alert')}<span>${esc(text)}</span></p>`;
}

function renderMain() {
  const notice = state.notice ? alertHtml('notice', state.notice) : '';
  if (!ethereum)
    return alertHtml(
      'problem',
      'MetaMask was not found. Install the MetaMask extension and reload this page.',
    );
  if (state.problem) return notice + alertHtml('problem', state.problem);
  if (!state.data) return '<p class="loading">Loading...</p>';
  const { data } = state;
  const tabs = [
    ['contracts', 'Contracts', data.jobs.length],
    ['activity', 'Activity', state.txs.length],
  ]
    .map(
      ([key, label, count]) =>
        `<button id="tab-${key}" class="tab" data-action="tab" data-tab="${key}" ${state.tab === key ? 'aria-current="page"' : ''}>${label}<span class="count">${count}</span></button>`,
    )
    .join('');
  return `${notice}${renderHero()}
    ${state.txs[0] && state.tab !== 'activity' ? `<div id="tx-status" class="card tx">${txHtml(state.txs[0], 'copy-status')}</div>` : ''}
    <nav class="tabs" aria-label="Views">${tabs}</nav>
    ${state.tab === 'activity' ? renderActivity() : renderContracts()}`;
}

function renderHero() {
  const { data } = state;
  const escrow = state.contract.target;
  const escrowLink = addressLink(state.chainId, escrow);
  const escrowText = escrowLink
    ? `<a class="mono" href="${escrowLink}" target="_blank" rel="noreferrer" title="${escrow}">${shortAddress(escrow)}</a>`
    : `<span class="mono" title="${escrow}">${shortAddress(escrow)}</span>`;
  const top = state.account
    ? `<div class="hero-account">${avatar(state.account)}<span class="label">Escrow credit</span></div><p class="balance"><span id="credit">${formatEth(data.credit)} ETH</span></p><p class="muted">Wallet balance <span id="wallet-balance">${shortEth(data.balance)} ETH</span></p>`
    : '<p class="label">Not connected</p><p class="hero-text">Connect MetaMask to create contracts or act on them.</p>';
  const canWithdraw = data.credit > 0n || state.showAll;
  const second = state.account
    ? `<button id="withdraw" class="hero-btn" data-action="withdraw" ${!canWithdraw || state.busy ? 'disabled' : ''}><span class="hero-icon">${icon('arrow')}</span>Withdraw</button>`
    : `<button class="hero-btn" data-action="connect"><span class="hero-icon">${icon('wallet')}</span>Connect</button>`;
  return `<section class="card hero" aria-label="Balance">${top}
    <div class="hero-actions"><button id="create" class="hero-btn" data-action="create" ${!state.account || state.busy ? 'disabled' : ''}><span class="hero-icon">${icon('plus')}</span>New contract</button>${second}</div>
    <div id="funds" class="stats"><p><strong>${formatEth(data.locked)} ETH</strong> locked · <strong>${formatEth(data.withdrawable)} ETH</strong> to withdraw</p><p>Escrow ${escrowText} ${copyButton('copy-escrow', escrow, 'Copy escrow address')}</p><p>Chain time <span id="chain-time">${date(data.now)}</span> · block ${data.block}</p></div></section>`;
}

function renderContracts() {
  const { data } = state;
  const jobs = data.jobs.filter(
    (job) => state.filter === 'all' || roleOf(job, state.account) !== 'outsider',
  );
  const rows = jobs
    .map((job) => {
      const role = roleOf(job, state.account);
      const open = job.id === state.selected;
      const row = `<button id="job-${job.id}" class="row${open ? ' selected' : ''}" data-action="select" data-id="${job.id}" aria-expanded="${open}"><span class="row-icon state-${job.state}">${icon(STATE_ICONS[job.state])}</span><span class="row-main"><span class="title">${esc(job.title)}</span><span class="sub">Contract #${job.id}${role === 'outsider' ? '' : ` · ${ROLES[role]}`}</span></span><span class="row-end"><span class="amount">${formatEth(job.amount)} ETH</span><span class="badge state-${job.state}">${STATES[job.state]}</span></span></button>`;
      return open
        ? `${row}<section id="job-detail" aria-label="Contract #${job.id} details">${renderDetail(job)}</section>`
        : row;
    })
    .join('');
  const empty = data.jobs.length
    ? '<p class="empty">You have no role in any contract.</p>'
    : '<p class="empty">No contracts yet.</p>';
  return `<div class="toolbar"><select id="filter" aria-label="Show contracts"><option value="all">All contracts</option><option value="mine" ${state.filter === 'mine' ? 'selected' : ''}>My contracts</option></select><label class="check"><input type="checkbox" id="show-all" ${state.showAll ? 'checked' : ''}> Show all actions</label></div>
    <section class="list" aria-label="Contracts">${rows || empty}</section>`;
}

function renderActivity() {
  if (!state.txs.length)
    return '<div class="list"><p class="empty">No transactions yet. Every transaction you send from this page is listed here with its full hash.</p></div>';
  const sent = state.txs.filter((tx) => tx.hash).reverse();
  const all = sent.map((tx) => `${txName(tx)}: ${tx.hash}`).join('\n');
  const where = NETWORKS[state.chainId]?.explorer
    ? 'Open a hash on Etherscan to check it.'
    : 'Hardhat Local has no block explorer, so copy the hash instead.';
  const items = state.txs
    .map((tx, i) => `<li class="tx">${txHtml(tx, `copy-tx-${state.txs.length - i}`)}</li>`)
    .join('');
  return `<div class="toolbar"><p class="muted">Newest first. ${where} The list is cleared when the page reloads.</p>${sent.length ? copyButton('copy-all', all, 'Copy all transaction hashes', 'Copy all') : ''}</div>
    <ul id="transactions" class="list">${items}</ul>`;
}

function renderDetail(job) {
  const { now } = state.data;
  const role = roleOf(job, state.account);
  let actions = state.account ? actionsFor(job, state.account, now) : [];
  if (state.account && state.showAll)
    actions = JOB_ACTIONS.map((method) => ({ method, enabled: true }));
  const person = (r) =>
    `<span class="person">${avatar(job[r])}<span class="mono">${job[r]}</span>${role === r ? '<span class="you">you</span>' : ''}</span>`;
  const rows = [
    ['Your role', state.account ? ROLES[role] : 'Not connected'],
    ['Client', person('client')],
    ['Freelancer', person('freelancer')],
    ['Arbitrator', person('arbitrator')],
    ['Deposit', `${formatEth(job.amount)} ETH`],
    ['Delivery deadline', relative(job.deliveryDeadline, now)],
    ['Review period', duration(job.reviewPeriod)],
  ];
  if (job.reviewDeadline) rows.push(['Review deadline', relative(job.reviewDeadline, now)]);
  if (job.disputeDeadline) rows.push(['Arbitration deadline', relative(job.disputeDeadline, now)]);
  if (job.workHash !== ZERO_HASH)
    rows.push(['Work hash', `<span class="mono">${job.workHash}</span>`]);
  const reached = [1, 2, 3, 4, 0, 3, 4][job.state];
  const steps = reached
    ? `<ol class="steps" aria-label="Progress">${STEPS.map((step, i) => `<li class="${i < reached ? 'done' : ''}">${step}</li>`).join('')}</ol>`
    : '';
  const first = actions.find((a) => a.enabled);
  const buttons = actions
    .map(
      (a) =>
        `<button id="action-${a.method}" class="${a === first ? 'primary' : ''}" data-action="job" data-method="${a.method}" data-id="${job.id}" ${!a.enabled || state.busy ? 'disabled' : ''}>${LABELS[a.method]}</button>`,
    )
    .join('');
  const notes = actions
    .filter((a) => !a.enabled)
    .map((a) => `<p class="note">${a.note}</p>`)
    .join('');
  const verify =
    job.workHash !== ZERO_HASH
      ? '<div class="field verify"><label for="verify-file">Check a file against the work hash</label><input id="verify-file" type="file"><small id="verify-result" role="status"></small></div>'
      : '';
  return `${steps}<dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>${verify}${buttons ? `<div class="actions">${buttons}</div>` : ''}${notes}`;
}

function refresh() {
  if (!state.contract) return render();
  stale = true;
  reading ??= read().finally(() => (reading = null));
  return reading;
}

async function read() {
  while (stale) {
    stale = false;
    try {
      state.data = await readState(state.contract, state.account);
      state.notice = '';
    } catch (error) {
      state.notice = `Could not read the escrow: ${describeError(error).text}`;
    }
  }
  if (state.data && !state.data.jobs.some((job) => job.id === state.selected))
    state.selected = state.data.jobs[0]?.id ?? null;
  render();
}

async function transact(method, jobId, args, value) {
  const tx = { method, jobId, state: 'wallet', hash: '', block: 0, text: '' };
  state.txs.unshift(tx);
  state.busy = true;
  render();
  try {
    const result = await send(state.contract, state.account, method, args, value, (hash) => {
      tx.state = 'pending';
      tx.hash = hash;
      render();
    });

    tx.state = 'confirmed';
    tx.hash = result.hash;
    tx.block = result.block;
    if (result.jobId) tx.jobId = state.selected = result.jobId;
  } catch (error) {
    Object.assign(tx, describeError(error));
  }
  state.busy = false;
  announce(`${LABELS[method]}: ${TX_TEXT[tx.state]}. ${tx.text}`);
  await refresh();
  return tx;
}

function field(name, label, value = '', attributes = '', hint = '') {
  return `<div class="field"><label for="form-${name}">${label}</label><input id="form-${name}" name="${name}" value="${esc(value)}" aria-describedby="hint-${name} error-${name}" ${attributes}><small id="hint-${name}">${hint}</small><small class="field-error" id="error-${name}"></small></div>`;
}

function openDialog(method, jobId = null) {
  const job = state.data.jobs.find((j) => j.id === jobId);
  dialog = { method, jobId };
  let body = '';
  if (method === 'createJob') {
    body =
      field('title', 'Title', '', 'autocomplete="off"', '0/120 bytes') +
      field(
        'freelancer',
        'Freelancer address',
        '',
        'placeholder="0x..." spellcheck="false" autocomplete="off"',
      ) +
      field(
        'arbitrator',
        'Arbitrator address',
        '',
        'placeholder="0x..." spellcheck="false" autocomplete="off"',
      ) +
      field('amount', 'Deposit (ETH)', '', 'inputmode="decimal" placeholder="0.01"') +
      field(
        'deliveryDeadline',
        'Delivery deadline (your local time)',
        localInput(state.data.now + 3n * 86400n),
        'type="datetime-local" step="1"',
      ) +
      field(
        'reviewPeriod',
        'Review period (seconds)',
        '172800',
        'inputmode="numeric"',
        duration(172800n),
      );
  }
  if (method === 'submitWork') {
    body =
      '<div class="field"><label for="hash-file">Delivered file</label><input id="hash-file" type="file" aria-describedby="hint-file"><small id="hint-file">Hashed in your browser. The file is never uploaded.</small></div>' +
      field(
        'workHash',
        'Work hash (SHA-256 fingerprint, bytes32)',
        '',
        'placeholder="0x..." spellcheck="false" autocomplete="off"',
        'Filled in from the file, or paste a 0x hash you made yourself.',
      );
  }
  if (method === 'resolveDispute') {
    body = field(
      'freelancerAmount',
      'Amount for the freelancer (ETH)',
      '',
      'inputmode="decimal" placeholder="0"',
      `Deposit ${formatEth(job.amount)} ETH; the rest goes to the client.`,
    );
  }
  const about = job ? `<p class="dialog-sub">${esc(job.title)} · Contract #${job.id}</p>` : '';
  const intro = INTRO[method] ? `<p class="intro">${INTRO[method]}</p>` : '';
  modal.innerHTML = `<form id="dialog-form" novalidate><h2 id="modal-title">${LABELS[method]}</h2>${about}${intro}${body}<p id="dialog-error" class="dialog-status" role="alert"></p><div class="actions end"><button type="button" data-action="close">Cancel</button><button type="submit" class="primary">${LABELS[method]}</button></div></form>`;
  modal.showModal();
  modal.querySelector('input').focus();
}

function formErrors(values) {
  const { method } = dialog;
  if (method === 'createJob') return validateJob(values, state.account, state.data.now);
  if (method === 'submitWork')
    return validHash(values.workHash)
      ? {}
      : { workHash: 'Enter a non-zero 32-byte hex value (0x + 64 characters).' };
  const job = state.data.jobs.find((j) => j.id === dialog.jobId);
  try {
    return parseEth(values.freelancerAmount) > job.amount
      ? { freelancerAmount: 'The amount is larger than the deposit.' }
      : {};
  } catch (error) {
    return { freelancerAmount: error.message };
  }
}

function dialogCall(values) {
  const id = dialog.jobId === null ? null : BigInt(dialog.jobId);
  if (dialog.method === 'submitWork') return [[id, values.workHash]];
  if (dialog.method === 'resolveDispute') return [[id, parseEth(values.freelancerAmount)]];
  const deadline = BigInt(values.deliveryDeadline);
  return [
    [
      values.freelancer,
      values.arbitrator,
      values.title.trim(),
      deadline,
      BigInt(values.reviewPeriod),
    ],
    parseEth(values.amount),
  ];
}

modal.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (state.busy) return;
  const values = Object.fromEntries(new FormData(event.target));
  for (const key of Object.keys(values)) values[key] = values[key].trim();
  if ('deliveryDeadline' in values)
    values.deliveryDeadline = String(
      Math.floor(new Date(values.deliveryDeadline).getTime() / 1000) || '',
    );
  const errors = formErrors(values);
  modal
    .querySelectorAll('.field-error')
    .forEach((el) => (el.textContent = errors[el.id.slice(6)] ?? ''));
  modal
    .querySelectorAll('input')
    .forEach((el) => el.toggleAttribute('aria-invalid', Boolean(errors[el.name])));
  if (Object.keys(errors).length) return modal.querySelector('[aria-invalid]')?.focus();
  const error = modal.querySelector('#dialog-error');
  const submit = modal.querySelector('[type=submit]');
  error.textContent = 'Confirm the transaction in MetaMask.';
  error.classList.add('waiting');
  submit.disabled = true;
  const tx = await transact(dialog.method, dialog.jobId, ...dialogCall(values));
  submit.disabled = false;
  error.classList.remove('waiting');
  if (tx.state === 'confirmed') modal.close();
  else error.textContent = `${tx.text} Your input is kept, you can try again.`;
});

modal.addEventListener('input', (event) => {
  const { id, value } = event.target;
  if (id === 'form-title')
    modal.querySelector('#hint-title').textContent = `${titleBytes(value)}/120 bytes`;
  if (id === 'form-reviewPeriod')
    modal.querySelector('#hint-reviewPeriod').textContent = /^\d+$/.test(value)
      ? duration(BigInt(value))
      : '';
  if (id === 'form-freelancerAmount') {
    const job = state.data.jobs.find((j) => j.id === dialog.jobId);
    let text = 'Invalid amount.';
    try {
      const rest = job.amount - parseEth(value);
      text =
        rest >= 0n
          ? `Freelancer gets ${value} ETH, client gets ${formatEth(rest)} ETH.`
          : 'The amount is larger than the deposit.';
    } catch {}
    modal.querySelector('#hint-freelancerAmount').textContent = text;
  }
});

modal.addEventListener('change', async (event) => {
  if (event.target.id !== 'hash-file') return;
  const input = modal.querySelector('#form-workHash');
  input.value = 'Hashing...';
  try {
    input.value = await sha256File(event.target.files[0]);
  } catch (error) {
    input.value = '';
    modal.querySelector('#dialog-error').textContent = error.message;
  }
});

modal.addEventListener('close', () => {
  dialog = null;
});

root.addEventListener('change', async (event) => {
  if (event.target.id === 'show-all') {
    state.showAll = event.target.checked;
    render();
  }
  if (event.target.id === 'filter') {
    state.filter = event.target.value;
    render();
  }
  if (event.target.id === 'verify-file') {
    const job = state.data.jobs.find((j) => j.id === state.selected);
    const result = document.querySelector('#verify-result');
    try {
      result.textContent =
        (await sha256File(event.target.files[0])) === job.workHash
          ? 'The file matches the work hash.'
          : 'The file does not match the work hash.';
    } catch (error) {
      result.textContent = error.message;
    }
  }
});

document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  const { action, method, id, chain } = button.dataset;
  try {
    if (action === 'connect') {
      state.account = await connect();
      await refresh();
    }
    if (action === 'reconnect') {
      Object.assign(state, await reconnect());
      await refresh();
    }
    if (action === 'switch') await switchNetwork(Number(chain));
    if (action === 'select') {
      state.selected = id;
      render();
      document.querySelector(`#job-${id}`).scrollIntoView({ block: 'nearest' });
    }
    if (action === 'tab') {
      state.tab = button.dataset.tab;
      render();
    }
    if (action === 'copy') await copy(button.dataset.copy);
    if (action === 'create') openDialog('createJob');
    if (action === 'job' && ['submitWork', 'resolveDispute'].includes(method))
      openDialog(method, id);
    if (action === 'job' && !['submitWork', 'resolveDispute'].includes(method))
      await transact(method, id, [BigInt(id)]);
    if (action === 'withdraw') await transact('withdraw', null, []);
    if (action === 'close') modal.close();
  } catch (error) {
    state.notice = describeError(error).text;
    render();
  }
});

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    return announce('Copying failed. Select the text and copy it by hand.');
  }
  state.copied = text;
  announce('Copied to the clipboard.');
  render();
  setTimeout(() => {
    if (state.copied !== text) return;
    state.copied = '';
    render();
  }, 1500);
}

async function start() {
  if (!ethereum) return render();

  ethereum.on('accountsChanged', (accounts) => {
    state.account = toAccount(accounts);
    if (modal.open) modal.close();
    refresh();
  });

  ethereum.on('chainChanged', () => location.reload());
  Object.assign(state, await walletState());
  if (!NETWORKS[state.chainId]) {
    state.problem = 'This network is not supported. Switch MetaMask to Hardhat Local or Sepolia.';
    return render();
  }
  render();
  try {
    state.contract = await openContract(state.chainId);
  } catch (error) {
    state.problem = error.message;
    return render();
  }
  await refresh();
  provider.on('block', refresh);
}

start();
