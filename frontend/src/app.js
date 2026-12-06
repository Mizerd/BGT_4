import {
  LABELS,
  ROLES,
  actionsFor,
  roleOf,
  formatEth,
  parseEth,
  validateDraft,
  validHash,
  ZERO_HASH,
  titleBytes,
} from './model.js';
import {
  DemoService,
  DEMO_ACCOUNTS,
} from './demo.js';
import {
  escapeHtml as esc,
  shortAddress,
  date,
  relative,
  duration,
  localDateInput,
  methodLabel,
} from './view-utils.js';
import {
  sha256File,
  latestOnly,
} from './hashing.js';
const root = document.querySelector('#app'),
  modal = document.querySelector('#modal');
const demo = new DemoService();
const state = {
  view: 'agreements',
  query: '',
  filter: 'all',
  selected: null,
  role: 'client',
  snapshot: null,
  error: '',
  writing: false,
};
let modalContext = null,
  modalReturnFocusId = null;
const hashing = latestOnly(),
  verifying = latestOnly();
const badge = (job) =>
  `<span class="badge state-${job.state}">${LABELS[job.state]}</span>`;
function announce(text) {
  document.querySelector('#announcer').textContent = text;
}
function render() {
  verifying.cancel();
  const active = document.activeElement,
    focusId = root.contains(active) ? active.id : null,
    selection =
      typeof active?.selectionStart === 'number'
        ? [active.selectionStart, active.selectionEnd]
        : null;
  root.innerHTML = `<header class="bar"><h1 id="page-title" tabindex="-1">TrustEscrow</h1><span class="muted">Simulation</span>
    <nav>${[
      ['agreements', 'Agreements'],
      ['activity', 'Activity'],
    ]
      .map(
        ([key, label]) =>
          `<button id="nav-${key}" data-action="nav" data-view="${key}" ${state.view === key ? 'aria-current="page"' : ''}>${label}</button>`,
      )
      .join('')}</nav>
    <div class="controls"><label>Account <select id="demo-role">${Object.keys(
      DEMO_ACCOUNTS,
    )
      .map(
        (role) =>
          `<option value="${role}" ${state.role === role ? 'selected' : ''}>${shortAddress(DEMO_ACCOUNTS[role])}</option>`,
      )
      .join(
        '',
      )}</select></label><span>Now: ${date(state.snapshot.now)}</span><button id="advance-demo-clock" data-action="advance">+8 days</button><button id="reset-demo" data-action="reset-demo">Reset</button></div></header>
    <main>${state.error ? `<p class="error" role="alert">${esc(state.error)} <button id="dismiss-error" data-action="dismiss-error">Dismiss</button></p>` : ''}${state.view === 'activity' ? renderActivity() : renderAgreements()}</main>`;
  if (focusId) {
    const replacement = document.getElementById(focusId);
    if (replacement) {
      replacement.focus({
        preventScroll: true,
      });
      if (selection && replacement.setSelectionRange)
        replacement.setSelectionRange(...selection);
    }
  }
}
function filteredJobs() {
  return state.snapshot.jobs.filter(
    (job) =>
      (state.filter === 'all' || String(job.state) === state.filter) &&
      (job.title.toLowerCase().includes(state.query.toLowerCase()) ||
        job.id === state.query.replace('#', '')),
  );
}
function renderAgreements() {
  const s = state.snapshot,
    jobs = filteredJobs();
  return `<div class="toolbar"><input id="job-search" type="search" value="${esc(state.query)}" placeholder="Search" aria-label="Search agreements"><select id="state-filter" aria-label="Filter by state"><option value="all">All states</option>${LABELS.map((label, i) => `<option value="${i}" ${state.filter === String(i) ? 'selected' : ''}>${label}</option>`).join('')}</select><button id="create-agreement" class="primary" data-action="create" ${state.writing ? 'disabled' : ''}>New agreement</button></div>
    ${s.balance > 0n ? `<p>Credit: ${formatEth(s.balance)} ETH <button id="withdraw-credit" data-action="withdraw" ${state.writing ? 'disabled' : ''}>Withdraw</button></p>` : ''}
    <div class="split"><section class="list" aria-label="Agreements">${jobs.length ? jobs.map((job) => `<button id="agreement-${job.id}" class="row ${job.id === state.selected ? 'selected' : ''}" data-action="select-job" data-id="${job.id}" aria-pressed="${job.id === state.selected}"><span class="title">${esc(job.title)}</span><span class="muted">#${job.id} · ${formatEth(job.amount)} ETH</span>${badge(job)}</button>`).join('') : `<p class="empty muted">${s.jobs.length ? 'No matches.' : 'No agreements.'}</p>`}</section><section id="job-detail" aria-label="Selected agreement">${renderDetail()}</section></div>`;
}
function renderDetail() {
  const job = state.snapshot.jobs.find((x) => x.id === state.selected);
  if (!job) return '';
  const now = state.snapshot.now,
    role = roleOf(job, demo.account),
    actions = actionsFor(job, demo.account, now);
  const when = (time) => `${date(time)} (${relative(time, now)})`;
  const rows = ['client', 'freelancer', 'arbitrator'].map((r) => [
    ROLES[r],
    `<span class="mono" title="${esc(job[r])}">${shortAddress(job[r])}</span>${role === r ? ' (you)' : ''}`,
  ]);
  rows.push(
    ['Delivery deadline', when(job.deliveryDeadline)],
    ['Review period', duration(job.reviewPeriod)],
  );
  if (job.reviewDeadline)
    rows.push(['Review deadline', when(job.reviewDeadline)]);
  if (job.workHash !== ZERO_HASH)
    rows.push(['Work hash', `<span class="mono">${esc(job.workHash)}</span>`]);
  const blocked = actions.filter((a) => !a.enabled).map((a) => a.detail);
  return `<h2 id="agreement-title" tabindex="-1">${esc(job.title)}</h2><p>#${job.id} · ${badge(job)} · ${formatEth(job.amount)} ETH</p>
    <dl>${rows.map(([name, value]) => `<dt>${name}</dt><dd>${value}</dd>`).join('')}</dl>
    ${job.workHash !== ZERO_HASH ? '<div class="field"><label for="verify-file">Check a file against the hash (SHA-256)</label><input id="verify-file" type="file"><p id="verify-result" role="status"></p></div>' : ''}
    ${actions.length ? `<div class="actions">${actions.map((a) => `<button id="action-${job.id}-${a.method}" data-action="job-action" data-method="${a.method}" data-id="${job.id}" title="${esc(a.detail)}" ${!a.enabled || state.writing ? 'disabled' : ''}>${a.label}</button>`).join('')}</div>${blocked.length ? `<p class="muted">${esc(blocked.join(' '))}</p>` : ''}` : ''}`;
}
function renderActivity() {
  return demo.history.length
    ? `<ul class="activity">${demo.history.map((entry) => `<li>${esc(methodLabel(entry.method))}${entry.jobId != null ? ' #' + esc(entry.jobId) : ''} <span class="mono">${shortAddress(entry.account)}</span> <span class="muted">${date(entry.time)}</span></li>`).join('')}</ul>`
    : '<p class="muted">No activity.</p>';
}
async function refresh() {
  const result = await demo.snapshot();
  state.snapshot = result;
  state.error = '';
  if (!result.jobs.some((j) => j.id === state.selected))
    state.selected = result.jobs[0]?.id ?? null;
  render();
}
async function perform(method, jobId, payload = {}) {
  state.writing = true;
  render();
  try {
    await demo.transact(method, jobId, payload);
    modal.close();
    announce(`${methodLabel(method)}: done.`);
    await refresh();
  } finally {
    state.writing = false;
    render();
  }
}
function showDialog() {
  modalReturnFocusId = document.activeElement?.id ?? null;
  modal.showModal();
}
function field(name, label, value = '', extra = '', hint = '') {
  return `<div class="field"><label for="form-${name}">${label}</label><input id="form-${name}" name="${name}" value="${esc(value)}" aria-describedby="${hint ? `hint-${name} ` : ''}error-${name}" ${extra}>${hint ? `<small id="hint-${name}">${hint}</small>` : ''}<div class="field-error" id="error-${name}"></div></div>`;
}
function accountField(name, label, value) {
  const options = Object.values(DEMO_ACCOUNTS)
    .filter((address) => address !== demo.account)
    .map(
      (address) =>
        `<option value="${address}" ${address === value ? 'selected' : ''}>${shortAddress(address)}</option>`,
    )
    .join('');
  return `<div class="field"><label for="form-${name}">${label}</label><select id="form-${name}" name="${name}" aria-describedby="error-${name}">${options}</select><div class="field-error" id="error-${name}"></div></div>`;
}
function openAction(method, jobId = null) {
  if (state.writing) return;
  const s = state.snapshot,
    job = s.jobs.find((j) => j.id === String(jobId));
  modalContext = {
    method,
    jobId,
  };
  let body = job
    ? `<p>${esc(job.title)} · ${formatEth(job.amount)} ETH</p><p class="muted">${esc(actionsFor(job, demo.account, s.now).find((a) => a.method === method)?.detail ?? '')}</p>`
    : '';
  const others = Object.values(DEMO_ACCOUNTS).filter(
    (address) => address !== demo.account,
  );
  if (method === 'createJob')
    body =
      field('title', 'Title', '', 'autocomplete="off"', '0/120 bytes') +
      accountField('freelancer', 'Freelancer account', others[0]) +
      accountField('arbitrator', 'Arbitrator account', others[1]) +
      field(
        'amount',
        'Deposit (ETH)',
        '',
        'inputmode="decimal" placeholder="0.5"',
      ) +
      field(
        'reviewPeriod',
        'Review period (seconds)',
        '172800',
        'inputmode="numeric"',
      ) +
      field(
        'deliveryDeadline',
        'Delivery deadline',
        localDateInput(s.now + 3n * 86400n),
        'type="datetime-local"',
      );
  if (method === 'submitWork')
    body +=
      field(
        'workHash',
        'Work hash (bytes32)',
        '',
        'placeholder="0x..." spellcheck="false" autocomplete="off"',
      ) +
      '<div class="field"><label for="hash-file">Or hash a file (SHA-256)</label><input id="hash-file" type="file" aria-describedby="hash-status"><small id="hash-status" role="status"></small></div>';
  if (method === 'resolveDispute')
    body += field(
      'freelancerAmount',
      'Freelancer amount (ETH)',
      '',
      'inputmode="decimal" placeholder="0"',
      `Client gets ${formatEth(job.amount)} ETH.`,
    );
  if (method === 'withdraw')
    body = `<p>Credit: ${formatEth(s.balance)} ETH</p>`;
  modal.innerHTML = `<form id="action-form" novalidate><h2 id="modal-title">${method === 'createJob' ? 'New agreement' : esc(methodLabel(method))}</h2>${body}<p id="modal-error" class="error" role="alert"></p><div class="actions end"><button type="button" data-action="close-modal">Cancel</button><button type="submit" class="primary">Confirm</button></div></form>`;
  showDialog();
  (
    modal.querySelector('input') ?? modal.querySelector('button[type=submit]')
  )?.focus();
}
function draftFromForm(form) {
  const values = Object.fromEntries(new FormData(form));
  for (const key of Object.keys(values))
    values[key] =
      typeof values[key] === 'string' ? values[key].trim() : values[key];
  if ('deliveryDeadline' in values) {
    const ms = new Date(values.deliveryDeadline).getTime();
    values.deliveryDeadline = Number.isFinite(ms)
      ? String(Math.floor(ms / 1000))
      : '';
  }
  return values;
}
function showFormErrors(errors) {
  modal.querySelectorAll('.field-error').forEach((el) => (el.textContent = ''));
  modal
    .querySelectorAll('input, select')
    .forEach((el) => el.removeAttribute('aria-invalid'));
  for (const [key, text] of Object.entries(errors)) {
    const error = modal.querySelector(`#error-${key}`),
      input = modal.querySelector(`#form-${key}`);
    if (error) error.textContent = text;
    if (input) input.setAttribute('aria-invalid', 'true');
  }
  modal.querySelector('#modal-error').textContent = Object.keys(errors)
    .filter((key) => !modal.querySelector(`#error-${key}`))
    .map((key) => errors[key])
    .join(' ');
  modal.querySelector('[aria-invalid=true]')?.focus();
}
modal.addEventListener('submit', async (event) => {
  if (event.target.id !== 'action-form') return;
  event.preventDefault();
  if (state.writing || hashing.pending) return;
  const context = modalContext,
    payload = draftFromForm(event.target);
  let errors = {};
  if (context.method === 'createJob')
    errors = validateDraft(payload, demo.account, state.snapshot.now);
  if (context.method === 'submitWork' && !validHash(payload.workHash))
    errors.workHash = 'Enter a non-zero 32-byte hash.';
  if (context.method === 'resolveDispute') {
    try {
      const job = state.snapshot.jobs.find(
        (j) => j.id === String(context.jobId),
      );
      if (parseEth(payload.freelancerAmount) > job.amount)
        throw new Error('Allocation exceeds the deposit.');
    } catch (e) {
      errors.freelancerAmount = e.message;
    }
  }
  showFormErrors(errors);
  if (Object.keys(errors).length) return;
  try {
    await perform(context.method, context.jobId, payload);
  } catch (e) {
    modal.querySelector('#modal-error').textContent = e.message;
  }
});
modal.addEventListener('input', (event) => {
  if (event.target.id === 'form-title')
    modal.querySelector('#hint-title').textContent =
      `${titleBytes(event.target.value)}/120 bytes`;
  if (event.target.id === 'form-freelancerAmount') {
    const job = state.snapshot.jobs.find(
      (j) => j.id === String(modalContext.jobId),
    );
    let text;
    try {
      const rest = job.amount - parseEth(event.target.value);
      text =
        rest >= 0n
          ? `Client gets ${formatEth(rest)} ETH.`
          : 'Exceeds the deposit.';
    } catch {
      text = 'Invalid amount.';
    }
    modal.querySelector('#hint-freelancerAmount').textContent = text;
  }
  if (event.target.id === 'form-workHash') {
    hashing.cancel();
    modal.querySelector('#hash-file').value = '';
    modal.querySelector('#hash-status').textContent = '';
    modal.querySelector('button[type=submit]').disabled = false;
  }
});
modal.addEventListener('change', async (event) => {
  if (event.target.id !== 'hash-file') return;
  const input = modal.querySelector('#form-workHash'),
    status = modal.querySelector('#hash-status'),
    submit = modal.querySelector('button[type=submit]'),
    error = modal.querySelector('#modal-error');
  input.value = '';
  error.textContent = '';
  status.textContent = 'Hashing file...';
  submit.disabled = true;
  try {
    const result = await hashing.run(() => sha256File(event.target.files[0]));
    if (!result) return;
    input.value = result.value;
    status.textContent = 'Hash calculated from the file.';
  } catch (e) {
    status.textContent = '';
    error.textContent = e.message;
  } finally {
    if (!hashing.pending) submit.disabled = false;
  }
});
function handleError(e) {
  state.error = e.message ?? String(e);
  render();
  announce(state.error);
}
document.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-action]');
  if (!button || button.disabled) return;
  try {
    switch (button.dataset.action) {
      case 'close-modal':
        modal.close();
        break;
      case 'nav':
        state.view = button.dataset.view;
        render();
        break;
      case 'select-job':
        state.selected = button.dataset.id;
        render();
        if (innerWidth < 820)
          document.querySelector('#job-detail')?.scrollIntoView();
        break;
      case 'create':
        openAction('createJob');
        break;
      case 'job-action':
        openAction(button.dataset.method, button.dataset.id);
        break;
      case 'withdraw':
        openAction('withdraw');
        break;
      case 'advance':
        demo.advance();
        await refresh();
        announce('Clock advanced by 8 days.');
        break;
      case 'reset-demo':
        demo.reset();
        state.role = 'client';
        state.selected = null;
        await refresh();
        announce('Simulation reset.');
        break;
      case 'dismiss-error':
        state.error = '';
        render();
        break;
    }
  } catch (e) {
    handleError(e);
  }
});
root.addEventListener('input', (event) => {
  if (event.target.id === 'job-search') {
    state.query = event.target.value;
    render();
  }
});
root.addEventListener('change', async (event) => {
  try {
    if (event.target.id === 'state-filter') {
      state.filter = event.target.value;
      render();
    }
    if (event.target.id === 'demo-role') {
      state.role = event.target.value;
      demo.setAccount(state.role);
      await refresh();
    }
    if (event.target.id === 'verify-file') {
      const job = state.snapshot.jobs.find((j) => j.id === state.selected),
        target = document.querySelector('#verify-result');
      target.textContent = 'Hashing file...';
      try {
        const result = await verifying.run(() =>
          sha256File(event.target.files[0]),
        );
        if (result)
          target.textContent =
            result.value === job.workHash.toLowerCase()
              ? 'Matches the work hash.'
              : 'Does not match the work hash.';
      } catch (e) {
        target.textContent = e.message;
      }
    }
  } catch (e) {
    handleError(e);
  }
});
modal.addEventListener('close', () => {
  hashing.cancel();
  modalContext = null;
  const target =
    document.getElementById(modalReturnFocusId) ||
    document.getElementById('agreement-title') ||
    document.getElementById('page-title');
  modalReturnFocusId = null;
  if (!modal.open && target && !target.disabled)
    target.focus({
      preventScroll: true,
    });
});
await refresh();
