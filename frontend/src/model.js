import { t } from './i18n.js';

export const ETH = 10n ** 18n;
export const MAX_AMOUNT = (1n << 96n) - 1n;
export const ZERO_HASH = '0x' + '0'.repeat(64);
export const STATES = [
  'Funded',
  'In progress',
  'Delivered',
  'Completed',
  'Cancelled',
  'Disputed',
  'Resolved',
];
export const ROLES = {
  client: 'Client',
  freelancer: 'Freelancer',
  arbitrator: 'Arbitrator',
  outsider: 'No role',
};

export const NETWORKS = {
  31337: {
    name: 'Hardhat Local',
    explorer: '',
    params: {
      chainId: '0x7a69',
      chainName: 'Hardhat Local',
      nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
      rpcUrls: ['http://127.0.0.1:8545'],
    },
  },
  11155111: {
    name: 'Sepolia',
    explorer: 'https://sepolia.etherscan.io',
    params: { chainId: '0xaa36a7' },
  },
};

export const LABELS = {
  createJob: 'Create contract',
  acceptJob: 'Accept contract',
  submitWork: 'Deliver work',
  approveWork: 'Approve work',
  cancelJob: 'Cancel contract',
  refundClient: 'Refund client',
  refundExpiredJob: 'Refund after deadline',
  claimAfterDeadline: 'Claim payment',
  openDispute: 'Open dispute',
  resolveDispute: 'Resolve dispute',
  expireDispute: 'Split expired dispute',
  withdraw: 'Withdraw',
};

export const ERRORS = {
  JobNotFound: 'The contract does not exist.',
  InvalidParticipants: 'Client, freelancer and arbitrator must be three different addresses.',
  InvalidTitle: 'The title must be 1-120 bytes.',
  InvalidAmount: 'The deposit must be more than 0.',
  InvalidDeadline: 'The delivery deadline must be in the future and within 365 days.',
  InvalidReviewPeriod: 'The review period must be from 1 second to 30 days.',
  Unauthorized: 'This account is not allowed to do this.',
  InvalidState: 'The contract is not in the right state for this action.',
  DeadlinePassed: 'The deadline for this action has passed.',
  DeadlineNotReached: 'The deadline has not been reached yet.',
  InvalidWorkHash: 'The work hash must be a non-zero 32-byte value.',
  InvalidAllocation: 'The freelancer amount is larger than the deposit.',
  NothingToWithdraw: 'There is nothing to withdraw.',
  TransferFailed: 'The ETH transfer failed.',
  ReentrantCall: 'A withdrawal is already running.',
  InvalidPageSize: 'Invalid page size.',
};

export const isAddress = (value) => typeof value === 'string' && /^0x[\da-fA-F]{40}$/.test(value);

export const sameAddress = (a, b) =>
  isAddress(a) && isAddress(b) && a.toLowerCase() === b.toLowerCase();

export const titleBytes = (value) => new TextEncoder().encode(value).length;

export const validHash = (value) => /^0x[\da-fA-F]{64}$/.test(value) && value !== ZERO_HASH;

export const txLink = (chainId, hash) =>
  NETWORKS[chainId]?.explorer ? `${NETWORKS[chainId].explorer}/tx/${hash}` : '';

export const addressLink = (chainId, address) =>
  NETWORKS[chainId]?.explorer ? `${NETWORKS[chainId].explorer}/address/${address}` : '';

export function parseEth(input) {
  const text = String(input).trim();
  if (!/^\d+(\.\d{1,18})?$/.test(text))
    throw new Error(t('Enter an ETH amount like 0.5 (max 18 decimals).'));
  const [whole, fraction = ''] = text.split('.');
  return BigInt(whole) * ETH + BigInt(fraction.padEnd(18, '0'));
}

export function formatEth(value) {
  const wei = BigInt(value);
  const fraction = (wei % ETH).toString().padStart(18, '0').replace(/0+$/, '');
  return `${wei / ETH}${fraction ? '.' + fraction : ''}`;
}

export function shortEth(value) {
  const [whole, fraction = ''] = formatEth(value).split('.');
  const kept = fraction.slice(0, 4).replace(/0+$/, '');
  return kept ? `${whole}.${kept}` : whole;
}

export function roleOf(job, account) {
  return (
    ['client', 'freelancer', 'arbitrator'].find((role) => sameAddress(job[role], account)) ??
    'outsider'
  );
}

export function actionsFor(job, account, now) {
  const role = roleOf(job, account);
  const party = role === 'client' || role === 'freelancer';
  const beforeDelivery = now <= job.deliveryDeadline;
  const beforeReview = now <= job.reviewDeadline;
  const beforeArbitration = now <= job.disputeDeadline;
  const actions = [];
  const add = (method, enabled, note) => actions.push({ method, enabled, note: note && t(note) });
  if (job.state === 0 && role === 'client') add('cancelJob', true);
  if (job.state === 0 && role === 'freelancer')
    add('acceptJob', beforeDelivery, 'The delivery deadline has passed.');
  if (job.state === 1 && role === 'freelancer')
    add('submitWork', beforeDelivery, 'The delivery deadline has passed.');
  if (job.state === 1 && role === 'client')
    add('refundExpiredJob', !beforeDelivery, 'Refund is available after the delivery deadline.');
  if (job.state === 2 && role === 'client') add('approveWork', true);
  if (job.state === 2 && party) add('openDispute', beforeReview, 'The review period has ended.');
  if (job.state === 2 && role === 'freelancer')
    add('claimAfterDeadline', !beforeReview, 'Payment can be claimed after the review deadline.');
  if (job.state === 5 && role === 'arbitrator')
    add('resolveDispute', beforeArbitration, 'The 7-day arbitration period has ended.');
  if (job.state === 5 && party)
    add(
      'expireDispute',
      !beforeArbitration,
      'Available if the arbitrator does not decide within 7 days.',
    );
  if ([0, 1, 2, 5].includes(job.state) && role === 'freelancer') add('refundClient', true);
  return actions;
}

export function validateJob(draft, account, now) {
  const errors = {};
  for (const role of ['freelancer', 'arbitrator']) {
    if (!isAddress(draft[role]) || /^0x0{40}$/.test(draft[role]))
      errors[role] = t('Enter a non-zero address (0x + 40 hex characters).');
  }
  if (
    !errors.freelancer &&
    !errors.arbitrator &&
    new Set([account, draft.freelancer, draft.arbitrator].map((a) => a.toLowerCase())).size < 3
  ) {
    errors.arbitrator = t('Client, freelancer and arbitrator must be different addresses.');
  }
  const bytes = titleBytes(draft.title.trim());
  if (bytes === 0 || bytes > 120) errors.title = t('The title must be 1-120 bytes.');
  try {
    const amount = parseEth(draft.amount);
    if (amount === 0n || amount > MAX_AMOUNT)
      errors.amount = t('The deposit must be more than 0 and less than 2^96 wei.');
  } catch (error) {
    errors.amount = error.message;
  }
  const deadline = BigInt(draft.deliveryDeadline || 0);
  if (deadline <= now || deadline - now > 365n * 86400n)
    errors.deliveryDeadline = t('Choose a time after the current chain time and within 365 days.');
  if (
    !/^\d+$/.test(draft.reviewPeriod) ||
    BigInt(draft.reviewPeriod) < 1n ||
    BigInt(draft.reviewPeriod) > 30n * 86400n
  ) {
    errors.reviewPeriod = t('Use 1 to 2592000 seconds (30 days).');
  }
  return errors;
}

function rpcMessage(error) {
  const message = error.info?.error?.message ?? error.error?.message;
  return message ? ` (${message})` : '';
}

export function describeError(error) {
  if (error?.code === 'ACTION_REJECTED' || error?.code === 4001)
    return { state: 'rejected', text: t('Rejected in MetaMask.') };
  if ((error?.error?.code ?? error?.code) === 4100)
    return {
      state: 'failed',
      text: t('MetaMask has not given this site access to this account or network. Use Edit connection.'),
    };
  if (error?.message === 'invalid account')
    return {
      state: 'failed',
      text: t('MetaMask has not given this site access to this account. Use Edit connection.'),
    };
  const name = error?.revert?.name;
  if (name)
    return { state: 'failed', text: ERRORS[name] ? t(ERRORS[name]) : t('TrustEscrow rejected the call ({name}).', { name }) };
  if (error?.code === 'TRANSACTION_REPLACED')
    return { state: 'failed', text: t('The transaction was cancelled in MetaMask.') };
  if (error?.code === 'INSUFFICIENT_FUNDS' || /insufficient funds/i.test(rpcMessage(error ?? {})))
    return { state: 'failed', text: t('Not enough ETH for the amount and gas.') };
  if (error?.code === 'CALL_EXCEPTION' && error.data && error.data !== '0x')
    return { state: 'failed', text: t('TrustEscrow rejected the call.') };
  if (error?.code === 'CALL_EXCEPTION')
    return {
      state: 'failed',
      text: t(
        'The call failed without a reason from TrustEscrow{detail}. If Hardhat was restarted, run npm run deploy:local, reload the page and clear MetaMask activity data.',
        { detail: rpcMessage(error) },
      ),
    };
  return { state: 'failed', text: error?.shortMessage ?? error?.message ?? String(error) };
}
