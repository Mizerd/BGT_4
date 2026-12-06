export const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[c],
  );
export const shortAddress = (address) =>
  address ? `${address.slice(0, 6)}...${address.slice(-4)}` : 'Not connected';
export const date = (value) => {
  if (!value || value === 0n) return 'Not started';
  const n = Number(value) * 1000;
  if (!Number.isFinite(n) || !Number.isFinite(new Date(n).getTime()))
    return String(value) + ' (Unix)';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(n));
};
export const duration = (seconds) => {
  const s = BigInt(seconds);
  if (s >= 86400n) return `${s / 86400n}d ${(s % 86400n) / 3600n}h`;
  if (s >= 3600n) return `${s / 3600n}h ${(s % 3600n) / 60n}m`;
  return s >= 60n ? `${s / 60n}m` : `${s}s`;
};
export const relative = (deadline, now) => {
  if (!deadline) return 'Not started';
  const diff = BigInt(deadline) - BigInt(now);
  return diff < 0n ? `${duration(-diff)} overdue` : `${duration(diff)} left`;
};
export const localDateInput = (seconds) => {
  const d = new Date(Number(seconds) * 1000);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};
export const methodLabel = (name) =>
  ({
    createJob: 'Create & fund job',
    acceptJob: 'Accept job',
    submitWork: 'Submit work',
    approveWork: 'Approve & release',
    cancelJob: 'Cancel job',
    refundExpiredJob: 'Request refund',
    claimAfterDeadline: 'Claim payment',
    openDispute: 'Open dispute',
    resolveDispute: 'Resolve dispute',
    withdraw: 'Withdraw credit',
  })[name] ?? name;
