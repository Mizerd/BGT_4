import test from 'node:test';
import assert from 'node:assert/strict';
import { sha256File, MAX_FILE_BYTES } from '../src/hashing.js';

test('file hash is SHA-256 as bytes32 hex', async () => {
  const file = new Blob(['abc']);
  assert.equal(
    await sha256File(file),
    '0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
  );
});

test('missing and too large files are rejected', async () => {
  await assert.rejects(sha256File(null), /Choose a file/);
  await assert.rejects(sha256File({ size: MAX_FILE_BYTES + 1 }), /larger than 100 MiB/);
});
