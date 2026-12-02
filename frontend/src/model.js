// UI hints only; the contract is the authorization layer.
export const ETH = 10n ** 18n;
export const MAX_UINT256 = (1n << 256n) - 1n;
export const ZERO = '0x' + '0'.repeat(40);
export const ZERO_HASH = '0x' + '0'.repeat(64);
export const LABELS = [
  'Funded',
  'In progress',
  'In review',
  'Completed',
  'Cancelled',
  'In dispute',
  'Resolved',
];
export const ROLES = {
  client: 'Client',
  freelancer: 'Freelancer',
  arbitrator: 'Arbitrator',
  outsider: 'Observer',
  disconnected: 'Not connected',
};
export const isAddress = (v) =>
  typeof v === 'string' && /^0x[\da-fA-F]{40}$/.test(v);
export const sameAddress = (a, b) =>
  isAddress(a) && isAddress(b) && a.toLowerCase() === b.toLowerCase();
export const titleBytes = (value) => new TextEncoder().encode(value).length;
export const validHash = (value) =>
  /^0x[\da-fA-F]{64}$/.test(value) && value.toLowerCase() !== ZERO_HASH;
export function parseEth(input) {
  if (typeof input !== 'string' || !/^\d+(?:\.\d{1,18})?$/.test(input.trim()))
    throw new Error(
      'Use an ETH decimal with a dot and at most 18 decimal places.',
    );
  const [whole, fraction = ''] = input.trim().split('.');
  const result = BigInt(whole) * ETH + BigInt(fraction.padEnd(18, '0'));
  if (result > MAX_UINT256) throw new Error('Amount exceeds uint256.');
  return result;
}
export function formatEth(value) {
  const n = BigInt(value);
  if (n < 0n) throw new Error('Negative balance.');
  const fraction = (n % ETH).toString().padStart(18, '0').replace(/0+$/, '');
  return `${n / ETH}${fraction ? '.' + fraction : ''}`;
}
export function roleOf(job, account) {
  if (!isAddress(account)) return 'disconnected';
  return (
    ['client', 'freelancer', 'arbitrator'].find((role) =>
      sameAddress(job[role], account),
    ) ?? 'outsider'
  );
}
export function actionsFor(job, account, now) {
  const role = roleOf(job, account),
    result = [];
  const add = (method, label, enabled, detail) =>
    result.push({
      method,
      label,
      enabled,
      detail,
    });
  const deliveryOpen = now <= job.deliveryDeadline,
    reviewOpen = now <= job.reviewDeadline;
  if (job.state === 0 && role === 'client')
    add(
      'cancelJob',
      'Cancel job',
      true,
      'Return the deposit to your withdrawable credit.',
    );
  if (job.state === 0 && role === 'freelancer')
    add(
      'acceptJob',
      'Accept job',
      deliveryOpen,
      deliveryOpen
        ? 'Accept the agreed scope and begin work.'
        : 'The delivery deadline has passed.',
    );
  if (job.state === 1 && role === 'freelancer')
    add(
      'submitWork',
      'Submit work',
      deliveryOpen,
      deliveryOpen
        ? 'Record a non-zero bytes32 result hash.'
        : 'The delivery deadline has passed.',
    );
  if (job.state === 1 && role === 'client')
    add(
      'refundExpiredJob',
      'Request refund',
      !deliveryOpen,
      deliveryOpen
        ? 'Available after the delivery deadline.'
        : 'Move the expired deposit to your withdrawable credit.',
    );
  if (job.state === 2 && role === 'client')
    add(
      'approveWork',
      'Approve & release',
      true,
      'Credit the full deposit to the freelancer. Withdrawal is separate.',
    );
  if (job.state === 2 && ['client', 'freelancer'].includes(role))
    add(
      'openDispute',
      'Open dispute',
      reviewOpen,
      reviewOpen
        ? 'Ask the appointed arbitrator to allocate the deposit.'
        : 'The review window has closed.',
    );
  if (job.state === 2 && role === 'freelancer')
    add(
      'claimAfterDeadline',
      'Claim payment',
      !reviewOpen,
      reviewOpen
        ? 'Available after the review deadline.'
        : 'Move the deposit to your withdrawable credit.',
    );
  if (job.state === 5 && role === 'arbitrator')
    add(
      'resolveDispute',
      'Resolve dispute',
      true,
      'Allocate between 0 and the full deposit to the freelancer.',
    );
  return result;
}
export function validateDraft(draft, account, now) {
  const errors = {};
  if (!isAddress(account) || sameAddress(account, ZERO))
    errors.account = 'Connect a valid client account.';
  for (const role of ['freelancer', 'arbitrator'])
    if (!isAddress(draft[role]) || sameAddress(draft[role], ZERO))
      errors[role] =
        'Enter a non-zero Ethereum address (0x + 40 hex characters).';
  if (!errors.freelancer && !errors.arbitrator && new Set([account, draft.freelancer, draft.arbitrator].map((x) => String(x).toLowerCase())).size !== 3)
    errors.arbitrator =
      'Client, freelancer and arbitrator must be different addresses.';
  if (!draft.title?.trim() || titleBytes(draft.title.trim()) > 120)
    errors.title = 'Use 1-120 UTF-8 bytes for the job title.';
  try {
    if (parseEth(draft.amount) === 0n)
      errors.amount = 'The deposit must be greater than zero.';
  } catch (e) {
    errors.amount = e.message;
  }
  try {
    if (!/^\d+$/.test(String(draft.deliveryDeadline))) throw new Error();
    const deadline = BigInt(draft.deliveryDeadline);
    if (deadline <= now || deadline - now > 365n * 86400n) throw new Error();
  } catch {
    errors.deliveryDeadline =
      'Choose a future deadline within 365 days of the chain timestamp.';
  }
  try {
    if (!/^\d+$/.test(String(draft.reviewPeriod))) throw new Error();
    const period = BigInt(draft.reviewPeriod);
    if (period < 1n || period > 2592000n) throw new Error();
  } catch {
    errors.reviewPeriod = 'Use 1-2,592,000 whole seconds (at most 30 days).';
  }
  return errors;
}
