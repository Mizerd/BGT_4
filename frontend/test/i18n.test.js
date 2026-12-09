import test from 'node:test';
import assert from 'node:assert/strict';
import { getLang, hasTranslation, setLang, t } from '../src/i18n.js';
import { ERRORS, LABELS, ROLES, STATES, describeError } from '../src/model.js';
import { relative } from '../src/view-utils.js';

test('English is the default and placeholders are filled', () => {
  assert.equal(getLang(), 'en');
  assert.equal(t('Contract #{id}', { id: 3 }), 'Contract #3');
  assert.equal(t('Text without a translation'), 'Text without a translation');
});

test('Every label, state, role and contract error has a Lithuanian text', () => {
  const texts = [...Object.values(LABELS), ...STATES, ...Object.values(ROLES), ...Object.values(ERRORS)];
  assert.deepEqual(texts.filter((text) => !hasTranslation(text)), []);
});

test('Lithuanian switches labels, errors and relative times', () => {
  setLang('lt');
  assert.equal(t(LABELS.createJob), 'Sukurti sutartį');
  assert.equal(t('Contract #{id}', { id: 3 }), 'Sutartis #3');
  assert.equal(describeError({ code: 'ACTION_REJECTED' }).text, 'Atmesta MetaMask.');
  assert.match(relative(100n, 40n), /\(po 1m 0s\)$/);
  setLang('en');
  assert.equal(t(LABELS.createJob), 'Create contract');
});
