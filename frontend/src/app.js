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
import { escapeHtml as esc, date, duration, relative, localInput } from './view-utils.js';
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
};
const TX_TEXT = {
  wallet: 'confirm in MetaMask',
  pending: 'pending',
  confirmed: 'confirmed',
  rejected: 'rejected',
  failed: 'failed',
};
const JOB_ACTIONS = Object.keys(LABELS).filter((m) => m !== 'createJob' && m !== 'withdraw');
let reading = null;
let stale = false;
let dialog = null;

function announce(text) {
  document.querySelector('#announcer').textContent = text;
}

function linkHtml(href, text) {
  return href
    ? `<a class="mono" href="${href}" target="_blank" rel="noreferrer">${text}</a>`
    : `<span class="mono">${text}</span>`;
}

function hashHtml(hash) {
  return hash ? linkHtml(txLink(state.chainId, hash), hash) : '';
}

function txHtml(tx) {
  const target = tx.jobId ? ` #${tx.jobId}` : '';
  const block = tx.block ? ` in block ${tx.block}` : '';
  return `<strong>${LABELS[tx.method]}${target}</strong>: <span class="tx-${tx.state}">${TX_TEXT[tx.state]}${block}</span>${tx.text ? ` - ${esc(tx.text)}` : ''} ${hashHtml(tx.hash)}`;
}

function render() {
  const focusId = root.contains(document.activeElement) ? document.activeElement.id : '';
  const network = NETWORKS[state.chainId];
  const switches = Object.entries(NETWORKS)
    .filter(([id]) => Number(id) !== state.chainId)
    .map(
      ([id, n]) =>
        `<button id="switch-${id}" data-action="switch" data-chain="${id}">Switch to ${n.name}</button>`,
    )
    .join('');
  const account = state.account
    ? `<span id="account" class="mono">${state.account}</span><span id="wallet-balance">${state.data ? shortEth(state.data.balance) + ' ETH' : ''}</span><button id="reconnect" data-action="reconnect">Edit connection</button>`
    : '<button id="connect" class="primary" data-action="connect">Connect MetaMask</button>';
  root.innerHTML = `<header class="bar"><h1>TrustEscrow</h1>${
    ethereum
      ? `<span id="network">${network ? `${network.name} (${state.chainId})` : `Unsupported network (${state.chainId})`}</span>${switches}<span class="account">${account}</span>`
      : ''
  }</header><main id="workspace">${renderMain()}</main>`;
  if (focusId) document.getElementById(focusId)?.focus();
}

function renderMain() {
  const notice = state.notice ? `<p id="notice" class="error">${esc(state.notice)}</p>` : '';
  if (!ethereum)
    return '<p id="problem" class="error">MetaMask was not found. Install the MetaMask extension and reload this page.</p>';
  if (state.problem) return `${notice}<p id="problem" class="error">${esc(state.problem)}</p>`;
  if (!state.data) return '<p>Loading...</p>';
  const { data } = state;
  const jobs = data.jobs.filter(
    (job) => state.filter === 'all' || roleOf(job, state.account) !== 'outsider',
  );
  const selected = data.jobs.find((job) => job.id === state.selected);
  const credit = state.account
    ? `Your credit: <strong id="credit">${formatEth(data.credit)} ETH</strong>${data.credit > 0n || state.showAll ? ` <button id="withdraw" data-action="withdraw" ${state.busy ? 'disabled' : ''}>Withdraw</button>` : ''} · `
    : '';

  const rows = jobs
    .map((job) => {
      const role = roleOf(job, state.account);
      const mine = role === 'outsider' ? '' : ` · ${ROLES[role]}`;
      return `<button id="job-${job.id}" class="row ${job.id === state.selected ? 'selected' : ''}" data-action="select" data-id="${job.id}" aria-pressed="${job.id === state.selected}"><span class="title">${esc(job.title)}</span><span class="muted">#${job.id} · ${formatEth(job.amount)} ETH${mine}</span><span class="badge state-${job.state}">${STATES[job.state]}</span></button>`;
    })
    .join('');

  return `${notice}
    ${state.txs[0] ? `<p id="tx-status">${txHtml(state.txs[0])}</p>` : ''}
    ${state.account ? '' : '<p class="muted">Connect MetaMask to create jobs or act on them.</p>'}
    <p id="funds">${credit}Contract ${linkHtml(addressLink(state.chainId, state.contract.target), state.contract.target)}: ${formatEth(data.locked)} ETH locked, ${formatEth(data.withdrawable)} ETH to withdraw · Chain time: <span id="chain-time">${date(data.now)}</span> (block ${data.block})</p>
    <div class="toolbar"><select id="filter" aria-label="Show jobs"><option value="all">All jobs</option><option value="mine" ${state.filter === 'mine' ? 'selected' : ''}>My jobs</option></select><label class="check"><input type="checkbox" id="show-all" ${state.showAll ? 'checked' : ''}> Show all actions</label><button id="create" class="primary" data-action="create" ${!state.account || state.busy ? 'disabled' : ''}>New job</button></div>
    <div class="split"><section class="list" aria-label="Jobs">${rows || '<p class="empty muted">No jobs.</p>'}</section><section id="job-detail" aria-label="Selected job">${selected ? renderDetail(selected) : ''}</section></div>
    ${state.txs.length ? `<h2>Transactions</h2><ul id="transactions" class="list">${state.txs.map((tx) => `<li>${txHtml(tx)}</li>`).join('')}</ul>` : ''}`;
}

function renderDetail(job) {
  const { now } = state.data;
  const role = roleOf(job, state.account);
  let actions = state.account ? actionsFor(job, state.account, now) : [];
  if (state.account && state.showAll)
    actions = JOB_ACTIONS.map((method) => ({ method, enabled: true }));
  const person = (r) => `<span class="mono">${job[r]}</span>${role === r ? ' (you)' : ''}`;
  const rows = [
    ['State', `<span class="badge state-${job.state}">${STATES[job.state]}</span>`],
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
  const buttons = actions
    .map(
      (a) =>
        `<button id="action-${a.method}" data-action="job" data-method="${a.method}" data-id="${job.id}" ${!a.enabled || state.busy ? 'disabled' : ''}>${LABELS[a.method]}</button>`,
    )
    .join('');
  const notes = actions
    .filter((a) => !a.enabled)
    .map((a) => `<p class="muted">${a.note}</p>`)
    .join('');
  const verify =
    job.workHash !== ZERO_HASH
      ? '<div class="field"><label for="verify-file">Check a file against the work hash</label><input id="verify-file" type="file"><small id="verify-result" role="status"></small></div>'
      : '';
  return `<h2 id="job-title">${esc(job.title)} <span class="muted">#${job.id}</span></h2><dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl>${verify}${buttons ? `<div class="actions">${buttons}</div>` : ''}${notes}`;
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
      state.notice = `Could not read the contract: ${describeError(error).text}`;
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
  return `<div class="field"><label for="form-${name}">${label}</label><input id="form-${name}" name="${name}" value="${esc(value)}" ${attributes}><small id="hint-${name}">${hint}</small><small class="field-error" id="error-${name}"></small></div>`;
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
      field(
        'workHash',
        'Work hash (bytes32)',
        '',
        'placeholder="0x..." spellcheck="false" autocomplete="off"',
      ) +
      '<div class="field"><label for="hash-file">Or hash a file (SHA-256, the file stays on this device)</label><input id="hash-file" type="file"></div>';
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
  const heading = job ? `${LABELS[method]}: ${esc(job.title)} #${job.id}` : LABELS[method];
  modal.innerHTML = `<form id="dialog-form" novalidate><h2 id="modal-title">${heading}</h2>${body}<p id="dialog-error" class="error" role="alert"></p><div class="actions end"><button type="button" data-action="close">Cancel</button><button type="submit" class="primary">Send</button></div></form>`;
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
  submit.disabled = true;
  const tx = await transact(dialog.method, dialog.jobId, ...dialogCall(values));
  submit.disabled = false;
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
      if (innerWidth < 820) document.querySelector('#job-detail').scrollIntoView();
    }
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
