import { getLang, t } from './i18n.js';

const ENTITIES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export const shortAddress = (address) => `${address.slice(0, 6)}…${address.slice(-4)}`;

export const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ENTITIES[c]);

export function date(seconds) {
  if (!seconds) return '-';
  const format = {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  };
  return new Intl.DateTimeFormat(getLang() === 'lt' ? 'lt-LT' : 'en-GB', format).format(new Date(Number(seconds) * 1000));
}

export function duration(seconds) {
  const s = BigInt(seconds);
  if (s >= 86400n) return `${s / 86400n}d ${(s % 86400n) / 3600n}h`;
  if (s >= 3600n) return `${s / 3600n}h ${(s % 3600n) / 60n}m`;
  if (s >= 60n) return `${s / 60n}m ${s % 60n}s`;
  return `${s}s`;
}

export function relative(deadline, now) {
  if (!deadline) return '-';
  const diff = BigInt(deadline) - BigInt(now);
  const text = diff < 0n ? t('{d} ago', { d: duration(-diff) }) : t('in {d}', { d: duration(diff) });
  return `${date(deadline)} (${text})`;
}

export function localInput(seconds) {
  const d = new Date(Number(seconds) * 1000);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}
